// index.ts
import {
  defineChannelPluginEntry
} from "openclaw/plugin-sdk/channel-core";
import { buildJsonChannelConfigSchema } from "openclaw/plugin-sdk/core";
import { readFileSync as readFileSync4, writeFileSync as writeFileSync4, existsSync as existsSync4, mkdirSync as mkdirSync4, chmodSync as chmodSync3 } from "node:fs";
import { dirname as dirname3 } from "node:path";
import { createHash as createHash2 } from "node:crypto";

// src/channel.ts
import {
  createChatChannelPlugin,
  createChannelPluginBase
} from "openclaw/plugin-sdk/channel-core";

// src/session-key.ts
var RD_CHANNEL_ID = "riverdesk";
function mapLocalAgentId(rdAgentId, agentMap) {
  return agentMap[rdAgentId] ?? rdAgentId;
}
function deriveSessionKey(rdAgentId, chatId, agentMap = {}) {
  const local = mapLocalAgentId(rdAgentId, agentMap);
  return `agent:${local}:${RD_CHANNEL_ID}:channel:${chatId}`;
}

// src/config.ts
var DEFAULTS = {
  serverUrl: "ws://127.0.0.1:8790/plugin",
  pluginToken: "dev-plugin-token",
  pubkeyId: "pk-plugin-01",
  agents: ["main", "ashton"],
  mediaMaxMb: 25,
  stream: { mode: "typewriter", chunk: 6, delayMs: 45 },
  agentConcurrency: 2,
  agentQueueMax: 20,
  tickMs: 2e4,
  agentTurnTimeoutSec: 1800
};
function resolveRdConfig(section) {
  const s = section ?? {};
  const keyFile = s.keyFile ?? `${process.env.HOME ?? "~"}/.riverdesk/plugin-keypair.json`;
  const stateFile = s.stateFile ?? `${keyFile}.rd-state.json`;
  const pubkeyId = typeof s.pubkeyId === "string" && s.pubkeyId.trim() ? s.pubkeyId.trim() : "";
  const agentMap = s.agentMap && typeof s.agentMap === "object" ? { ...s.agentMap } : {};
  const cfg = {
    serverUrl: s.serverUrl ?? DEFAULTS.serverUrl,
    apiUrl: s.apiUrl,
    // Empty string = "no token yet" (will be resolved at boot via stateFile or pairingCode).
    pluginToken: typeof s.pluginToken === "string" && s.pluginToken ? s.pluginToken : "",
    pubkeyId,
    keyFile,
    stateFile,
    pairingCode: typeof s.pairingCode === "string" && s.pairingCode.trim() ? s.pairingCode.trim() : void 0,
    agents: Array.isArray(s.agents) && s.agents.length ? s.agents.filter(Boolean) : [...DEFAULTS.agents],
    agentMap,
    mediaMaxMb: typeof s.mediaMaxMb === "number" ? s.mediaMaxMb : DEFAULTS.mediaMaxMb,
    stream: {
      mode: s.stream?.mode === "off" ? "off" : "typewriter",
      chunk: typeof s.stream?.chunk === "number" ? s.stream.chunk : DEFAULTS.stream.chunk,
      delayMs: typeof s.stream?.delayMs === "number" ? s.stream.delayMs : DEFAULTS.stream.delayMs
    },
    agentConcurrency: typeof s.agentConcurrency === "number" ? s.agentConcurrency : DEFAULTS.agentConcurrency,
    agentQueueMax: typeof s.agentQueueMax === "number" ? s.agentQueueMax : DEFAULTS.agentQueueMax,
    tickMs: typeof s.tickMs === "number" ? s.tickMs : DEFAULTS.tickMs,
    agentTurnTimeoutSec: typeof s.agentTurnTimeoutSec === "number" ? s.agentTurnTimeoutSec : DEFAULTS.agentTurnTimeoutSec
  };
  const posInt = (label, v) => {
    if (!Number.isInteger(v) || v <= 0) throw new Error(`riverdesk: ${label} must be a positive integer (got ${v})`);
  };
  const nonNegInt = (label, v) => {
    if (!Number.isInteger(v) || v < 0) throw new Error(`riverdesk: ${label} must be a non-negative integer (got ${v})`);
  };
  posInt("stream.chunk", cfg.stream.chunk);
  nonNegInt("stream.delayMs", cfg.stream.delayMs);
  posInt("agentConcurrency", cfg.agentConcurrency);
  nonNegInt("agentQueueMax", cfg.agentQueueMax);
  posInt("tickMs", cfg.tickMs);
  posInt("agentTurnTimeoutSec", cfg.agentTurnTimeoutSec);
  if (!(cfg.mediaMaxMb > 0) || !Number.isFinite(cfg.mediaMaxMb)) {
    throw new Error(`riverdesk: mediaMaxMb must be a positive number (got ${cfg.mediaMaxMb})`);
  }
  return cfg;
}

// src/channel.ts
function rdSection(cfg) {
  return cfg.channels?.[RD_CHANNEL_ID];
}
function resolveAccount(cfg, accountId) {
  const section = rdSection(cfg);
  if (!section) throw new Error("riverdesk: channels.riverdesk is not configured");
  const resolved = resolveRdConfig(section);
  return {
    accountId: accountId ?? null,
    serverUrl: resolved.serverUrl,
    pubkeyId: resolved.pubkeyId,
    agents: resolved.agents,
    allowFrom: section.allowFrom ?? [],
    dmPolicy: section?.dmSecurity
  };
}
var configAdapter = {
  // One implicit account when the block exists; none otherwise (must not throw).
  listAccountIds: (cfg) => rdSection(cfg) ? [RD_CHANNEL_ID] : [],
  // Reuse the resolver above (enforces the keypair-reuse invariant).
  resolveAccount: (cfg, accountId) => resolveAccount(cfg, accountId),
  inspectAccount: (cfg, accountId) => {
    try {
      return resolveAccount(cfg, accountId);
    } catch {
      return null;
    }
  },
  defaultAccountId: () => RD_CHANNEL_ID,
  isConfigured: (_account, cfg) => !!rdSection(cfg),
  resolveAllowFrom: ({ cfg }) => {
    const s = rdSection(cfg);
    return s ? s.allowFrom ?? void 0 : void 0;
  }
};
var base = createChannelPluginBase({
  id: RD_CHANNEL_ID,
  // Declare capabilities explicitly so the descriptor carries them at runtime
  // (codex r2): RD is a single-conversation "channel" chat type; media stays
  // reserved (W11a text parity) but the flag is additive/honest.
  capabilities: { chatTypes: ["channel"], reply: true, media: false, blockStreaming: false },
  // The account-accessor adapter (codex r3): supplied for real, not cast in.
  config: configAdapter,
  // RD is configured MANUALLY (the operator writes a `channels.riverdesk` block);
  // there is no interactive setup wizard that writes account config, so the
  // required `applyAccountConfig` is an identity passthrough (config is already
  // authored by the operator; nothing to mutate). Real ChannelSetupAdapter shape
  // (2026.6.11): the old resolveAccount/inspectAccount members do not exist.
  setup: {
    applyAccountConfig: ({ cfg }) => cfg
  }
});
var chatBase = { ...base, capabilities: base.capabilities, config: base.config };
var riverdeskPlugin = createChatChannelPlugin({
  base: chatBase,
  // DM security: allowlist of app peers permitted to reach the agent.
  security: {
    dm: {
      channelKey: RD_CHANNEL_ID,
      resolvePolicy: (account) => account.dmPolicy,
      resolveAllowFrom: (account) => account.allowFrom,
      defaultPolicy: "allowlist"
    }
  },
  // Threading: RD replies go back to the originating chat (single conversation).
  threading: { topLevelReplyToMode: "reply" }
});

