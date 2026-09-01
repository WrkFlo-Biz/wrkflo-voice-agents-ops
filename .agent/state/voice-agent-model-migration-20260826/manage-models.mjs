#!/usr/bin/env node

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const API_BASE = "https://api.elevenlabs.io/v1/convai";
const TARGET_MODEL = process.env.TARGET_MODEL || "gemini-3.7-flash";
const APPLY = process.argv.includes("--apply");
const ROLLBACK = process.argv.includes("--rollback");
const MISSION_DIR = path.resolve(
  ".agent/state/voice-agent-model-migration-20260826",
);
const EVIDENCE_DIR = path.join(MISSION_DIR, "evidence");
const INVENTORY_PATH = path.join(EVIDENCE_DIR, "model-inventory.json");
const BASELINE_PATH = path.join(EVIDENCE_DIR, "model-baseline.json");
const RESULT_PATH = path.join(EVIDENCE_DIR, "migration-result.json");

const apiKey = process.env.ELEVENLABS_API_KEY;
if (!apiKey) {
  throw new Error("ELEVENLABS_API_KEY is missing.");
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function sha256(value) {
  return crypto.createHash("sha256").update(stableJson(value)).digest("hex");
}

function clone(value) {
  return structuredClone(value);
}

function getAtPath(value, keys) {
  let cursor = value;
  for (const key of keys) {
    if (cursor == null) return undefined;
    cursor = cursor[key];
  }
  return cursor;
}

function setAtPath(value, keys, nextValue) {
  let cursor = value;
  for (let index = 0; index < keys.length - 1; index += 1) {
    const key = keys[index];
    const followingKey = keys[index + 1];
    if (cursor[key] == null) {
      cursor[key] = typeof followingKey === "number" ? [] : {};
    }
    cursor = cursor[key];
  }
  cursor[keys.at(-1)] = nextValue;
}

function collectLlmPaths(value, prefix = [], output = []) {
  if (Array.isArray(value)) {
    value.forEach((entry, index) =>
      collectLlmPaths(entry, [...prefix, index], output),
    );
    return output;
  }
  if (!value || typeof value !== "object") return output;

  for (const [key, entry] of Object.entries(value)) {
    const nextPath = [...prefix, key];
    if (key === "llm" && typeof entry === "string") {
      output.push({ path: nextPath, value: entry });
    }
    collectLlmPaths(entry, nextPath, output);
  }
  return output;
}

function replaceLlmValues(value) {
  const result = clone(value);
  for (const entry of collectLlmPaths(result)) {
    setAtPath(result, entry.path, "__LLM__");
  }
  return result;
}

function configProjection(agent) {
  return {
    conversation_config: agent.conversation_config ?? null,
    workflow: agent.workflow ?? null,
  };
}

function configInvariantHash(agent) {
  return sha256(replaceLlmValues(configProjection(agent)));
}

function isVoiceAgent(agent) {
  const conversation = agent.conversation_config?.conversation ?? {};
  const tts = agent.conversation_config?.tts ?? {};
  return conversation.text_only !== true && Boolean(
    tts.voice_id ||
      tts.model_id ||
      (Array.isArray(tts.supported_voices) && tts.supported_voices.length),
  );
}

function isSupportedPatchPath(keys) {
  return (
    keys.length === 4 &&
    keys[0] === "conversation_config" &&
    keys[1] === "agent" &&
    keys[2] === "prompt" &&
    keys[3] === "llm"
  );
}

function summary(agent) {
  const llms = collectLlmPaths(agent).map((entry) => ({
    path: entry.path.join("."),
    value: entry.value,
  }));
  return {
    agent_id: agent.agent_id,
    name: agent.name,
    version_id: agent.version_id ?? null,
    branch_id: agent.branch_id ?? null,
    archived: agent.platform_settings?.archived === true,
    text_only: agent.conversation_config?.conversation?.text_only === true,
    voice_agent: isVoiceAgent(agent),
    llms,
    llm_path_count: llms.length,
    config_invariant_sha256: configInvariantHash(agent),
  };
}

async function api(pathname, options = {}) {
  const response = await fetch(`${API_BASE}${pathname}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      "xi-api-key": apiKey,
      ...(options.headers ?? {}),
    },
  });
  const body = await response.text();
  let parsed = null;
  if (body) {
    try {
      parsed = JSON.parse(body);
    } catch {
      parsed = { non_json_body: body.slice(0, 500) };
    }
  }
  if (!response.ok) {
    throw new Error(
      `ElevenLabs ${options.method || "GET"} ${pathname} failed ` +
        `with ${response.status}: ${JSON.stringify(parsed)}`,
    );
  }
  return parsed;
}

async function listAllAgents() {
  const agents = [];
  let cursor = null;
  do {
    const query = new URLSearchParams({ page_size: "100" });
    if (cursor) query.set("cursor", cursor);
    const page = await api(`/agents?${query.toString()}`);
    agents.push(...(page.agents ?? []));
    cursor = page.has_more ? page.next_cursor : null;
  } while (cursor);
  return agents;
}

async function getAllAgents() {
  const listed = await listAllAgents();
  const details = [];
  for (const listedAgent of listed) {
    details.push(
      await api(`/agents/${encodeURIComponent(listedAgent.agent_id)}`),
    );
  }
  return details;
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, {
    mode: 0o600,
  });
  fs.chmodSync(filePath, 0o600);
}

function printSummary(label, payload) {
  process.stdout.write(`${JSON.stringify({ label, ...payload }, null, 2)}\n`);
}

async function audit() {
  const agents = await getAllAgents();
  const inventory = {
    captured_at: new Date().toISOString(),
    target_model: TARGET_MODEL,
    provider_agent_count: agents.length,
    voice_agent_count: agents.filter(isVoiceAgent).length,
    archived_voice_agent_count: agents.filter(
      (agent) => isVoiceAgent(agent) && agent.platform_settings?.archived === true,
    ).length,
    agents: agents.map(summary),
  };
  writeJson(INVENTORY_PATH, inventory);
  printSummary("audit", {
    target_model: TARGET_MODEL,
    provider_agent_count: inventory.provider_agent_count,
    voice_agent_count: inventory.voice_agent_count,
    archived_voice_agent_count: inventory.archived_voice_agent_count,
    model_counts: inventory.agents
      .flatMap((agent) => agent.llms.map((entry) => entry.value))
      .reduce((counts, model) => {
        counts[model] = (counts[model] || 0) + 1;
        return counts;
      }, {}),
    unsupported_paths: inventory.agents.flatMap((agent) =>
      agent.llms
        .filter((entry) => !isSupportedPatchPath(entry.path.split(".")))
        .map((entry) => ({
          agent_id: agent.agent_id,
          name: agent.name,
          path: entry.path,
          model: entry.value,
        })),
    ),
    inventory_path: INVENTORY_PATH,
  });
  return { agents, inventory };
}

function makeTopLevelLlmPatch(model) {
  return {
    conversation_config: {
      agent: {
        prompt: {
          llm: model,
        },
      },
    },
    version_description:
      `Portfolio-wide voice agent model migration to ${model} ` +
      `(approved 2026-08-26)`,
  };
}

async function applyMigration() {
  const { agents, inventory } = await audit();
  const eligible = agents.filter(isVoiceAgent);
  const unsupported = eligible.flatMap((agent) =>
    collectLlmPaths(agent)
      .filter((entry) => !isSupportedPatchPath(entry.path))
      .map((entry) => ({
        agent_id: agent.agent_id,
        name: agent.name,
        path: entry.path.join("."),
        model: entry.value,
      })),
  );
  if (unsupported.length) {
    writeJson(path.join(EVIDENCE_DIR, "unsupported-llm-paths.json"), unsupported);
    throw new Error(
      `Refusing mutation: found ${unsupported.length} unsupported LLM path(s).`,
    );
  }

  const baseline = {
    captured_at: new Date().toISOString(),
    target_model: TARGET_MODEL,
    provider_agent_count: inventory.provider_agent_count,
    voice_agent_count: eligible.length,
    agents: eligible.map((agent) => ({
      agent_id: agent.agent_id,
      name: agent.name,
      archived: agent.platform_settings?.archived === true,
      config_invariant_sha256: configInvariantHash(agent),
      llms: collectLlmPaths(agent).map((entry) => ({
        path: entry.path.join("."),
        value: entry.value,
      })),
    })),
  };
  writeJson(BASELINE_PATH, baseline);

  const results = [];
  for (const before of eligible) {
    const beforeSummary = summary(before);
    const oldModel = before.conversation_config?.agent?.prompt?.llm;
    if (oldModel === TARGET_MODEL) {
      results.push({
        agent_id: before.agent_id,
        name: before.name,
        status: "already_target",
        before_model: oldModel,
        after_model: oldModel,
        invariant_match: true,
      });
      continue;
    }

    await api(`/agents/${encodeURIComponent(before.agent_id)}`, {
      method: "PATCH",
      body: JSON.stringify(makeTopLevelLlmPatch(TARGET_MODEL)),
    });
    const after = await api(`/agents/${encodeURIComponent(before.agent_id)}`);
    const afterSummary = summary(after);
    const afterModels = afterSummary.llms.map((entry) => entry.value);
    const invariantMatch =
      beforeSummary.config_invariant_sha256 ===
      afterSummary.config_invariant_sha256;
    const modelMatch =
      afterModels.length > 0 &&
      afterModels.every((model) => model === TARGET_MODEL);

    results.push({
      agent_id: before.agent_id,
      name: before.name,
      status: modelMatch && invariantMatch ? "updated" : "verification_failed",
      before_model: oldModel,
      after_model:
        after.conversation_config?.agent?.prompt?.llm ?? null,
      llm_path_count: afterModels.length,
      invariant_match: invariantMatch,
      before_invariant_sha256: beforeSummary.config_invariant_sha256,
      after_invariant_sha256: afterSummary.config_invariant_sha256,
    });

    if (!modelMatch || !invariantMatch) {
      await api(`/agents/${encodeURIComponent(before.agent_id)}`, {
        method: "PATCH",
        body: JSON.stringify(makeTopLevelLlmPatch(oldModel)),
      });
      throw new Error(
        `Verification failed for ${before.name}; its prior model was restored.`,
      );
    }
  }

  const finalAgents = await getAllAgents();
  const finalVoiceAgents = finalAgents.filter(isVoiceAgent);
  const drift = finalVoiceAgents.flatMap((agent) =>
    collectLlmPaths(agent)
      .filter((entry) => entry.value !== TARGET_MODEL)
      .map((entry) => ({
        agent_id: agent.agent_id,
        name: agent.name,
        path: entry.path.join("."),
        model: entry.value,
      })),
  );
  const result = {
    completed_at: new Date().toISOString(),
    target_model: TARGET_MODEL,
    voice_agent_count: finalVoiceAgents.length,
    updated_count: results.filter((entry) => entry.status === "updated").length,
    already_target_count: results.filter(
      (entry) => entry.status === "already_target",
    ).length,
    failed_count: results.filter(
      (entry) => entry.status === "verification_failed",
    ).length,
    drift,
    agents: results,
  };
  writeJson(RESULT_PATH, result);
  printSummary("apply", {
    target_model: TARGET_MODEL,
    voice_agent_count: result.voice_agent_count,
    updated_count: result.updated_count,
    already_target_count: result.already_target_count,
    failed_count: result.failed_count,
    drift_count: result.drift.length,
    baseline_path: BASELINE_PATH,
    result_path: RESULT_PATH,
  });
  if (result.failed_count || result.drift.length) process.exitCode = 1;
}

async function rollback() {
  if (!fs.existsSync(BASELINE_PATH)) {
    throw new Error(`Baseline is missing: ${BASELINE_PATH}`);
  }
  const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8"));
  const results = [];
  for (const entry of baseline.agents) {
    if (
      entry.llms.length !== 1 ||
      entry.llms[0].path !== "conversation_config.agent.prompt.llm"
    ) {
      throw new Error(
        `Unsupported rollback shape for ${entry.agent_id}: ` +
          JSON.stringify(entry.llms),
      );
    }
    const previousModel = entry.llms[0].value;
    await api(`/agents/${encodeURIComponent(entry.agent_id)}`, {
      method: "PATCH",
      body: JSON.stringify(makeTopLevelLlmPatch(previousModel)),
    });
    const restored = await api(
      `/agents/${encodeURIComponent(entry.agent_id)}`,
    );
    const restoredModel = restored.conversation_config?.agent?.prompt?.llm;
    results.push({
      agent_id: entry.agent_id,
      name: entry.name,
      expected_model: previousModel,
      restored_model: restoredModel,
      ok: restoredModel === previousModel,
    });
  }
  const outputPath = path.join(EVIDENCE_DIR, "rollback-result.json");
  writeJson(outputPath, {
    completed_at: new Date().toISOString(),
    results,
  });
  printSummary("rollback", {
    restored_count: results.filter((entry) => entry.ok).length,
    failed_count: results.filter((entry) => !entry.ok).length,
    result_path: outputPath,
  });
  if (results.some((entry) => !entry.ok)) process.exitCode = 1;
}

if (APPLY && ROLLBACK) {
  throw new Error("Choose either --apply or --rollback.");
}
if (ROLLBACK) {
  await rollback();
} else if (APPLY) {
  await applyMigration();
} else {
  await audit();
}
