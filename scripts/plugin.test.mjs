import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { resolveContextRoot, resolveLauncher } from "./run-scout-mcp.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => JSON.parse(readFileSync(join(ROOT, path), "utf8"));

describe("Cursor plugin manifest", () => {
  const manifest = read(".cursor-plugin/plugin.json");
  const pkg = read("package.json");

  it("matches package.json and points only at files in the repository", () => {
    assert.match(manifest.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(manifest.version, pkg.version);
    assert.equal(manifest.license, "Apache-2.0");
    assert.equal(manifest.license, pkg.license);
    for (const path of [manifest.logo, manifest.mcpServers, "LICENSE", "README.md"]) {
      assert.ok(!path.startsWith("/") && !path.includes(".."), path);
      assert.ok(existsSync(join(ROOT, path)), path);
    }
  });

  it("starts the launcher from the plugin folder, with no local path or credential", () => {
    const { scout, ...others } = read(manifest.mcpServers).mcpServers;
    assert.deepEqual(others, {});
    assert.deepEqual(scout, {
      type: "stdio",
      command: "node",
      args: ["${CURSOR_PLUGIN_ROOT}/scripts/run-scout-mcp.mjs"],
    });
  });
});

describe("resolveLauncher", () => {
  it("prefers a working scout, and skips one that fails to start", () => {
    const bad = mkdtempSync(join(tmpdir(), "cursor-scout-bad-"));
    const good = mkdtempSync(join(tmpdir(), "cursor-scout-good-"));
    for (const [dir, code] of [[bad, 1], [good, 0]]) {
      writeFileSync(join(dir, "scout"), `#!/bin/sh\nexit ${code}\n`);
      chmodSync(join(dir, "scout"), 0o755);
    }
    assert.deepEqual(resolveLauncher({ PATH: `${bad}:${good}` }), {
      command: join(good, "scout"),
      args: ["mcp"],
    });
  });

  it("honors OPENSCOUT_CLI_BIN", () => {
    assert.deepEqual(resolveLauncher({ OPENSCOUT_CLI_BIN: "/opt/scout", PATH: "" }), {
      command: "/opt/scout",
      args: ["mcp"],
    });
  });
});

describe("resolveContextRoot", () => {
  it("never names the plugin folder as the project", () => {
    const project = mkdtempSync(join(tmpdir(), "cursor-scout-project-"));
    mkdirSync(join(project, "src"));
    assert.equal(resolveContextRoot({}, ROOT), homedir());
    assert.equal(resolveContextRoot({}, join(ROOT, "scripts")), homedir());
    assert.equal(resolveContextRoot({}, project), project);
    assert.equal(resolveContextRoot({ WORKSPACE_FOLDER_PATHS: project }, ROOT), project);
    assert.equal(resolveContextRoot({ OPENSCOUT_SETUP_CWD: "/set" }, ROOT), "/set");
  });
});
