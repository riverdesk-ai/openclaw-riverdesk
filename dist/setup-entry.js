// setup-entry.ts
import { defineSetupPluginEntry } from "openclaw/plugin-sdk/channel-core";

// src/channel.ts
import {
  createChatChannelPlugin,
  createChannelPluginBase
} from "openclaw/plugin-sdk/channel-core";

// src/session-key.ts
var RD_CHANNEL_ID = "riverdesk";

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

// setup-entry.ts
var setup_entry_default = defineSetupPluginEntry(riverdeskPlugin);
export {
  setup_entry_default as default
};
