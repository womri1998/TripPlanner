import { defineConfig } from "vitest/config";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  resolve: {
    // Order matters: the more specific "@tripplanner/core" prefix must be tried before "@".
    // A single directory alias covers both the bare barrel ("@tripplanner/core" → index) and
    // deep imports ("@tripplanner/core/schemas" → packages/core/src/schemas).
    alias: [
      { find: "@tripplanner/core", replacement: fileURLToPath(new URL("./packages/core/src", import.meta.url)) },
      { find: "@", replacement: fileURLToPath(new URL(".", import.meta.url)) }
    ]
  },
  // tsconfig sets jsx: "preserve" (Next transforms JSX itself), but Vitest 4's
  // Vite/Oxc pipeline inherits that and would leave raw JSX it can't parse for
  // the few tests that pull in .tsx components (e.g. TripMap via the map-layer
  // helpers). Force the automatic React runtime in the Oxc transformer instead.
  oxc: {
    jsx: { runtime: "automatic" }
  },
  test: {
    environment: "node",
    // Keep all telemetry in-memory during tests so instrumented providers never
    // write event files to the working tree. Force the offline weather provider so
    // no test ever reaches out to Open-Meteo over the network.
    env: {
      TRIPPLANNER_TELEMETRY_DIR: ":memory:",
      WEATHER_PROVIDER: "mock"
    }
  }
});
