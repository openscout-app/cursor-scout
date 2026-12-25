#!/usr/bin/env node
// Starts `scout mcp` for the Cursor plugin over stdio. The plugin's mcp.json
// runs this file with node. It finds Scout; it adds no tools of its own.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, relative, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import {
  canStartScoutExecutable,
  resolveExecutableFromSearchPath,
  resolveExecutablesFromSearchPath,
} from "./install.mjs";

/** The exact Scout release the bunx fallback runs. Raise it with each core release. */
export const SCOUT_PACKAGE = "@openscout/scout@0.11.3";

const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function resolveLauncher(env = process.env) {
  const explicit = env.OPENSCOUT_CLI_BIN?.trim();
  if (explicit) return { command: explicit, args: ["mcp"] };

  for (const scout of resolveExecutablesFromSearchPath(["scout"], env)) {
    if (canStartScoutExecutable(scout, env)) return { command: scout, args: ["mcp"] };
  }

  const bunx = resolveExecutableFromSearchPath(["bunx"], env);
  if (bunx) return { command: bunx, args: [SCOUT_PACKAGE, "mcp"] };

  return null;
}

/**
 * Scout names the sending agent after this folder, so it must be the open
 * project. Cursor can start a plugin server inside the plugin folder; use the
 * home folder then, never the plugin's own.
 */
export function resolveContextRoot(env = process.env, cwd = process.cwd()) {
  if (env.OPENSCOUT_SETUP_CWD) return env.OPENSCOUT_SETUP_CWD;
  const workspace = env.WORKSPACE_FOLDER_PATHS?.split(",")[0]?.trim();
  if (workspace && existsSync(workspace)) return workspace;
  const fromPlugin = relative(PLUGIN_ROOT, cwd);
  const insidePlugin = !fromPlugin.startsWith("..");
  return insidePlugin ? homedir() : cwd;
}

function main() {
  const launcher = resolveLauncher();
  if (!launcher) {
    console.error(
      [
        "Scout could not start because neither `scout` nor Bun was found.",
        "",
        "Install Bun from https://bun.sh, set Scout up, then reload Cursor:",
        "  bun add -g @openscout/scout",
        "  scout setup",
      ].join("\n"),
    );
    process.exit(1);
  }

  const child = spawn(launcher.command, launcher.args, {
    env: { ...process.env, OPENSCOUT_SETUP_CWD: resolveContextRoot() },
    stdio: "inherit",
  });
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => {
      if (!child.killed) child.kill(signal);
    });
  }
  child.on("error", (error) => {
    console.error(`Scout failed to start: ${error.message}`);
    process.exit(1);
  });
  child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}

if (basename(process.argv[1] ?? "") === "run-scout-mcp.mjs") main();
