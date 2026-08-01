/**
 * dist bundle smoke tests.
 *
 * These import the built entrypoints exactly the way the OpenClaw gateway
 * does and assert the plugin entry contract: a default export with the
 * riverdesk channel id, a register function, and a config schema.
 *
 * Scope note: the dist bundle only exports the plugin entry object, so pure
 * internals (session-key derivation, typewriter chunking, pairing state
 * machine) are not reachable from here; their deep unit tests live in the
 * source repository (riverdesk-channel/test/unit.test.ts). Requires the
 * `openclaw` peer dependency, which `npm install` provides automatically.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));

test("dist/index.js default-exports a riverdesk channel plugin entry", async () => {
  const mod = await import(new URL("../dist/index.js", import.meta.url));
  const entry = mod.default;
  assert.ok(entry, "default export missing");
  assert.equal(entry.id, "riverdesk");
  assert.equal(entry.name, "RiverDesk");
  assert.equal(typeof entry.description, "string");
  assert.equal(typeof entry.register, "function");
  assert.ok(entry.configSchema, "configSchema missing from entry");
});

test("dist entry carries a channelPlugin with the riverdesk id", async () => {
  const { default: entry } = await import(new URL("../dist/index.js", import.meta.url));
  const cp = entry.channelPlugin;
  assert.ok(cp, "channelPlugin missing");
  assert.equal(cp.id, "riverdesk");
  for (const key of ["meta", "capabilities", "config", "setup", "security"]) {
    assert.ok(cp[key], `channelPlugin.${key} missing`);
  }
});

test("dist/setup-entry.js default-exports a setup plugin", async () => {
  const mod = await import(new URL("../dist/setup-entry.js", import.meta.url));
  assert.ok(mod.default?.plugin, "setup entry must expose { plugin }");
});

test("entry id agrees with manifest and package metadata", async () => {
  const { default: entry } = await import(new URL("../dist/index.js", import.meta.url));
  const manifest = JSON.parse(readFileSync(join(pkgDir, "openclaw.plugin.json"), "utf8"));
  assert.equal(entry.id, manifest.id);
  assert.equal(entry.id, pkg.openclaw.channel.id);
});

test("dist bundle keeps openclaw SDK imports external (not inlined)", () => {
  const src = readFileSync(join(pkgDir, "dist", "index.js"), "utf8");
  assert.match(src, /from "openclaw\/plugin-sdk\/channel-core"/);
});

test("dist bundle contains no obvious secret material", () => {
  for (const f of ["dist/index.js", "dist/setup-entry.js"]) {
    const src = readFileSync(join(pkgDir, f), "utf8");
    // Long base64 blobs or private-key markers would indicate a packed secret.
    assert.doesNotMatch(src, /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/, `${f}: private key marker`);
    assert.doesNotMatch(src, /(sk|pk|rd)_(live|prod)_[A-Za-z0-9]{16,}/, `${f}: token-like literal`);
  }
});
