import { GoogleTravelDataProvider } from "./googleTravelDataProvider";
import { MockTravelDataProvider } from "./mockTravelDataProvider";
import { ITravelDataProvider } from "./types";

export const getTravelDataProvider = (): ITravelDataProvider => {
  const configured = process.env.TRAVEL_DATA_PROVIDER;
  if (configured === "google") {
    if (!process.env.GOOGLE_MAPS_API_KEY) {
      return new MockTravelDataProvider();
    }
    return new GoogleTravelDataProvider(process.env.GOOGLE_MAPS_API_KEY);
  }
  return new MockTravelDataProvider();
};
