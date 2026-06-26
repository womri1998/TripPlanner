// Metro config for the non-workspace monorepo (ADR-0004): resolve @tripplanner/core to
// its TypeScript source instead of an installed package. This mirrors how Next/Vitest
// resolve core via path aliases, and avoids npm-workspace symlinks (which fight OneDrive).
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const repoRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

// Watch the repo root so Metro bundles files from packages/core (outside apps/mobile).
config.watchFolders = [repoRoot];

// Resolve modules from the app first, then the repo-root node_modules (where zod lives).
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(repoRoot, "node_modules")
];

// Map the bare package name (and its subpaths, e.g. "@tripplanner/core/api") to source.
config.resolver.extraNodeModules = {
  "@tripplanner/core": path.resolve(repoRoot, "packages/core/src")
};

module.exports = config;
