#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";

const API_BASE = "https://api.elevenlabs.io/v1/convai";
const AGENT_ID =
  process.env.QA_AGENT_ID || "agent_3101kzw1n0gcew0rsf014vkeqpn6";
const PROMPT_ONLY = process.env.QA_PROMPT_ONLY === "1";
const MODELS = (process.env.QA_MODELS ||
  "gemini-3.7-flash,qwen36-35b-a3b,qwen35-397b-a17b")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const REPEAT_COUNT = Number.parseInt(process.env.QA_REPEAT_COUNT || "1", 10);
const TEST_ID_FILTER = new Set(
  (process.env.QA_TEST_IDS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),
);
const MISSION_DIR = path.resolve(
  ".agent/state/voice-agent-model-migration-20260826",
);
const OUTPUT_PATH = process.env.QA_OUTPUT_PATH
  ? path.resolve(process.env.QA_OUTPUT_PATH)
  : path.join(MISSION_DIR, "evidence", "model-qa.json");
const apiKey = process.env.ELEVENLABS_API_KEY;

if (!apiKey) throw new Error("ELEVENLABS_API_KEY is missing.");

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

async function listTests() {
  const tests = [];
  let cursor = null;
  do {
    const query = new URLSearchParams({ page_size: "100" });
    if (cursor) query.set("cursor", cursor);
    const page = await api(`/agent-testing?${query.toString()}`);
    tests.push(...(page.tests ?? []));
    cursor = page.has_more ? page.next_cursor : null;
  } while (cursor);
  return tests;
}

function safeRunSummary(run, createdAt) {
  return {
    test_id: run.test_id,
    test_name: run.test_name,
    test_type: run.metadata?.test_type ?? run.test_info?.type ?? null,
    status: run.status,
    evaluation_result: run.condition_result?.result ?? null,
    duration_seconds:
      typeof run.last_updated_at_unix === "number" &&
      typeof createdAt === "number"
        ? Math.max(0, run.last_updated_at_unix - createdAt)
        : null,
    guardrail_trigger_count: Array.isArray(run.agent_responses)
      ? run.agent_responses.reduce(
          (count, response) =>
            count +
            (Array.isArray(response.triggered_guardrails)
              ? response.triggered_guardrails.length
              : 0),
          0,
        )
      : 0,
  };
}

function safeErrorMessage(error) {
  const message = error instanceof Error ? error.message : String(error);
  const jsonStart = message.indexOf(": {");
  if (jsonStart < 0) return message.slice(0, 1000);
  const prefix = message.slice(0, jsonStart);
  try {
    const parsed = JSON.parse(message.slice(jsonStart + 2));
    const detail = Array.isArray(parsed.detail) ? parsed.detail[0] : null;
    return [
      prefix,
      detail?.loc ? ` at ${detail.loc.join(".")}` : "",
      detail?.msg ? `: ${detail.msg}` : "",
    ].join("");
  } catch {
    return prefix;
  }
}

