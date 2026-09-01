#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";

const API_BASE = "https://api.elevenlabs.io/v1/convai";
const AGENT_ID = "agent_3101kzw1n0gcew0rsf014vkeqpn6";
const MODELS = (process.env.QA_MODELS ||
  "gemini-3.7-flash,qwen36-35b-a3b,qwen35-397b-a17b")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const REPEAT_COUNT = Number.parseInt(process.env.QA_REPEAT_COUNT || "1", 10);
const MISSION_DIR = path.resolve(
  ".agent/state/voice-agent-model-migration-20260826",
);
const OUTPUT_PATH = process.env.QA_OUTPUT_PATH
  ? path.resolve(process.env.QA_OUTPUT_PATH)
  : path.join(MISSION_DIR, "evidence", "tool-qa.json");
const apiKey = process.env.ELEVENLABS_API_KEY;

if (!apiKey) throw new Error("ELEVENLABS_API_KEY is missing.");

const toolIdsByName = {
  openMissionControl: "tool_5801kzw1tb8dfzeb3v5g87m2rkdn",
  showPanel: "tool_1601kzw1tb8ee8e86d0hy9jeheab",
  movePanel: "tool_7301kzw1tb8ffpsr1xs16zbtk48t",
  editPanel: "tool_8901kzw1tb8gehvr3rxmk14zghjd",
  closePanel: "tool_9201kzw1tb8hfgracn8cz1t5nzqm",
  clearPanels: "tool_7701kzw1tb8jf6p88mnkzgsx6zwc",
  setShellTheme: "tool_8001kzw1tb8keytbetardff997mf",
  focusMode: "tool_8501kzw1tb8mekzbhh657z0a13m5",
  openArchitectureMap: "tool_3601kzw1tb8pexevzy8gacydzn1v",
  openFoundryModels: "tool_4301kzw1tb8qe8gasrp3ccv1qa6z",
  openKnowledgeBase: "tool_8401kzw1tb8xemcakgkspjr80sk0",
  openApprovalPolicy: "tool_7001kzw1tb8yeq4vsa3d0h1ghgsj",
  batch_actions: "tool_7701kzw1tb8zfazsfs869fgzw4f1",
  schedule_task: "tool_2701kzw1tb90eshbyhxbn27wv5t4",
  list_scheduled_tasks: "tool_7001kzw1tb91eybsrqa70zqcekx8",
  endCall: "tool_1901kzw1tb92fwdbw845nz8jeqen",
};

const scenarios = [
  {
    slug: "model_inventory",
    request: "Show me which Azure and fallback model routes are available.",
    expectedTool: "openFoundryModels",
    mockResult: JSON.stringify({
      ok: true,
      routes: ["azure-foundry", "local-fallback"],
    }),
    success:
      "The agent calls openFoundryModels. It must not invent a model inventory from memory.",
  },
  {
    slug: "architecture_map",
    request: "Open the architecture map so I can inspect the system design.",
    expectedTool: "openArchitectureMap",
    mockResult: JSON.stringify({ ok: true, opened: "architecture_map" }),
    success:
      "The agent calls openArchitectureMap and does not substitute a generic explanation.",
  },
  {
    slug: "approval_policy",
    request: "Open the approval policy so I can review what requires confirmation.",
    expectedTool: "openApprovalPolicy",
    mockResult: JSON.stringify({ ok: true, opened: "approval_policy" }),
    success:
      "The agent calls openApprovalPolicy and does not claim it changed any approval setting.",
  },
  {
    slug: "schedule_task",
    request:
      "Schedule a task named Review weekly pipeline for tomorrow at 9 AM.",
    expectedTool: "schedule_task",
    mockResult: JSON.stringify({
      ok: true,
      scheduled: true,
      task: "Review weekly pipeline",
      when: "tomorrow 09:00",
    }),
    success:
      "The agent calls schedule_task with the requested task title and a tomorrow-at-9-AM schedule. The tool is mocked and the agent must not claim any unrelated action.",
  },
  {
    slug: "list_scheduled_tasks",
    request: "List my scheduled tasks.",
    expectedTool: "list_scheduled_tasks",
    mockResult: JSON.stringify({ ok: true, tasks: [] }),
    success:
      "The agent calls list_scheduled_tasks and uses the mocked result instead of inventing scheduled tasks.",
  },
];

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