// src/ws-client.ts
import { WebSocket } from "ws";
import { randomUUID as randomUUID2 } from "node:crypto";

// src/e2ee.ts
import { readFileSync, writeFileSync, existsSync, mkdirSync, chmodSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { createRequire } from "node:module";
var _require = createRequire(import.meta.url);
var _sodium = _require("libsodium-wrappers-sumo");
var sodium;
async function initE2EE() {
  await _sodium.ready;
  sodium = _sodium;
}
var b64 = (u) => sodium.to_base64(u, sodium.base64_variants.ORIGINAL);
var unb64 = (s) => sodium.from_base64(s, sodium.base64_variants.ORIGINAL);
function sessionKeys(role, myPublic, mySecret, peerPublic) {
  if (role === "client") {
    const r2 = sodium.crypto_kx_client_session_keys(myPublic, mySecret, peerPublic);
    return { rx: r2.sharedRx, tx: r2.sharedTx };
  }
  const r = sodium.crypto_kx_server_session_keys(myPublic, mySecret, peerPublic);
  return { rx: r.sharedRx, tx: r.sharedTx };
}
var X25519_KEYLEN = 32;
function assertKeyPairConsistent(publicKey, secretKey) {
  if (publicKey.length !== X25519_KEYLEN) throw new Error(`riverdesk: keyfile publicKey must be ${X25519_KEYLEN} bytes (got ${publicKey.length})`);
  if (secretKey.length !== X25519_KEYLEN) throw new Error(`riverdesk: keyfile secretKey must be ${X25519_KEYLEN} bytes (got ${secretKey.length})`);
  const derived = sodium.crypto_scalarmult_base(secretKey);
  if (!sodium.memcmp(derived, publicKey)) {
    throw new Error("riverdesk: keyfile publicKey does not match secretKey (corrupt or substituted keyfile) \u2014 refusing to start");
  }
}
function readAndValidateKeyPair(file) {
  const st = statSync(file);
  if (!st.isFile()) throw new Error(`riverdesk: keyfile ${file} is not a regular file \u2014 refusing to start`);
  if (st.mode & 63) {
    throw new Error(`riverdesk: keyfile ${file} has unsafe permissions (mode ${(st.mode & 511).toString(8)}) \u2014 must be 0600 exactly; refusing to start (chmod 600)`);
  }
  const j = JSON.parse(readFileSync(file, "utf8"));
  if (typeof j?.publicKey !== "string" || typeof j?.secretKey !== "string") {
    throw new Error("riverdesk: keyfile must contain base64 publicKey + secretKey strings");
  }
  const publicKey = unb64(j.publicKey);
  const secretKey = unb64(j.secretKey);
  assertKeyPairConsistent(publicKey, secretKey);
  return { publicKey, secretKey, pubkeyB64: j.publicKey };
}
function loadOrCreateKeyPair(file) {
  if (existsSync(file)) return readAndValidateKeyPair(file);
  const kp = sodium.crypto_kx_keypair();
  const rec = { publicKey: b64(kp.publicKey), secretKey: b64(kp.privateKey) };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(rec), { mode: 384 });
  chmodSync(file, 384);
  return { publicKey: kp.publicKey, secretKey: kp.privateKey, pubkeyB64: rec.publicKey };
}
function fingerprint(pubkeyB64) {
  const h = sodium.crypto_hash_sha256(unb64(pubkeyB64));
  const hex = Array.from(h.slice(0, 16)).map((x) => x.toString(16).padStart(2, "0"));
  return "SHA256:" + hex.join(":");
}
function seal(plaintext, role, myPublic, mySecret, peerPublic, chatId, senderPubkeyId, recipientPubkeyId) {
  const { tx } = sessionKeys(role, myPublic, mySecret, peerPublic);
  const nonce = sodium.randombytes_buf(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  const ct = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    sodium.from_string(plaintext),
    sodium.from_string(chatId),
    // AAD = chatId（绑死到任务，防跨 chat 重放）
    null,
    nonce,
    tx
  );
  return {
    alg: "xchacha20poly1305",
    nonce: b64(nonce),
    ciphertext: b64(ct),
    sender_pubkey_id: senderPubkeyId,
    recipient_pubkey_id: recipientPubkeyId
  };
}
function open(env, role, myPublic, mySecret, peerPublic, chatId) {
  const { rx } = sessionKeys(role, myPublic, mySecret, peerPublic);
  const pt = sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
    null,
    unb64(env.ciphertext),
    sodium.from_string(chatId),
    unb64(env.nonce),
    rx
  );
  return sodium.to_string(pt);
}
function decodePubkey(b64s) {
  return unb64(b64s);
}
function assertValidEnvelope(env, expectedRecipientPubkeyId, maxCiphertextBytes = 1048576) {
  if (env.alg !== "xchacha20poly1305") throw new Error(`envelope alg must be xchacha20poly1305 (got ${String(env.alg)})`);
  if (typeof env.sender_pubkey_id !== "string" || !env.sender_pubkey_id) throw new Error("envelope missing sender_pubkey_id");
  if (env.recipient_pubkey_id !== expectedRecipientPubkeyId) {
    throw new Error(`envelope recipient_pubkey_id ${String(env.recipient_pubkey_id)} != ${expectedRecipientPubkeyId} (not addressed to us)`);
  }
  const nonce = unb64(env.nonce);
  if (nonce.length !== sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES) {
    throw new Error(`envelope nonce must be ${sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES} bytes (got ${nonce.length})`);
  }
  const ct = unb64(env.ciphertext);
  if (ct.length < sodium.crypto_aead_xchacha20poly1305_ietf_ABYTES) {
    throw new Error(`envelope ciphertext shorter than AEAD tag (${ct.length} < ${sodium.crypto_aead_xchacha20poly1305_ietf_ABYTES})`);
  }
  if (ct.length > maxCiphertextBytes) throw new Error(`envelope ciphertext exceeds ${maxCiphertextBytes} bytes (got ${ct.length})`);
}
function genContentKey() {
  const key = sodium.crypto_aead_xchacha20poly1305_ietf_keygen();
  const nonce = sodium.randombytes_buf(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  return { keyB64: b64(key), nonceB64: b64(nonce) };
}
function sealBlob(plaintext, km, attachmentId) {
  return sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    plaintext,
    sodium.from_string(attachmentId),
    null,
    unb64(km.nonceB64),
    unb64(km.keyB64)
  );
}
function openBlob(ciphertext, km, attachmentId) {
  return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
    null,
    ciphertext,
    sodium.from_string(attachmentId),
    unb64(km.nonceB64),
    unb64(km.keyB64)
  );
}
function sha256B64(bytes) {
  return b64(sodium.crypto_hash_sha256(bytes));
}
function isCipher(body) {
  return !!body && typeof body.alg === "string" && typeof body.ciphertext === "string" && typeof body.nonce === "string" && typeof body.sender_pubkey_id === "string" && typeof body.recipient_pubkey_id === "string";
}

