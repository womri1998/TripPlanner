import { spawn } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import path from "node:path";

/**
 * Runs `next <args>` with a Windows + OneDrive workaround.
 *
 * OneDrive continuously syncs the project folder, which locks `.next` build
 * artifacts (EBUSY on the client-reference manifests) and breaks the dev
 * diagnostics readlink (EINVAL) — so `next dev` (and incremental builds) fail.
 *
 * Fix: relocate `.next` outside the synced tree via a directory junction
 * (OneDrive skips reparse points), and set NODE_PATH to the project's
 * node_modules so the relocated build chunks can still resolve dependencies.
 *
 * On any non-Windows / non-OneDrive checkout this is a no-op — it just runs next.
 */
const root = process.cwd();
const dotNext = path.join(root, ".next");
const env = { ...process.env };

if (process.platform === "win32" && /onedrive/i.test(root)) {
  const base = process.env.LOCALAPPDATA || path.join(root, ".next-cache");
  const target = path.join(base, "tripplanner-next");
  mkdirSync(target, { recursive: true });

  let isJunction = false;
  try {
    isJunction = existsSync(dotNext) && lstatSync(dotNext).isSymbolicLink();
  } catch {
    isJunction = false;
  }
  // A real .next directory (from a non-wrapped build) must be replaced; never
  // recurse-delete a junction (that would wipe the relocated target).
  if (existsSync(dotNext) && !isJunction) rmSync(dotNext, { recursive: true, force: true });
  if (!existsSync(dotNext)) symlinkSync(target, dotNext, "junction");

  env.NODE_PATH = path.join(root, "node_modules");
  console.log(`[next-onedrive] .next -> ${target} (NODE_PATH set for module resolution)`);
}

const child = spawn("npx", ["next", ...process.argv.slice(2)], { stdio: "inherit", env, shell: true });
child.on("exit", (code) => process.exit(code ?? 0));
