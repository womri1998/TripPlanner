import { DayWeather, WeatherCondition } from "@tripplanner/core/schemas";
import { IWeatherProvider, Result } from "./types";

/** Forecasts only really exist ~16 days out; beyond that we synthesize normals. */
const FORECAST_HORIZON_DAYS = 16;

/** Tiny stable string hash so wind/precip vary by place+date but never randomly. */
const hash = (input: string): number => {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

/**
 * Deterministic weather, derived from latitude + month (a crude but plausible
 * climatology: hot at the equator, seasonal swing growing toward the poles, with
 * hemispheres flipped) and a hash for day-to-day wind/precip. No network, stable
 * outputs — so Explore, planning and tests behave the same offline.
 */
export class MockWeatherProvider implements IWeatherProvider {
  public readonly providerName = "mock" as const;

  public async forecast(at: { lat: number; lng: number }, isoDate: string): Promise<Result<DayWeather>> {
    const month = Number(isoDate.slice(5, 7));
    if (!(month >= 1 && month <= 12)) {
      return { ok: false, error: { code: "INVALID_CONFIGURATION", message: `Invalid date "${isoDate}".`, retryable: false } };
    }

    const baseTemp = 30 - Math.abs(at.lat) * 0.5; // ~30°C equator, cooling with latitude
    const amplitude = Math.min(18, Math.abs(at.lat) * 0.35); // seasonal swing grows poleward
    const seasonal = Math.cos(((month - 7) / 12) * 2 * Math.PI) * amplitude * (at.lat >= 0 ? 1 : -1);
    const meanTemp = baseTemp + seasonal;
    const highC = Math.round(meanTemp + 5);
    const lowC = Math.round(meanTemp - 6);

    const h = hash(`${Math.round(at.lat * 10)}:${Math.round(at.lng * 10)}:${isoDate.slice(5)}`);
    const precipProbability = Math.round(((h % 100) / 100) * 0.6 * 100) / 100; // 0..0.6
    const windKt = 4 + ((h >>> 5) % 18); // 4..21 kt (unsigned shift keeps it positive)
    const snowLikely = meanTemp < 1 && precipProbability > 0.3;

    const condition: WeatherCondition =
      lowC <= -10 ? "extreme_cold"
        : highC >= 35 ? "extreme_heat"
          : snowLikely ? "snow"
            : precipProbability > 0.55 ? "storm"
              : precipProbability > 0.4 ? "rain"
                : precipProbability > 0.2 ? "clouds"
                  : "clear";

    const daysOut = (Date.parse(isoDate) - Date.now()) / 86_400_000;
    const source: DayWeather["source"] = Number.isFinite(daysOut) && daysOut >= 0 && daysOut <= FORECAST_HORIZON_DAYS ? "forecast" : "climate_normal";

    return {
      ok: true,
      data: { source, highC, lowC, precipProbability, windKt, snowLikely, condition, summary: `${condition.replace("_", " ")}, ${lowC}–${highC}°C` }
    };
  }
}
