/**
 * Package metadata self-checks.
 *
 * These tests guard the publish contract of the npm package itself:
 * name, semver, files whitelist, entrypoint files, and — critically —
 * that the OpenClaw minimum-version declaration is consistent across
 * peerDependencies, openclaw.compat.pluginApi, and
 * openclaw.compat.minGatewayVersion.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));

const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-.]+)?(?:\+[0-9A-Za-z-.]+)?$/;

test("package name is openclaw-riverdesk", () => {
  assert.equal(pkg.name, "openclaw-riverdesk");
});

test("version is valid semver", () => {
  assert.match(pkg.version, SEMVER_RE);
});

test("package is not private and publishes public", () => {
  assert.notEqual(pkg.private, true);
  assert.equal(pkg.publishConfig?.access, "public");
});

test("type is module (dist is ESM)", () => {
  assert.equal(pkg.type, "module");
});

test("engines.node is declared", () => {
  assert.equal(typeof pkg.engines?.node, "string");
  assert.match(pkg.engines.node, />=\s*22/);
});

test("files whitelist covers everything the plugin needs at runtime", () => {
  const files = pkg.files ?? [];
  for (const required of ["dist/", "openclaw.plugin.json", "README.md", "LICENSE"]) {
    assert.ok(files.includes(required), `files must include ${required}`);
  }
});

test("runtime dependencies are exactly libsodium-wrappers-sumo and ws", () => {
  assert.deepEqual(
    Object.keys(pkg.dependencies ?? {}).sort(),
    ["libsodium-wrappers-sumo", "ws"],
  );
});

test("peerDependencies declares openclaw with a minimum version", () => {
  assert.match(pkg.peerDependencies?.openclaw ?? "", /^>=\d{4}\.\d+\.\d+/);
});

test("OpenClaw minimum version is consistent across all three declarations", () => {
  const peer = pkg.peerDependencies?.openclaw ?? "";
  const compat = pkg.openclaw?.compat ?? {};
  const minGateway = compat.minGatewayVersion;
  assert.equal(typeof minGateway, "string", "openclaw.compat.minGatewayVersion missing");
  assert.equal(peer, `>=${minGateway}`, "peerDependencies.openclaw must equal >=minGatewayVersion");
  assert.equal(compat.pluginApi, `>=${minGateway}`, "compat.pluginApi must equal >=minGatewayVersion");
});

test("README documents the same minimum gateway version", () => {
  const readme = readFileSync(join(pkgDir, "README.md"), "utf8");
  const minGateway = pkg.openclaw.compat.minGatewayVersion;
  assert.ok(readme.includes(minGateway), `README must mention ${minGateway}`);
  assert.ok(readme.includes("openclaw --version"), "README must tell users how to check their gateway version");
});

test("openclaw.extensions and setupEntry point at files that exist inside the package", () => {
  const entries = [...(pkg.openclaw?.extensions ?? [])];
  if (pkg.openclaw?.setupEntry) entries.push(pkg.openclaw.setupEntry);
  assert.ok(entries.length >= 1, "at least one extension entrypoint required");
  for (const rel of entries) {
    assert.ok(rel.startsWith("./"), `entrypoint ${rel} must be package-relative`);
    assert.ok(!rel.includes(".."), `entrypoint ${rel} must stay inside the package`);
    assert.ok(existsSync(join(pkgDir, rel)), `entrypoint file missing: ${rel}`);
    assert.ok(rel.endsWith(".js"), `published entrypoint must be built JavaScript: ${rel}`);
  }
});

test("openclaw.channel metadata matches the channel id", () => {
  assert.equal(pkg.openclaw?.channel?.id, "riverdesk");
  assert.equal(typeof pkg.openclaw?.channel?.label, "string");
});

test("no CJK characters anywhere in published metadata or docs", () => {
  for (const f of ["package.json", "README.md", "openclaw.plugin.json", "LICENSE"]) {
    const text = readFileSync(join(pkgDir, f), "utf8");
    const hit = text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/);
    assert.equal(hit, null, `${f} contains a CJK character: ${hit?.[0]}`);
  }
});