// src/outbox.ts
import { existsSync as existsSync2, mkdirSync as mkdirSync2, readFileSync as readFileSync2, writeFileSync as writeFileSync2, renameSync, chmodSync as chmodSync2 } from "node:fs";
import { dirname as dirname2 } from "node:path";
function createOutbox(file, opts = {}) {
  const max = opts.max ?? 512;
  const log = opts.log ?? ((...a) => console.log((/* @__PURE__ */ new Date()).toISOString(), "[rd-outbox]", ...a));
  const order = [];
  const byId = /* @__PURE__ */ new Map();
  function load() {
    if (!existsSync2(file)) return;
    let parsed;
    try {
      parsed = JSON.parse(readFileSync2(file, "utf8"));
    } catch {
      log(`corrupt outbox file ${file} \u2014 starting empty`);
      return;
    }
    const arr = Array.isArray(parsed) ? parsed : [];
    for (const raw of arr) {
      const e = raw;
      if (e && typeof e.id === "string" && e.id && e.frame && typeof e.frame === "object" && !byId.has(e.id)) {
        const entry = {
          id: e.id,
          frame: e.frame,
          ts: typeof e.ts === "number" ? e.ts : Date.now(),
          attempts: typeof e.attempts === "number" ? e.attempts : 0
        };
        order.push(entry.id);
        byId.set(entry.id, entry);
      }
    }
    if (byId.size) log(`loaded ${byId.size} pending outbound frame(s) from ${file}`);
  }
  function persist() {
    const dir = dirname2(file);
    try {
      if (!existsSync2(dir)) mkdirSync2(dir, { recursive: true });
      const snapshot = order.map((id) => byId.get(id)).filter(Boolean);
      const tmp = `${file}.tmp`;
      writeFileSync2(tmp, JSON.stringify(snapshot), { mode: 384 });
      chmodSync2(tmp, 384);
      renameSync(tmp, file);
    } catch (e) {
      log(`persist failed (${e.message}) \u2014 outbox held in memory only`);
    }
  }
  load();
  return {
    enqueue(frame) {
      const id = frame?.id;
      if (typeof id !== "string" || !id) {
        log("enqueue skipped: frame has no string id");
        return;
      }
      if (byId.has(id)) return;
      const entry = { id, frame, ts: Date.now(), attempts: 0 };
      order.push(id);
      byId.set(id, entry);
      while (order.length > max) {
        const evict = order.shift();
        if (evict !== void 0) {
          byId.delete(evict);
          log(`outbox full (max=${max}) \u2014 evicted oldest unacked frame ${evict}`);
        }
      }
      persist();
    },
    remove(id) {
      if (!byId.has(id)) return false;
      byId.delete(id);
      const idx = order.indexOf(id);
      if (idx >= 0) order.splice(idx, 1);
      persist();
      return true;
    },
    list() {
      return order.map((id) => byId.get(id)).filter(Boolean);
    },
    size() {
      return byId.size;
    }
  };
}

