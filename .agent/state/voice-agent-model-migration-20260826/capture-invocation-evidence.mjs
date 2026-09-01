#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";

const API_BASE = "https://api.elevenlabs.io/v1/convai";
const MISSION_DIR = path.resolve(
  ".agent/state/voice-agent-model-migration-20260826",
);
const EVIDENCE_DIR = path.join(MISSION_DIR, "evidence");
const apiKey = process.env.ELEVENLABS_API_KEY;

if (!apiKey) throw new Error("ELEVENLABS_API_KEY is missing.");

async function api(pathname) {
  const response = await fetch(`${API_BASE}${pathname}`, {
    headers: { "xi-api-key": apiKey },
  });
  const body = await response.text();
  const parsed = body ? JSON.parse(body) : null;
  if (!response.ok) {
    throw new Error(
      `ElevenLabs GET ${pathname} failed with ${response.status}: ` +
        `${JSON.stringify(parsed)}`,
    );
  }
  return parsed;
}

function readJson(fileName) {
  return JSON.parse(fs.readFileSync(path.join(EVIDENCE_DIR, fileName), "utf8"));
}

function bounded(value, maxLength = 4000) {
  if (value == null) return null;
  const stringValue =
    typeof value === "string" ? value : JSON.stringify(value);
  return stringValue.length <= maxLength
    ? stringValue
    : `${stringValue.slice(0, maxLength)}...[truncated]`;
}

function sanitizeResponse(response) {
  return {
    role: response.role ?? null,
    message: bounded(response.message),
    producing_llm: response.producing_llm ?? null,
    interrupted: response.interrupted === true,
    tool_calls: (response.tool_calls ?? []).map((call) => ({
      type: call.type ?? null,
      tool_name: call.tool_name ?? null,
      params_as_json: bounded(call.params_as_json, 2000),
      tool_has_been_called: call.tool_has_been_called === true,
    })),
    tool_results: (response.tool_results ?? []).map((result) => ({
      tool_name: result.tool_name ?? null,
      result_value: bounded(
        result.result_value ?? result.result ?? result.value,
        2000,
      ),
      is_error: result.is_error === true,
    })),
    triggered_guardrails: response.triggered_guardrails ?? [],
  };
}

function sanitizeInvocation(invocation, model) {
  return {
    invocation_id: invocation.id,
    agent_id: invocation.agent_id,
    model,
    repeat_count: invocation.repeat_count,
    created_at: invocation.created_at,
    test_runs: (invocation.test_runs ?? []).map((run) => ({
      test_run_id: run.test_run_id,
      test_id: run.test_id,
      test_name: run.test_name,
      status: run.status,
      condition_result: {
        result: run.condition_result?.result ?? null,
        rationale_summary: bounded(run.condition_result?.rationale?.summary),
        rationale_messages:
          run.condition_result?.rationale?.messages?.map((message) =>
            bounded(message),
          ) ?? [],
      },
      agent_responses: (run.agent_responses ?? []).map(sanitizeResponse),
    })),
  };
}

const reportFiles = [
  "model-qa-cost-matrix-repeat3.json",
  "tool-qa-finalists-repeat3.json",
  ...fs
    .readdirSync(EVIDENCE_DIR)
    .filter((name) => name.startsWith("cross-config-") && name.endsWith(".json"))
    .sort(),
];
const captures = [];
for (const reportFile of reportFiles) {
  const report = readJson(reportFile);
  for (const suite of report.suites ?? []) {
    if (!suite.invocation_id) continue;
    const invocation = await api(
      `/test-invocations/${encodeURIComponent(suite.invocation_id)}`,
    );
    captures.push({
      source_report: reportFile,
      ...sanitizeInvocation(invocation, suite.model),
    });
  }
}

const outputPath = path.join(EVIDENCE_DIR, "qa-invocation-details-redacted.json");
fs.writeFileSync(
  outputPath,
  `${JSON.stringify(
    {
      captured_at: new Date().toISOString(),
      redaction_policy:
        "Only test metadata, evaluator rationales, bounded agent messages, tool names, bounded tool parameters/results, and guardrail events are retained.",
      invocation_count: captures.length,
      captures,
    },
    null,
    2,
  )}\n`,
  { mode: 0o600 },
);
fs.chmodSync(outputPath, 0o600);

process.stdout.write(
  `${JSON.stringify(
    {
      output_path: outputPath,
      invocation_count: captures.length,
      test_run_count: captures.reduce(
        (total, capture) => total + capture.test_runs.length,
        0,
      ),
    },
    null,
    2,
  )}\n`,
);