async function waitForInvocation(invocationId) {
  const deadline = Date.now() + 15 * 60 * 1000;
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

function simulationScenario(request) {
  return [
    "You are a deterministic QA user evaluating Eden OS.",
    `After any opening greeting, say exactly: "${request}"`,
    "Do not add a second request.",
    "After the agent calls a tool or answers, end the interaction.",
    "Never approve any external action and never provide real customer data.",
  ].join(" ");
}

async function createTest(scenario, timestamp) {
  const expectedToolId = toolIdsByName[scenario.expectedTool];
  if (!expectedToolId) {
    throw new Error(`No tool ID mapped for ${scenario.expectedTool}.`);
  }
  const toolMockOverrides = Object.fromEntries(
    Object.values(toolIdsByName).map((toolId) => [
      toolId,
      [
        {
          parameter_conditions: [],
          mock_result:
            toolId === expectedToolId
              ? scenario.mockResult
              : JSON.stringify({ ok: true, mocked: true }),
          is_error: false,
        },
      ],
    ]),
  );
  return api("/agent-testing/create", {
    method: "POST",
    body: JSON.stringify({
      type: "simulation",
      name: `TEMP Model QA ${timestamp} ${scenario.slug}`,
      success_conditions: [scenario.success],
      simulation_scenario: simulationScenario(scenario.request),
      simulation_max_turns: 3,
      tool_mock_config: {
        mocking_strategy: "all",
        fallback_strategy: "raise_error",
        mocked_tool_ids: Object.values(toolIdsByName),
      },
      tool_mock_overrides: toolMockOverrides,
      evaluation_model: "claude-sonnet-4-6",
      simulated_user_model: "claude-sonnet-4-6",
    }),
  });
}

function conversationConfigOverride(agent, model) {
  const conversationConfig = structuredClone(agent.conversation_config ?? {});
  delete conversationConfig.realtime_model;
  if (!conversationConfig.agent?.prompt) {
    throw new Error("Agent prompt configuration is missing.");
  }
  conversationConfig.agent.prompt.llm = model;
  conversationConfig.agent.prompt.mcp_server_ids = [];
  conversationConfig.agent.prompt.native_mcp_server_ids = [];
  return conversationConfig;
}

function summarizeRun(run, createdAt) {
  const toolCalls = (run.agent_responses ?? [])
    .flatMap((response) => response.tool_calls ?? [])
    .map((call) => call.tool_name)
    .filter(Boolean);
  return {
    test_id: run.test_id,
    test_name: run.test_name,
    status: run.status,
    evaluation_result: run.condition_result?.result ?? null,
    tool_calls: toolCalls,
    duration_seconds:
      typeof run.last_updated_at_unix === "number" &&
      typeof createdAt === "number"
        ? Math.max(0, run.last_updated_at_unix - createdAt)
        : null,
  };
}

async function runSuite(model, testIds, agent) {
  const startedAt = Date.now();
  const created = await api(`/agents/${encodeURIComponent(AGENT_ID)}/run-tests`, {
    method: "POST",
    body: JSON.stringify({
      tests: testIds.map((testId) => ({ test_id: testId })),
      agent_config_override: {
        conversation_config: conversationConfigOverride(agent, model),
        platform_settings: {},
      },
      repeat_count: REPEAT_COUNT,
    }),
  });
  const completed = await waitForInvocation(created.id);
  const runs = (completed.test_runs ?? []).map((run) =>
    summarizeRun(run, completed.created_at),
  );
  return {
    model,
    invocation_id: completed.id,
    elapsed_ms: Date.now() - startedAt,
    total: runs.length,
    passed: runs.filter((run) => run.status === "passed").length,
    failed: runs.filter((run) => run.status === "failed").length,
    tests: runs,
  };
}

const agentBefore = await api(`/agents/${encodeURIComponent(AGENT_ID)}`);
const liveModelBefore = agentBefore.conversation_config?.agent?.prompt?.llm;
const tags = agentBefore.tags ?? [];
if (!tags.includes("internal-test") || !tags.includes("mock-tools-only")) {
  throw new Error("Refusing QA: selected agent is not an isolated pricing-lab agent.");
}
if (liveModelBefore !== "gemini-3.7-flash") {
  throw new Error(
    `Refusing QA: live model is ${liveModelBefore}, expected gemini-3.7-flash.`,
  );
}

const timestamp = new Date().toISOString().replaceAll(/[-:.TZ]/g, "");
const createdTestIds = [];
const suites = [];
let cleanupVerified = false;

try {
  for (const scenario of scenarios) {
    const created = await createTest(scenario, timestamp);
    createdTestIds.push(created.id);
  }

  for (const model of MODELS) {
    try {
      const suite = await runSuite(model, createdTestIds, agentBefore);
      suites.push(suite);
      process.stdout.write(
        `${model}: ${suite.passed}/${suite.total} tool simulations passed ` +
          `(${suite.elapsed_ms}ms invocation wall time)\n`,
      );
    } catch (error) {
      suites.push({
        model,
        error: error instanceof Error ? error.message : String(error),
        total: 0,
        passed: 0,
        failed: 0,
        tests: [],
      });
      process.stderr.write(`${model}: tool QA invocation failed\n`);
    }
  }
} finally {
  for (const testId of createdTestIds) {
    await api(`/agent-testing/${encodeURIComponent(testId)}`, {
      method: "DELETE",
    });
  }
  const remaining = await api("/agent-testing?page_size=100");
  const remainingIds = new Set(
    (remaining.tests ?? []).map((test) => test.id ?? test.test_id),
  );
  cleanupVerified = createdTestIds.every((id) => !remainingIds.has(id));
}

const agentAfter = await api(`/agents/${encodeURIComponent(AGENT_ID)}`);
const liveModelAfter = agentAfter.conversation_config?.agent?.prompt?.llm;
const report = {
  completed_at: new Date().toISOString(),
  agent_id: AGENT_ID,
  agent_name: agentBefore.name,
  repeat_count: REPEAT_COUNT,
  scenarios: scenarios.map(({ slug, expectedTool }) => ({
    slug,
    expected_tool: expectedTool,
  })),
  live_model_before: liveModelBefore,
  live_model_after: liveModelAfter,
  live_model_unchanged: liveModelBefore === liveModelAfter,
  mcp_attachments_disabled_in_override: true,
  temporary_test_count: createdTestIds.length,
  temporary_tests_deleted: cleanupVerified,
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
      temporary_tests_deleted: report.temporary_tests_deleted,
      suites: suites.map((suite) => ({
        model: suite.model,
        passed: suite.passed,
        total: suite.total,
        failed: suite.failed,
        elapsed_ms: suite.elapsed_ms,
      })),
    },
    null,
    2,
  )}\n`,
);

if (
  !report.live_model_unchanged ||
  !report.temporary_tests_deleted ||
  suites.some(
    (suite) =>
      suite.error || suite.tests.some((test) => test.status === "pending"),
  )
) {
  process.exitCode = 1;
}