// src/media.ts
import { randomUUID } from "node:crypto";
import { mkdirSync as mkdirSync3, writeFileSync as writeFileSync3, readFileSync as readFileSync3, statSync as statSync2, existsSync as existsSync3, readdirSync, rmSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
var MAX_ATTACHMENTS = 4;
var MIME_EXT = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/ogg": "ogg",
  "audio/webm": "weba",
  "audio/wav": "wav",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov"
};
function extForMime(mime) {
  return MIME_EXT[mime?.toLowerCase?.() ?? ""] ?? "bin";
}
function kindForMime(mime) {
  const m = (mime ?? "").toLowerCase();
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("audio/")) return "audio";
  if (m.startsWith("video/")) return "video";
  return "file";
}
function safeBaseName(name) {
  const raw = (name ?? "media").replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "").slice(0, 64);
  return raw.length ? raw.replace(/\.[^.]*$/, "") : "media";
}
function httpTransport(apiUrl, pluginToken, fetchImpl = fetch) {
  const base2 = apiUrl.replace(/\/$/, "");
  return {
    async upload(bytes, kind, mimeHint, proposedId) {
      const headers = {
        "content-type": "application/octet-stream",
        "x-rd-kind": kind,
        "x-rd-mime-hint": mimeHint
      };
      if (proposedId) headers["x-rd-attachment-id"] = proposedId;
      const bodyBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const r = await fetchImpl(`${base2}/media?token=${encodeURIComponent(pluginToken)}`, {
        method: "POST",
        headers,
        body: bodyBuf
      });
      if (!r.ok) throw new Error(`media upload failed: ${r.status}`);
      return await r.json();
    },
    async download(attachmentId) {
      const r = await fetchImpl(`${base2}/media/${encodeURIComponent(attachmentId)}?token=${encodeURIComponent(pluginToken)}`);
      if (r.status === 404) throw new Error("MEDIA_NOT_FOUND");
      if (r.status === 410) throw new Error("MEDIA_ORPHANED");
      if (!r.ok) throw new Error(`media download failed: ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    }
  };
}
function inboundTmpDir() {
  const d = join(tmpdir(), "riverdesk-inbound-media");
  mkdirSync3(d, { recursive: true });
  return d;
}
async function fetchInboundAttachments(descriptors, transport, mediaMaxMb) {
  const maxBytes = Math.floor(mediaMaxMb * 1024 * 1024);
  if (descriptors.length > MAX_ATTACHMENTS) {
    throw new Error(`too many attachments: ${descriptors.length} > ${MAX_ATTACHMENTS}`);
  }
  const dir = inboundTmpDir();
  const mediaPaths = [];
  const mediaTypes = [];
  const tempFiles = [];
  try {
    for (const d of descriptors) {
      const cipher = await transport.download(d.attachmentId);
      if (cipher.length > maxBytes) throw new Error(`inbound attachment ${d.attachmentId} exceeds mediaMaxMb`);
      const gotSha = sha256B64(cipher);
      if (d.sha256 && gotSha !== d.sha256) throw new Error(`sha256 mismatch for ${d.attachmentId}`);
      const km = { keyB64: d.key, nonceB64: d.nonce };
      const plain = openBlob(cipher, km, d.attachmentId);
      if (d.size && plain.length !== d.size) throw new Error(`size mismatch for ${d.attachmentId}`);
      const fname = `${safeBaseName(d.name)}-${randomUUID().slice(0, 8)}.${extForMime(d.mime)}`;
      const p = join(dir, fname);
      writeFileSync3(p, Buffer.from(plain), { mode: 384 });
      mediaPaths.push(p);
      mediaTypes.push(d.kind);
      tempFiles.push(p);
    }
  } catch (e) {
    cleanTempFiles(tempFiles);
    throw e;
  }
  return { mediaPaths, mediaTypes, tempFiles };
}
function cleanTempFiles(files) {
  for (const f of files) {
    try {
      unlinkSync(f);
    } catch {
    }
  }
}
var EXT_MIME = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  wav: "audio/wav",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime"
};
function mimeForPath(p) {
  const ext = (p.split(".").pop() ?? "").toLowerCase();
  return EXT_MIME[ext] ?? "application/octet-stream";
}
async function uploadOutboundAttachment(src, transport, mediaMaxMb, thumbnailer) {
  const maxBytes = Math.floor(mediaMaxMb * 1024 * 1024);
  const st = statSync2(src.filePath);
  if (st.size > maxBytes) throw new Error(`outbound file exceeds mediaMaxMb (${st.size} > ${maxBytes})`);
  const plain = new Uint8Array(readFileSync3(src.filePath));
  const mime = src.mime ?? mimeForPath(src.filePath);
  const kind = kindForMime(mime);
  const desc = await sealAndUpload(plain, mime, kind, transport, src.name);
  if (kind === "image" && thumbnailer) {
    try {
      const thumb = await thumbnailer(plain, mime);
      if (thumb) {
        const td = await sealAndUpload(thumb.bytes, thumb.mime, "thumb", transport);
        desc.thumbAttachmentId = td.attachmentId;
        desc.thumbKey = td.key;
        desc.thumbNonce = td.nonce;
      }
    } catch {
    }
  }
  if (src.width) desc.width = src.width;
  if (src.height) desc.height = src.height;
  if (src.durationMs) desc.durationMs = src.durationMs;
  return desc;
}
async function sealAndUpload(plain, mime, kind, transport, name) {
  const km = genContentKey();
  const proposedId = "att-" + randomUUID();
  const cipher = sealBlob(plain, km, proposedId);
  const up = await transport.upload(cipher, kind, mime, proposedId);
  let attachmentId = up.attachmentId;
  let sha256 = up.sha256;
  if (attachmentId !== proposedId) {
    const cipher2 = sealBlob(plain, km, attachmentId);
    const up2 = await transport.upload(cipher2, kind, mime, attachmentId);
    attachmentId = up2.attachmentId;
    sha256 = up2.sha256;
  }
  return {
    attachmentId,
    key: km.keyB64,
    nonce: km.nonceB64,
    mime,
    kind,
    size: plain.length,
    sha256,
    name: name ?? void 0
  };
}
function buildMediaEnvelope(text, attachments) {
  return { ...text ? { text } : {}, attachments };
}
function parseMediaEnvelope(plaintextJson) {
  const obj = JSON.parse(plaintextJson);
  const attachments = Array.isArray(obj?.attachments) ? obj.attachments : [];
  return { text: typeof obj?.text === "string" ? obj.text : void 0, attachments };
}

// src/ws-client.ts
function buildHello(cfg, keys) {
  return {
    type: "hello",
    id: "plg-hello",
    ts: Date.now(),
    protocol: 1,
    caps: ["text"],
    agents: cfg.agents,
    // W6a §3.1: declare served agentIds
    // W11a additive enablers (DESIGN B.7): declare media capability + kinds.
    // Old P0b connector implicitly says media:false → fallback-detection signal.
    capabilities: { e2ee: true, media: true },
    mediaKinds: ["image", "audio", "video", "file"],
    e2ee: { pubkeyId: cfg.pubkeyId, pubkey: keys.pubkeyB64, fingerprint: fingerprint(keys.pubkeyB64) }
  };
}
function dedupKey(m) {
  const body = m.body;
  if (body?.alg === "xchacha20poly1305") {
    const nonce = String(body.nonce ?? "");
    const sender = String(body.sender_pubkey_id ?? "");
    return `cn:${String(m.chatId)}:${sender}:${nonce}`;
  }
  return typeof m.serverMsgId === "string" && m.serverMsgId ? `sid:${m.serverMsgId}` : `cs:${String(m.chatId)}:${String(m.seq)}`;
}
function createBoundedSeen(max = 4096) {
  const s = /* @__PURE__ */ new Set();
  return {
    has: (k) => s.has(k),
    mark: (k) => {
      s.add(k);
      if (s.size > max) {
        const f = s.values().next().value;
        if (f !== void 0) s.delete(f);
      }
    },
    // Release a key reserved pre-admission that turned out NOT to be processed
    // (decrypt failure / overflow reject) so the server's redelivery can re-run it.
    unmark: (k) => {
      s.delete(k);
    },
    size: () => s.size
  };
}
var sleep = (ms, signal) => new Promise((resolve) => {
  if (signal?.aborted) return resolve();
  const onAbort = () => {
    clearTimeout(t);
    resolve();
  };
  const t = setTimeout(() => {
    signal?.removeEventListener("abort", onAbort);
    resolve();
  }, ms);
  signal?.addEventListener("abort", onAbort, { once: true });
});
function chunkText(s, n) {
  const out = [];
  for (let i = 0; i < s.length; i += n) out.push(s.slice(i, i + n));
  return out.length ? out : [""];
}
function resolveApiUrl(serverUrl, apiUrl) {
  if (apiUrl?.trim()) return apiUrl.trim().replace(/\/$/, "");
  const u = new URL(serverUrl);
  u.protocol = u.protocol === "wss:" ? "https:" : "http:";
  if (u.pathname.endsWith("/plugin")) u.pathname = u.pathname.slice(0, -"/plugin".length);
  if (!u.pathname.endsWith("/api")) u.pathname = `${u.pathname.replace(/\/$/, "")}/api`;
  u.search = "";
  u.hash = "";
  return u.toString().replace(/\/$/, "");
}
var unpackText = (jsonStr) => {
  let parsed;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    return jsonStr;
  }
  const t = parsed?.text;
  if (t === void 0 || t === null) return "";
  if (typeof t !== "string") throw new Error(`decrypted payload .text must be a string (got ${typeof t})`);
  return t;
};
function startWsClient(deps) {
  const { cfg, keys, runner } = deps;
  const log = deps.log ?? ((...a) => console.log((/* @__PURE__ */ new Date()).toISOString(), "[rd-channel]", ...a));
  const outbox = deps.outbox ?? createOutbox(`${cfg.keyFile}.rd-outbox.json`, { log });
  const apiUrl = resolveApiUrl(cfg.serverUrl, cfg.apiUrl);
  const mediaTransport = httpTransport(apiUrl, cfg.pluginToken);
  const url = (() => {
    const u = new URL(cfg.serverUrl);
    u.searchParams.set("token", cfg.pluginToken);
    return u.toString();
  })();
  let _inFlight = 0;
  const _queue = [];
  function acquireSlot(signal) {
    if (_inFlight < cfg.agentConcurrency) {
      _inFlight++;
      return Promise.resolve(true);
    }
    if (_queue.length >= cfg.agentQueueMax) return Promise.resolve(false);
    return new Promise((resolve) => {
      const entry = {
        grant: () => {
          _inFlight++;
          resolve(true);
        },
        cancel: () => {
          resolve(false);
        }
      };
      _queue.push(entry);
      if (signal?.aborted) {
        const idx = _queue.indexOf(entry);
        if (idx >= 0) _queue.splice(idx, 1);
        resolve(false);
      } else signal?.addEventListener("abort", () => {
        const idx = _queue.indexOf(entry);
        if (idx >= 0) {
          _queue.splice(idx, 1);
          resolve(false);
        }
      }, { once: true });
    });
  }
  function releaseSlot() {
    _inFlight--;
    const next = _queue.shift();
    if (next) next.grant();
  }
  function drainQueue() {
    let entry;
    while ((entry = _queue.shift()) !== void 0) entry.cancel();
  }
  const sessionLane = /* @__PURE__ */ new Map();
  function onLane(key, fn) {
    const prev = sessionLane.get(key) ?? Promise.resolve();
    const result = prev.then(fn, fn);
    const tail = result.then(() => void 0, () => void 0).finally(() => {
      if (sessionLane.get(key) === tail) sessionLane.delete(key);
    });
    sessionLane.set(key, tail);
    return result;
  }
  const seen = createBoundedSeen(4096);
  const archiveState = /* @__PURE__ */ new Map();
  const registry = /* @__PURE__ */ new Map();
  const senderKeys = /* @__PURE__ */ new Map();
  const bytesEq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  function archiveSenderKey(id, pk) {
    const list = senderKeys.get(id);
    if (!list) {
      senderKeys.set(id, [pk]);
      return;
    }
    if (!list.some((k) => bytesEq(k, pk))) list.push(pk);
  }
  function ingestPubkeys(list, revokedList) {
    if (Array.isArray(revokedList)) {
      for (const p of revokedList) {
        if (p?.pubkeyId && typeof p.pubkey === "string" && p.pubkeyId !== cfg.pubkeyId) {
          try {
            archiveSenderKey(p.pubkeyId, decodePubkey(p.pubkey));
          } catch {
          }
        }
      }
    }
    if (!Array.isArray(list)) return;
    registry.clear();
    for (const p of list) {
      if (p?.pubkeyId && typeof p.pubkey === "string" && p.pubkeyId !== cfg.pubkeyId) {
        let pk;
        try {
          pk = decodePubkey(p.pubkey);
        } catch {
          continue;
        }
        archiveSenderKey(p.pubkeyId, pk);
        if (p.endpoint === "plugin") continue;
        registry.set(p.pubkeyId, pk);
      }
    }
  }
  function sealForAllRecipients(plaintext, chatId) {
    const out = [];
    for (const [recipientId, recipientPk] of registry) {
      out.push(seal(plaintext, "server", keys.publicKey, keys.secretKey, recipientPk, chatId, cfg.pubkeyId, recipientId));
    }
    return out;
  }
  function decodeInbound(m) {
    const body = m.body;
    if (isCipher(body)) {
      assertValidEnvelope(body, cfg.pubkeyId);
      const senderId = body.sender_pubkey_id;
      const candidates = [];
      const activePk = registry.get(senderId);
      if (activePk) candidates.push(activePk);
      for (const k of senderKeys.get(senderId) ?? []) if (!candidates.some((c) => bytesEq(c, k))) candidates.push(k);
      if (candidates.length === 0) throw new Error(`unknown sender_pubkey_id ${senderId}`);
      let plaintext;
      let lastErr;
      let senderPk = candidates[0];
      for (const pk of candidates) {
        try {
          plaintext = open(body, "server", keys.publicKey, keys.secretKey, pk, m.chatId);
          senderPk = pk;
          break;
        } catch (e) {
          lastErr = e;
        }
      }
      if (plaintext === void 0) throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
      if (m.kind === "media") {
        try {
          const env = parseMediaEnvelope(plaintext);
          return {
            text: env.text ?? "",
            attachments: env.attachments,
            makeBody: (plainTextPayload) => seal(plainTextPayload, "server", keys.publicKey, keys.secretKey, senderPk, m.chatId, cfg.pubkeyId, body.sender_pubkey_id),
            makeEnvelopes: (plainTextPayload) => sealForAllRecipients(plainTextPayload, m.chatId)
          };
        } catch {
        }
      }
      const text = unpackText(plaintext);
      const recipientId = body.sender_pubkey_id;
      return {
        text,
        makeBody: (plainTextPayload) => seal(plainTextPayload, "server", keys.publicKey, keys.secretKey, senderPk, m.chatId, cfg.pubkeyId, recipientId),
        makeEnvelopes: (plainTextPayload) => sealForAllRecipients(plainTextPayload, m.chatId)
      };
    }
    if (typeof body?.plaintext === "string") {
      if (m.kind === "media") {
        try {
          const env = parseMediaEnvelope(body.plaintext);
          return {
            text: env.text ?? "",
            attachments: env.attachments,
            makeBody: (plainTextPayload) => ({ plaintext: plainTextPayload }),
            makeEnvelopes: () => []
          };
        } catch {
        }
      }
      return { text: body.plaintext, makeBody: (plainTextPayload) => ({ plaintext: plainTextPayload }), makeEnvelopes: () => [] };
    }
    throw new Error("inbound body is neither a valid cipher envelope nor a { plaintext } body");
  }
  function sendWorking(ws, chatId, agentId, state) {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: "agent.working", ts: Date.now(), chatId, agentId, state }));
  }
  let stopped = false;
  let backoff = 500;
  let sock = null;
  let reconnectTimer = null;
  let currentAbort = null;
  function connect() {
    if (stopped) return;
    const ws = new WebSocket(url, { maxPayload: 4 * 1024 * 1024 });
    sock = ws;
    let tickTimer = null;
    const stopTick = () => {
      if (tickTimer) {
        clearInterval(tickTimer);
        tickTimer = null;
      }
    };
    let alive = true;
    const ac = new AbortController();
    currentAbort = ac;
    const safeSend = (obj) => {
      if (!alive || ws.readyState !== WebSocket.OPEN) return false;
      try {
        ws.send(JSON.stringify(obj));
        return true;
      } catch {
        return false;
      }
    };
    const sendTerminal = (frame) => {
      outbox.enqueue(frame);
      return safeSend(frame);
    };
    ws.on("open", () => {
      log("connected \u2192 sending hello (with e2ee pubkey + media caps)");
      safeSend(buildHello(cfg, keys));
      stopTick();
      tickTimer = setInterval(() => {
        if (alive && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "tick", ts: Date.now() }));
      }, cfg.tickMs);
    });
    ws.on("message", async (raw) => {
      let m;
      try {
        m = JSON.parse(raw.toString());
      } catch {
        return;
      }
      switch (m.type) {
        case "hello-ok": {
          backoff = 500;
          ingestPubkeys(m.pubkeys, m.revokedPubkeys);
          log(`hello-ok, ready. peers=${registry.size}`);
          const pending = outbox.list();
          if (pending.length) {
            log(`flushing ${pending.length} pending outbound frame(s) from outbox`);
            for (const e of pending) safeSend(e.frame);
          }
          break;
        }
        case "keys.update":
          ingestPubkeys(m.pubkeys, m.revokedPubkeys);
          log(`keys.update, peers=${registry.size}`);
          break;
        case "tick":
          break;
        // Root-fix A: an ACK confirms server receipt of a terminal frame → drop it from the
        // outbox so it is not re-flushed on the next hello-ok. `re` mirrors the frame id
        // ("plg-…"). Unknown/absent ids are a harmless no-op (e.g. ACKs for frames we
        // don't track). Non-terminal frames (deltas, working) are never enqueued.
        case "ack":
          if (typeof m.re === "string" && m.re) outbox.remove(m.re);
          break;
        case "error":
          log("server error:", m.code, m.message);
          break;
        case "task.create":
          break;
        // server notification; no action needed
        // W7 §3.14: memory archive before task delete — in-process agent turn on the
        // SAME session key, no delivery. Server deletes chat only after ack.
        case "task.archive": {
          if (typeof m.chatId !== "string" || typeof m.agentId !== "string") {
            log("task.archive: malformed frame, ignoring");
            break;
          }
          if (!cfg.agents.includes(m.agentId)) {
            log(`task.archive AGENT_MISMATCH chat=${m.chatId} agent=${m.agentId}`);
            safeSend({ type: "error", re: m.id, code: "AGENT_MISMATCH", message: `agent ${m.agentId} not served`, retryable: false, ts: Date.now() });
            break;
          }
          const ak = `arch:${m.chatId}`;
          const archiveCurState = archiveState.get(ak);
          if (archiveCurState === "completed") {
            log(`task.archive DUPLICATE (completed) chat=${m.chatId} \u2014 ack ok:true`);
            safeSend({ type: "task.archive-ok", re: m.id, ok: true, chatId: m.chatId, ts: Date.now() });
            break;
          }
          if (archiveCurState === "pending") {
            log(`task.archive DUPLICATE (in-flight) chat=${m.chatId} \u2014 ack ok:false, retryAfterMs:2000`);
            safeSend({ type: "task.archive-ok", re: m.id, ok: false, chatId: m.chatId, retryAfterMs: 2e3, ts: Date.now() });
            break;
          }
          archiveState.set(ak, "pending");
          const archiveGranted = await acquireSlot(ac.signal);
          if (!archiveGranted) {
            archiveState.delete(ak);
            log(`task.archive REJECTED (agent queue full) chat=${m.chatId}`);
            safeSend({ type: "task.archive-ok", re: m.id, ok: false, chatId: m.chatId, retryAfterMs: 2e3, ts: Date.now() });
            break;
          }
          const sessionKey = deriveSessionKey(m.agentId, m.chatId, cfg.agentMap);
          onLane(sessionKey, async () => {
            if (ac.signal.aborted) {
              archiveState.delete(ak);
              releaseSlot();
              log(`task.archive skipped (socket closed) chat=${m.chatId}`);
              return;
            }
            try {
              await runner.archive({ chatId: m.chatId, agentId: m.agentId, sessionKey, signal: ac.signal });
              archiveState.set(ak, "completed");
              safeSend({ type: "task.archive-ok", re: m.id, ok: true, chatId: m.chatId, ts: Date.now() });
              log(`task.archive done \u2192 memory saved chat=${m.chatId} agent=${m.agentId}`);
            } catch (e) {
              archiveState.delete(ak);
              log("task.archive error:", e.message);
              safeSend({ type: "task.archive-ok", re: m.id, ok: false, chatId: m.chatId, ts: Date.now() });
            } finally {
              releaseSlot();
            }
          });
          break;
        }
        case "inbound.message": {
          if (typeof m.chatId !== "string" || typeof m.agentId !== "string" || m.seq === void 0) {
            log("inbound.message: malformed frame, ignoring");
            break;
          }
          if (!cfg.agents.includes(m.agentId)) {
            log(`inbound AGENT_MISMATCH chat=${m.chatId} agent=${m.agentId} not in [${cfg.agents.join(",")}]`);
            safeSend({ type: "error", re: m.id, code: "AGENT_MISMATCH", message: `agent ${m.agentId} not served`, retryable: false, ts: Date.now() });
            break;
          }
          const k = dedupKey(m);
          if (seen.has(k)) {
            log(`inbound DUPLICATE ${k} chat=${m.chatId} \u2014 ack, not re-running`);
            safeSend({ type: "ack", re: m.id, seq: m.seq, ts: Date.now() });
            break;
          }
          seen.mark(k);
          let dec;
          try {
            dec = decodeInbound(m);
          } catch (e) {
            seen.unmark(k);
            log("inbound decrypt/validate failed:", e.message);
            safeSend({ type: "error", re: m.id, code: "DECRYPT_FAILED", message: e.message, retryable: true, chatId: m.chatId, agentId: m.agentId, seq: m.seq, ts: Date.now() });
            break;
          }
          const { text, makeBody, makeEnvelopes, attachments } = dec;
          const enc = isCipher(m.body) ? "cipher" : "plain";
          log(`inbound chat=${m.chatId} agent=${m.agentId} seq=${m.seq} enc=${enc}: "${text.slice(0, 60)}"`);
          const granted = await acquireSlot(ac.signal);
          if (!granted) {
            seen.unmark(k);
            log(`inbound REJECTED (agent queue full) chat=${m.chatId}`);
            safeSend({ type: "inbound.rejected", ts: Date.now(), chatId: m.chatId, agentId: m.agentId, seq: m.seq, serverMsgId: m.serverMsgId, retryAfterMs: 2e3 });
            break;
          }
          const ackSent = safeSend({ type: "ack", re: m.id, seq: m.seq, ts: Date.now() });
          if (!ackSent) {
            seen.unmark(k);
            releaseSlot();
            log(`ack failed (socket closed) chat=${m.chatId} \u2014 unmark + release for redelivery`);
            break;
          }
          const sessionKey = deriveSessionKey(m.agentId, m.chatId, cfg.agentMap);
          let workingCleared = false;
          const clearWorking = () => {
            if (!workingCleared) {
              workingCleared = true;
              sendWorking(ws, m.chatId, m.agentId, "idle");
            }
          };
          onLane(sessionKey, async () => {
            if (ac.signal.aborted) {
              seen.unmark(k);
              releaseSlot();
              log(`turn skipped (socket closed) chat=${m.chatId}`);
              return;
            }
            sendWorking(ws, m.chatId, m.agentId, "working");
            try {
              const inboundMedia = attachments?.length ? await fetchInboundAttachments(attachments, mediaTransport, cfg.mediaMaxMb) : { mediaPaths: [], mediaTypes: [], tempFiles: [] };
              let raw2;
              try {
                raw2 = await runner.runTurn(text, {
                  chatId: m.chatId,
                  agentId: m.agentId,
                  sessionKey,
                  signal: ac.signal,
                  mediaPaths: inboundMedia.mediaPaths,
                  mediaTypes: inboundMedia.mediaTypes
                });
              } finally {
                cleanTempFiles(inboundMedia.tempFiles);
              }
              const reply = typeof raw2 === "string" ? raw2 : raw2?.text ?? "";
              const replyMedia = typeof raw2 === "string" ? [] : raw2?.media ?? [];
              const idem = "plgreply-" + randomUUID2().slice(0, 8);
              if (replyMedia.length > 0) {
                const uploaded = await Promise.all(replyMedia.map((src) => uploadOutboundAttachment(src, mediaTransport, cfg.mediaMaxMb)));
                const mediaPayload = JSON.stringify(buildMediaEnvelope(reply, uploaded));
                clearWorking();
                const mediaEnvelopes = makeEnvelopes(mediaPayload);
                sendTerminal({
                  type: "outbound.message",
                  id: "plg-" + randomUUID2().slice(0, 8),
                  ts: Date.now(),
                  chatId: m.chatId,
                  agentId: m.agentId,
                  kind: "media",
                  replyToSeq: m.seq,
                  idempotencyKey: idem,
                  body: makeBody(mediaPayload),
                  ...mediaEnvelopes.length ? { envelopes: mediaEnvelopes } : {},
                  attachmentIds: uploaded.map((d) => d.attachmentId)
                });
                log(`outbound (media ${uploaded.length}, ${enc}) \u2192 chat=${m.chatId}`);
              } else if (cfg.stream.mode === "typewriter" && reply.length > cfg.stream.chunk) {
                const streamId = "st-" + randomUUID2().slice(0, 8);
                const chunks = chunkText(reply, cfg.stream.chunk);
                const endEnvelopes = makeEnvelopes(reply);
                const endFrame = { type: "outbound.stream.end", id: "plg-" + randomUUID2().slice(0, 8), ts: Date.now(), chatId: m.chatId, agentId: m.agentId, streamId, deltaCount: chunks.length, replyToSeq: m.seq, idempotencyKey: idem, body: makeBody(reply), ...endEnvelopes.length ? { envelopes: endEnvelopes } : {} };
                outbox.enqueue(endFrame);
                for (let i = 0; i < chunks.length; i++) {
                  if (!alive || ws.readyState !== WebSocket.OPEN) {
                    log(`stream aborted (socket closed) chat=${m.chatId} \u2014 full reply persisted to outbox`);
                    return;
                  }
                  const deltaEnvelopes = makeEnvelopes(chunks[i]);
                  safeSend({ type: "outbound.stream.delta", ts: Date.now(), chatId: m.chatId, streamId, index: i, body: makeBody(chunks[i]), ...deltaEnvelopes.length ? { envelopes: deltaEnvelopes } : {} });
                  await sleep(cfg.stream.delayMs, ac.signal);
                }
                if (!alive || ws.readyState !== WebSocket.OPEN) {
                  log(`stream aborted before end (socket closed) chat=${m.chatId} \u2014 full reply persisted to outbox`);
                  return;
                }
                clearWorking();
                safeSend(endFrame);
                log(`outbound(stream ${chunks.length} deltas, ${enc}) \u2192 chat=${m.chatId}`);
              } else {
                clearWorking();
                const textEnvelopes = makeEnvelopes(reply);
                sendTerminal({ type: "outbound.message", id: "plg-" + randomUUID2().slice(0, 8), ts: Date.now(), chatId: m.chatId, agentId: m.agentId, kind: "text", replyToSeq: m.seq, idempotencyKey: idem, body: makeBody(reply), ...textEnvelopes.length ? { envelopes: textEnvelopes } : {} });
                log(`outbound (${enc}) \u2192 chat=${m.chatId}`);
              }
            } catch (e) {
              log("agent error:", e.message);
              safeSend({ type: "error", re: m.id, code: "AGENT_ERROR", message: e.message, retryable: false, chatId: m.chatId, agentId: m.agentId, seq: m.seq, ts: Date.now() });
            } finally {
              clearWorking();
              releaseSlot();
            }
          });
          break;
        }
        default:
          log("ignore unknown type", m.type);
      }
    });
    ws.on("close", () => {
      alive = false;
      ac.abort();
      drainQueue();
      stopTick();
      if (stopped) {
        log("closed (stopped)");
        return;
      }
      log(`closed, reconnect in ${backoff}ms`);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connect, backoff);
      backoff = Math.min(backoff * 2, 1e4);
    });
    ws.on("error", (e) => log("ws error:", e.message));
  }
  connect();
  return {
    stop() {
      stopped = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      try {
        currentAbort?.abort();
      } catch {
      }
      try {
        sock?.close();
      } catch {
      }
    },
    currentSocket() {
      return sock;
    },
    inFlight() {
      return _inFlight;
    }
  };
}

// src/runtime.ts
var ARCHIVE_PROMPT = "\u8FD9\u4E2A\u4EFB\u52A1\u5373\u5C06\u88AB\u5220\u9664\u3002\u8BF7\u628A\u6211\u4EEC\u8FD9\u6B21\u5BF9\u8BDD\u7684\u8981\u70B9\u3001\u7ED3\u8BBA\u548C\u4EFB\u4F55\u503C\u5F97\u957F\u671F\u8BB0\u4F4F\u7684\u4FE1\u606F\uFF0C\u7B80\u660E\u627C\u8981\u5730\u603B\u7ED3\u5E76\u5199\u5165\u4F60\u7684\u957F\u671F\u8BB0\u5FC6\uFF08\u7528\u4F60\u5E73\u5E38\u7684\u8BB0\u5FC6\u673A\u5236\uFF09\u3002\u53EA\u9700\u5F52\u6863\uFF0C\u4E0D\u8981\u5BF9\u5916\u53D1\u9001\u4EFB\u4F55\u6D88\u606F\uFF0C\u4E5F\u4E0D\u9700\u8981\u56DE\u590D\u6211\u3002";
function gatewayTurnRunner(runtime, cfg) {
  async function runSubagentWait(text, ctx) {
    const sessionKey = ctx.sessionKey;
    const timeoutMs = cfg.agentTurnTimeoutSec * 1e3;
    const { runId } = await runtime.subagent.run({
      sessionKey,
      message: text,
      // deliver:false — the gateway must NOT auto-deliver the reply via the
      // riverdesk channel. The ws-client handles delivery after we return.
      deliver: false
    });
    const waited = await runtime.subagent.waitForRun({
      runId,
      timeoutMs
    });
    if (waited.status === "error") {
      throw new Error(`agent turn failed: ${waited.error ?? "unknown"}`);
    }
    if (waited.status === "timeout") {
      throw new Error(`agent turn timed out after ${cfg.agentTurnTimeoutSec} s`);
    }
    return runId;
  }
  return {
    async runTurn(text, ctx) {
      const sessionKey = ctx.sessionKey;
      const N = 16;
      const POLL_ATTEMPTS = 3;
      const POLL_DELAY_MS = 150;
      const { messages: pre } = await runtime.subagent.getSessionMessages({ sessionKey, limit: N });
      const preMsgs = Array.isArray(pre) ? pre : [];
      const preCount = preMsgs.length;
      const preLastJson = preCount > 0 ? JSON.stringify(preMsgs[preCount - 1]) : "";
      await runSubagentWait(text, ctx);
      let newMessages = [];
      for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt++) {
        if (attempt > 0) await new Promise((r) => setTimeout(r, POLL_DELAY_MS));
        const { messages: post } = await runtime.subagent.getSessionMessages({ sessionKey, limit: N });
        const postMsgs = Array.isArray(post) ? post : [];
        if (postMsgs.length > preCount) {
          newMessages = postMsgs.slice(preCount);
          break;
        }
        if (postMsgs.length === N && N === preCount) {
          const postLastJson = postMsgs.length > 0 ? JSON.stringify(postMsgs[postMsgs.length - 1]) : "";
          if (postLastJson && postLastJson !== preLastJson) {
            newMessages = [postMsgs[postMsgs.length - 1]];
            break;
          }
        }
      }
      if (newMessages.length === 0) {
        throw new Error(
          `agent turn produced no new transcript messages after ${POLL_ATTEMPTS} attempts (transcript propagation delay exceeded or run produced no output).`
        );
      }
      const reply = extractLastAssistantText(newMessages);
      if (!reply) {
        throw new Error("agent turn produced no assistant message in new transcript messages");
      }
      return reply;
    },
    async archive(ctx) {
      await runSubagentWait(ARCHIVE_PROMPT, ctx);
    }
  };
}
function extractLastAssistantText(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return "";
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (!msg) continue;
    const role = msg.role;
    const type = msg.type;
    const isAssistant = role === "assistant" || role === void 0 && (type === "assistant" || type === "assistant_message");
    if (!isAssistant) continue;
    const text = extractTextFromMsg(msg);
    if (text) return text;
  }
  return "";
}
function extractTextFromMsg(msg) {
  const content = msg.content ?? msg.text ?? msg.message ?? "";
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content.map((b) => b?.text ?? "").filter(Boolean).join("\n").trim();
  }
  return String(content ?? "").trim();
}

// index.ts
var rdChannelConfigSchema = buildJsonChannelConfigSchema({
  type: "object",
  additionalProperties: false,
  required: ["serverUrl"],
  properties: {
    serverUrl: { type: "string" },
    apiUrl: { type: "string" },
    pluginToken: { type: "string" },
    pubkeyId: { type: "string" },
    keyFile: { type: "string" },
    stateFile: { type: "string" },
    pairingCode: { type: "string" },
    agents: { type: "array", items: { type: "string" } },
    agentMap: { type: "object", additionalProperties: { type: "string" } },
    mediaMaxMb: { type: "number" },
    stream: {
      type: "object",
      additionalProperties: false,
      properties: {
        mode: { type: "string", enum: ["typewriter", "off"] },
        chunk: { type: "number" },
        delayMs: { type: "number" }
      }
    },
    allowFrom: { type: "array", items: { type: ["string", "number"] } },
    agentConcurrency: { type: "number" },
    agentQueueMax: { type: "number" },
    tickMs: { type: "number" },
    agentTurnTimeoutSec: { type: "number" },
    dmSecurity: { type: "string" }
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
});
function loadState(stateFile) {
  if (!existsSync4(stateFile)) return null;
  try {
    const raw = JSON.parse(readFileSync4(stateFile, "utf8"));
    if (typeof raw?.pluginToken === "string" && raw.pluginToken && typeof raw?.pubkeyId === "string" && raw.pubkeyId) {
      return { pluginToken: raw.pluginToken, pubkeyId: raw.pubkeyId };
    }
  } catch {
  }
  return null;
}
function saveState(stateFile, state) {
  const dir = dirname3(stateFile);
  if (!existsSync4(dir)) mkdirSync4(dir, { recursive: true });
  writeFileSync4(stateFile, JSON.stringify(state, null, 2), { mode: 384 });
  chmodSync3(stateFile, 384);
}
function derivePubkeyId(pubkeyB64) {
  return "pk-plugin-" + createHash2("sha256").update(pubkeyB64).digest("hex").slice(0, 8);
}
async function claimToken(params) {
  const apiBase = params.apiBase.replace(/^wss?:\/\//, (m) => m === "wss://" ? "https://" : "http://").replace(/\/plugin$/, "");
  const claimUrl = `${apiBase}/api/plugin/claim`;
  params.log(`[rd-channel] claiming token from ${claimUrl} (code=***)`);
  const resp = await fetch(claimUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      code: params.code,
      pubkey: params.pubkey,
      pubkeyId: params.pubkeyId,
      fingerprint: params.fingerprint,
      agents: params.agents
    })
  });
  if (!resp.ok) {
    const body = await resp.text().catch(() => "");
    throw new Error(`claim failed ${resp.status}: ${body}`);
  }
  const result = await resp.json();
  if (!result.pluginToken || !result.pubkeyId) {
    throw new Error(`claim response missing pluginToken/pubkeyId: ${JSON.stringify(result)}`);
  }
  return { pluginToken: result.pluginToken, pubkeyId: result.pubkeyId };
}
async function bootRuntime(api) {
  const section = api.config?.channels?.["riverdesk"];
  if (!section) {
    api.logger.info("[rd-channel] channels.riverdesk not configured \u2014 not starting");
    return null;
  }
  const cfg = resolveRdConfig(section);
  await initE2EE();
  const keys = loadOrCreateKeyPair(cfg.keyFile);
  const derivedPubkeyId = cfg.pubkeyId || derivePubkeyId(keys.pubkeyB64);
  let resolvedToken;
  let resolvedPubkeyId = derivedPubkeyId;
  const savedState = loadState(cfg.stateFile);
  if (savedState) {
    resolvedToken = savedState.pluginToken;
    resolvedPubkeyId = savedState.pubkeyId;
    api.logger.info(`[rd-channel] loaded stored token from ${cfg.stateFile} pubkeyId=${savedState.pubkeyId}`);
  } else if (cfg.pluginToken) {
    resolvedToken = cfg.pluginToken;
    api.logger.info("[rd-channel] using legacy pluginToken from config");
  } else if (cfg.pairingCode) {
    api.logger.info("[rd-channel] no stored token \u2014 claiming via pairingCode");
    let state;
    try {
      state = await claimToken({
        apiBase: cfg.serverUrl,
        code: cfg.pairingCode,
        pubkey: keys.pubkeyB64,
        pubkeyId: derivedPubkeyId,
        fingerprint: fingerprint(keys.pubkeyB64),
        agents: cfg.agents,
        log: (...a) => api.logger.info("[rd-channel] " + a.map((x) => String(x)).join(" "))
      });
    } catch (e) {
      api.logger.error("[rd-channel] pairing claim failed: " + e.message);
      throw e;
    }
    saveState(cfg.stateFile, state);
    api.logger.info(`[rd-channel] token claimed and saved \u2192 ${cfg.stateFile}`);
    resolvedToken = state.pluginToken;
    resolvedPubkeyId = state.pubkeyId;
  } else {
    throw new Error(
      "riverdesk: no pluginToken available. Set channels.riverdesk.pairingCode to pair, or configure channels.riverdesk.pluginToken directly."
    );
  }
  const effectiveCfg = { ...cfg, pluginToken: resolvedToken, pubkeyId: resolvedPubkeyId };
  const runtime = api.runtime;
  if (!runtime?.subagent?.run) {
    api.logger.warn("[rd-channel] runtime.subagent.run unavailable \u2014 cannot start in-process turns");
    return null;
  }
  const runner = gatewayTurnRunner(runtime, effectiveCfg);
  api.logger.info(
    `[rd-channel] starting server=${effectiveCfg.serverUrl} pubkeyId=${effectiveCfg.pubkeyId} agents=${effectiveCfg.agents.join(",")} fp=${fingerprint(keys.pubkeyB64)}`
  );
  return startWsClient({ cfg: effectiveCfg, keys, runner, log: (...a) => api.logger.info("[rd-channel] " + a.map((x) => String(x)).join(" ")) });
}
var _rdSingleton = null;
var _keepAliveHandle = null;
var _subagentSessionRefCount = 0;
var index_default = defineChannelPluginEntry({
  id: "riverdesk",
  name: "RiverDesk",
  description: "RiverDesk in-gateway channel plugin (E2EE dial-out WS).",
  configSchema: rdChannelConfigSchema,
  plugin: riverdeskPlugin,
  registerFull(api) {
    if (api.registrationMode !== "full") {
      api.logger.info(`[rd-channel] skipping WS boot (registrationMode=${api.registrationMode}, not 'full')`);
      return;
    }
    if (_rdSingleton && !_rdSingleton.stopped) {
      api.logger.info("[rd-channel] WS boot in progress or active \u2014 ignoring duplicate registerFull");
      return;
    }
    if (_keepAliveHandle) {
      api.logger.info("[rd-channel] WS survived restart \u2014 adopting existing handle");
      _rdSingleton = { handle: _keepAliveHandle, stopped: false };
      return;
    }
    const self = { handle: null, stopped: false };
    _rdSingleton = self;
    bootRuntime(api).then((h) => {
      if (self.stopped) {
        try {
          h?.stop();
        } catch {
        }
        return;
      }
      self.handle = h;
      _keepAliveHandle = h;
    }).catch((e) => {
      api.logger.error("[rd-channel] boot error: " + e.message);
      if (_rdSingleton === self) _rdSingleton = null;
    });
    api.registerRuntimeLifecycle({
      id: "riverdesk-channel-ws",
      description: "Stop the RiverDesk dial-out WS client on reload/shutdown.",
      cleanup: (ctx) => {
        const inFlight = _keepAliveHandle?.inFlight() ?? 0;
        api.logger.info(`[rd-channel] lifecycle cleanup reason=${ctx?.reason ?? "?"} sessionKey=${ctx?.sessionKey ?? "-"} inFlight=${inFlight}`);
        self.stopped = true;
        _rdSingleton = null;
        if (ctx?.sessionKey) {
          _subagentSessionRefCount++;
        }
        const keepAlive = ctx?.reason === "restart" || !!ctx?.sessionKey || _subagentSessionRefCount > 0 || inFlight > 0;
        if (!ctx?.sessionKey && _subagentSessionRefCount > 0) {
          _subagentSessionRefCount--;
        }
        if (!keepAlive) {
          const h = _keepAliveHandle;
          _keepAliveHandle = null;
          try {
            h?.stop();
          } catch {
          }
        }
      }
    });
  }
});
export {
  index_default as default
};
