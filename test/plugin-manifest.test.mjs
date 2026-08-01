/**
 * openclaw.plugin.json manifest checks.
 *
 * The manifest is the control-plane source of truth OpenClaw reads before
 * loading any plugin runtime. These tests keep it parseable and structurally
 * sound: correct id/kind, a valid channel config schema with the required
 * serverUrl, and sensitive fields flagged for the UI.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(
  readFileSync(join(pkgDir, "openclaw.plugin.json"), "utf8"),
);

test("manifest identifies the riverdesk channel plugin", () => {
  assert.equal(manifest.id, "riverdesk");
  assert.equal(manifest.kind, "channel");
  assert.deepEqual(manifest.channels, ["riverdesk"]);
  assert.equal(typeof manifest.name, "string");
  assert.equal(typeof manifest.description, "string");
});

test("top-level configSchema is a closed object schema", () => {
  assert.equal(manifest.configSchema?.type, "object");
  assert.equal(manifest.configSchema?.additionalProperties, false);
});

test("channel config schema requires serverUrl and rejects unknown keys", () => {
  const schema = manifest.channelConfigs?.riverdesk?.schema;
  assert.ok(schema, "channelConfigs.riverdesk.schema missing");
  assert.equal(schema.type, "object");
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.required, ["serverUrl"]);
  assert.equal(schema.properties?.serverUrl?.type, "string");
});

test("every channel config property is a typed, described schema entry", () => {
  const props = manifest.channelConfigs.riverdesk.schema.properties;
  for (const [key, prop] of Object.entries(props)) {
    assert.ok(prop.type, `${key} must declare a type`);
    assert.equal(typeof prop.description, "string", `${key} must have a description`);
    assert.ok(prop.description.length > 0, `${key} description must not be empty`);
  }
});

test("config schema documents the pairing and identity fields", () => {
  const props = manifest.channelConfigs.riverdesk.schema.properties;
  for (const key of ["pairingCode", "pluginToken", "keyFile", "stateFile", "agents", "agentMap"]) {
    assert.ok(props[key], `schema must document ${key}`);
  }
});

test("secret-bearing fields are marked sensitive in uiHints", () => {
  const hints = manifest.channelConfigs?.riverdesk?.uiHints ?? {};
  for (const key of ["pluginToken", "pairingCode"]) {
    assert.equal(hints[key]?.sensitive, true, `${key} must be sensitive`);
  }
});

test("manifest channel id agrees with package.json", () => {
  const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
  assert.equal(manifest.id, pkg.openclaw.channel.id);
});
