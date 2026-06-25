import { GoogleTravelDataProvider } from "./googleTravelDataProvider";
import { MockTravelDataProvider } from "./mockTravelDataProvider";
import { MockWeatherProvider } from "./mockWeatherProvider";
import { OpenMeteoWeatherProvider } from "./openMeteoWeatherProvider";
import { ITravelDataProvider, IWeatherProvider } from "./types";

export const getTravelDataProvider = (): ITravelDataProvider => {
  const configured = (process.env.TRAVEL_DATA_PROVIDER ?? "google").toLowerCase();
  if (configured === "mock") return new MockTravelDataProvider();
  return new GoogleTravelDataProvider(process.env.GOOGLE_MAPS_SERVER_API_KEY);
};

export const getWeatherProvider = (): IWeatherProvider => {
  // Open-Meteo is keyless; set WEATHER_PROVIDER=mock for fully offline/deterministic runs.
  const configured = (process.env.WEATHER_PROVIDER ?? "open-meteo").toLowerCase();
  if (configured === "mock") return new MockWeatherProvider();
  return new OpenMeteoWeatherProvider();
};