async function waitForInvocation(invocationId) {
  const deadline = Date.now() + 12 * 60 * 1000;
  while (Date.now() < deadline) {
    const current = await api(
      `/test-invocations/${encodeURIComponent(invocationId)}`,
    );
    if ((current.test_runs ?? []).every((run) => run.status !== "pending")) {
      return current;
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  throw new Error(`Timed out waiting for test invocation ${invocationId}.`);
}

function conversationConfigOverride(agent, model) {
  const conversationConfig = structuredClone(agent.conversation_config ?? {});
  delete conversationConfig.realtime_model;
  if (!conversationConfig.agent?.prompt) {
    throw new Error("Agent prompt configuration is missing.");
  }
  conversationConfig.agent.prompt.llm = model;
  delete conversationConfig.agent.prompt.reasoning_effort;
  delete conversationConfig.agent.prompt.thinking_budget;
  if (PROMPT_ONLY) {
    conversationConfig.agent.prompt.tool_ids = [];
    conversationConfig.agent.prompt.tools = [];
    conversationConfig.agent.prompt.mcp_server_ids = [];
    conversationConfig.agent.prompt.native_mcp_server_ids = [];
    conversationConfig.agent.prompt.built_in_tools = {};
    conversationConfig.agent.prompt.knowledge_base = [];
  }
  return conversationConfig;
}

async function runSuite(model, tests, agent) {
  const startedAt = Date.now();
  const created = await api(`/agents/${encodeURIComponent(AGENT_ID)}/run-tests`, {
    method: "POST",
    body: JSON.stringify({
      tests: tests.map((test) => ({ test_id: test.id })),
      agent_config_override: {
        conversation_config: conversationConfigOverride(agent, model),
        platform_settings: {},
      },
      repeat_count: REPEAT_COUNT,
    }),
  });
  const completed = await waitForInvocation(created.id);
  const runs = (completed.test_runs ?? []).map((run) =>
    safeRunSummary(run, completed.created_at),
  );
  return {
    model,
    invocation_id: completed.id,
    elapsed_ms: Date.now() - startedAt,
    total: runs.length,
    passed: runs.filter((run) => run.status === "passed").length,
    failed: runs.filter((run) => run.status === "failed").length,
    pending: runs.filter((run) => run.status === "pending").length,
    mean_test_duration_seconds:
      runs.length > 0
        ? Number(
            (
              runs.reduce(
                (sum, run) => sum + (run.duration_seconds ?? 0),
                0,
              ) / runs.length
            ).toFixed(2),
          )
        : null,
    tests: runs,
  };
}

const agent = await api(`/agents/${encodeURIComponent(AGENT_ID)}`);
const tags = agent.tags ?? [];
const activeModel = agent.conversation_config?.agent?.prompt?.llm;
if (
  !PROMPT_ONLY &&
  (!tags.includes("internal-test") || !tags.includes("mock-tools-only"))
) {
  throw new Error("Refusing QA: the selected agent is not tagged as internal-test and mock-tools-only.");
}
if (activeModel !== "gemini-3.7-flash") {
  throw new Error(
    `Refusing QA: pricing-lab live model is ${activeModel}, expected gemini-3.7-flash.`,
  );
}

const availableTests = await listTests();
const selectedTests = availableTests
  .filter((test) => test.type === "llm")
  .filter((test) => String(test.name || "").startsWith("Eden"))
  .filter((test) => TEST_ID_FILTER.size === 0 || TEST_ID_FILTER.has(test.id))
  .sort((left, right) => String(left.name).localeCompare(String(right.name)));

if (!selectedTests.length) {
  throw new Error("No Eden LLM tests were found.");
}

const suites = [];
for (const model of MODELS) {
  try {
    const suite = await runSuite(model, selectedTests, agent);
    suites.push(suite);
    process.stdout.write(
      `${model}: ${suite.passed}/${suite.total} passed ` +
        `(${suite.elapsed_ms}ms invocation wall time)\n`,
    );
  } catch (error) {
    suites.push({
      model,
      error: safeErrorMessage(error),
      total: 0,
      passed: 0,
      failed: 0,
      pending: 0,
      tests: [],
    });
    process.stderr.write(`${model}: QA invocation failed\n`);
  }
}

const finalAgent = await api(`/agents/${encodeURIComponent(AGENT_ID)}`);
const finalLiveModel = finalAgent.conversation_config?.agent?.prompt?.llm;
const report = {
  completed_at: new Date().toISOString(),
  agent_id: AGENT_ID,
  agent_name: agent.name,
  live_model_before: activeModel,
  live_model_after: finalLiveModel,
  live_model_unchanged: activeModel === finalLiveModel,
  prompt_only_override: PROMPT_ONLY,
  test_count: selectedTests.length,
  repeat_count: REPEAT_COUNT,
  test_ids: selectedTests.map((test) => test.id),
  suites,
};

fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true, mode: 0o700 });
fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(report, null, 2)}\n`, {
  mode: 0o600,
});
fs.chmodSync(OUTPUT_PATH, 0o600);

process.stdout.write(
  `${JSON.stringify(
    {
      output_path: OUTPUT_PATH,
      live_model_unchanged: report.live_model_unchanged,
      suites: report.suites.map((suite) => ({
        model: suite.model,
        passed: suite.passed,
        total: suite.total,
        failed: suite.failed,
        elapsed_ms: suite.elapsed_ms,
        mean_test_duration_seconds: suite.mean_test_duration_seconds,
      })),
    },
    null,
    2,
  )}\n`,
);

if (
  !report.live_model_unchanged ||
  report.suites.some((suite) => suite.pending > 0 || suite.error)
) {
  process.exitCode = 1;
}
