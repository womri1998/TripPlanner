import { DayWeather, WeatherCondition } from "@tripplanner/core/schemas";
import { IWeatherProvider, Result } from "./types";

/** Open-Meteo publishes daily forecasts ~16 days out; past that we use normals. */
const FORECAST_HORIZON_DAYS = 16;
/** Years of ERA5 archive averaged to approximate a climate normal for a month. */
const NORMAL_YEARS = 3;

const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive";

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** WMO weather code → coarse condition; temperature extremes override it. */
const conditionFor = (code: number, highC: number, lowC: number): WeatherCondition => {
  if (lowC <= -10) return "extreme_cold";
  if (highC >= 35) return "extreme_heat";
  if (code >= 95) return "storm";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if (code >= 1) return "clouds";
  return "clear";
};

type DailyBlock = Record<string, unknown> & { time?: string[] };

/**
 * Real weather via Open-Meteo (no API key required). Inside the forecast horizon
 * it returns the daily forecast; beyond it, it averages the same calendar month
 * across the last few years of the ERA5 archive into a climate normal, with the
 * precip *probability* taken as the share of those days that were actually wet.
 */
export class OpenMeteoWeatherProvider implements IWeatherProvider {
  public readonly providerName = "open-meteo" as const;

  public async forecast(at: { lat: number; lng: number }, isoDate: string): Promise<Result<DayWeather>> {
    const daysOut = (Date.parse(isoDate) - Date.now()) / 86_400_000;
    if (!Number.isFinite(daysOut)) {
      return { ok: false, error: { code: "INVALID_CONFIGURATION", message: `Invalid date "${isoDate}".`, retryable: false } };
    }
    return daysOut >= 0 && daysOut <= FORECAST_HORIZON_DAYS ? this.fetchForecast(at, isoDate) : this.fetchNormal(at, isoDate);
  }

  private async fetchForecast(at: { lat: number; lng: number }, isoDate: string): Promise<Result<DayWeather>> {
    const url = `${FORECAST_URL}?latitude=${at.lat}&longitude=${at.lng}&start_date=${isoDate}&end_date=${isoDate}`
      + "&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,snowfall_sum,wind_speed_10m_max,wind_gusts_10m_max,weather_code"
      + "&timezone=auto&wind_speed_unit=kn";
    const daily = await this.getDaily(url);
    if (!daily.ok) return daily;

    const block = daily.data;
    const highC = num(block, "temperature_2m_max", 0);
    const lowC = num(block, "temperature_2m_min", 0);
    const snowfall = num(block, "snowfall_sum", 0);
    const code = num(block, "weather_code", 0);
    return {
      ok: true,
      data: {
        source: "forecast",
        highC: Math.round(highC),
        lowC: Math.round(lowC),
        precipProbability: Math.round(num(block, "precipitation_probability_max", 0)) / 100,
        precipMm: num(block, "precipitation_sum", 0),
        windKt: Math.round(num(block, "wind_speed_10m_max", 0)),
        windGustKt: Math.round(num(block, "wind_gusts_10m_max", 0)),
        snowLikely: snowfall > 0,
        condition: conditionFor(code, highC, lowC)
      }
    };
  }

  private async fetchNormal(at: { lat: number; lng: number }, isoDate: string): Promise<Result<DayWeather>> {
    const month = Number(isoDate.slice(5, 7));
    if (!(month >= 1 && month <= 12)) {
      return { ok: false, error: { code: "INVALID_CONFIGURATION", message: `Invalid date "${isoDate}".`, retryable: false } };
    }
    const lastFullYear = new Date().getUTCFullYear() - 1;
    const mm = String(month).padStart(2, "0");
    const lastDay = new Date(Date.UTC(lastFullYear, month, 0)).getUTCDate();

    const highs: number[] = [];
    const lows: number[] = [];
    const winds: number[] = [];
    let wetDays = 0;
    let totalDays = 0;
    let snowDays = 0;

    for (let i = 0; i < NORMAL_YEARS; i += 1) {
      const year = lastFullYear - i;
      const url = `${ARCHIVE_URL}?latitude=${at.lat}&longitude=${at.lng}&start_date=${year}-${mm}-01&end_date=${year}-${mm}-${lastDay}`
        + "&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,wind_speed_10m_max&timezone=auto&wind_speed_unit=kn";
      const daily = await this.getDaily(url);
      if (!daily.ok) continue; // tolerate a missing year; we average what we have
      const block = daily.data;
      const maxArr = arr(block, "temperature_2m_max");
      const minArr = arr(block, "temperature_2m_min");
      const precipArr = arr(block, "precipitation_sum");
      const snowArr = arr(block, "snowfall_sum");
      const windArr = arr(block, "wind_speed_10m_max");
      highs.push(...maxArr);
      lows.push(...minArr);
      winds.push(...windArr);
      totalDays += precipArr.length;
      wetDays += precipArr.filter((p) => p >= 1).length;
      snowDays += snowArr.filter((s) => s > 0).length;
    }

    if (totalDays === 0) {
      return { ok: false, error: { code: "API_FAILURE", message: "No archive data available for climate normal.", retryable: true } };
    }

    const highC = Math.round(mean(highs));
    const lowC = Math.round(mean(lows));
    const precipProbability = Math.round((wetDays / totalDays) * 100) / 100;
    const snowLikely = snowDays / totalDays > 0.2;
    const code = snowLikely ? 73 : precipProbability > 0.45 ? 63 : precipProbability > 0.2 ? 2 : 0;
    return {
      ok: true,
      data: {
        source: "climate_normal",
        highC,
        lowC,
        precipProbability,
        windKt: Math.round(mean(winds)),
        snowLikely,
        condition: conditionFor(code, highC, lowC),
        summary: `Based on ${NORMAL_YEARS}-year averages for month ${mm}`
      }
    };
  }

  private async getDaily(url: string): Promise<Result<DailyBlock>> {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        return { ok: false, error: { code: "API_FAILURE", message: `Open-Meteo responded ${response.status}.`, retryable: response.status >= 500 } };
      }
      const body = (await response.json()) as { daily?: DailyBlock };
      if (!body.daily) return { ok: false, error: { code: "API_FAILURE", message: "Open-Meteo returned no daily block.", retryable: true } };
      return { ok: true, data: body.daily };
    } catch (error) {
      return { ok: false, error: { code: "API_FAILURE", message: error instanceof Error ? error.message : String(error), retryable: true } };
    }
  }
}

const arr = (block: DailyBlock, key: string): number[] => {
  const value = block[key];
  return Array.isArray(value) ? value.filter((n): n is number => typeof n === "number") : [];
};

const num = (block: DailyBlock, key: string, fallback: number): number => {
  const first = arr(block, key)[0];
  return first ?? fallback;
};
