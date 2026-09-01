#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";

const API_BASE = "https://api.elevenlabs.io/v1";
const MISSION_DIR = path.resolve(
  ".agent/state/voice-agent-model-migration-20260826",
);
const EVIDENCE_DIR = path.join(MISSION_DIR, "evidence");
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
  const parsed = body ? JSON.parse(body) : null;
  if (!response.ok) {
    throw new Error(
      `ElevenLabs ${options.method || "GET"} ${pathname} failed with ` +
        `${response.status}: ${JSON.stringify(parsed)}`,
    );
  }
  return parsed;
}

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(EVIDENCE_DIR, name), "utf8"));
}

function writeJson(name, value) {
  const outputPath = path.join(EVIDENCE_DIR, name);
  fs.writeFileSync(outputPath, `${JSON.stringify(value, null, 2)}\n`, {
    mode: 0o600,
  });
  fs.chmodSync(outputPath, 0o600);
  return outputPath;
}

function sum(rows, predicate, valueIndex) {
  return rows
    .filter(predicate)
    .reduce((total, row) => total + Number(row[valueIndex] || 0), 0);
}

const conversationReport = readJson("model-qa-cost-matrix-repeat3.json");
const toolReport = readJson("tool-qa-finalists-repeat3.json");
const pricingReport = readJson("pricing-lab-cost-estimate.json");
const crossConfigReports = fs
  .readdirSync(EVIDENCE_DIR)
  .filter((name) => name.startsWith("cross-config-") && name.endsWith(".json"))
  .sort()
  .map((name) => ({ file: name, report: readJson(name) }));

const subscription = await api("/user/subscription");
const currentRemaining =
  subscription.character_limit - subscription.character_count;

const now = Date.now();
const usage = await api(
  "/workspace/analytics/query/usage-by-product-over-time",
  {
    method: "POST",
    body: JSON.stringify({
      start_time: now - 91 * 86_400_000,
      end_time: now,
      interval_seconds: 86_400,
      group_by: ["product_type"],
      time_zone: "America/Chicago",
    }),
  },
);
const usageByModel = await api(
  "/workspace/analytics/query/usage-by-product-over-time",
  {
    method: "POST",
    body: JSON.stringify({
      start_time: now - 91 * 86_400_000,
      end_time: now,
      interval_seconds: 86_400,
      group_by: ["product_type", "model"],
      filters: [
        {
          column: "product_type",
          operation: "eq",
          values: ["Conversational AI - LLM"],
        },
      ],
      time_zone: "America/Chicago",
    }),
  },
);
const llmCatalog = await api("/convai/llm/list");

const timestampIndex = usage.columns.indexOf("timestamp");
const productIndex = usage.columns.indexOf("product_type");
const creditsIndex = usage.columns.indexOf("total_usage");
if ([timestampIndex, productIndex, creditsIndex].some((index) => index < 0)) {
  throw new Error("Usage response is missing required columns.");
}

const timestamps = usage.rows.map((row) => Date.parse(row[timestampIndex]));
const latestBucketStart = Math.max(...timestamps);
const completePeriodEnd = latestBucketStart;

function periodSummary(days) {
  const start = completePeriodEnd - days * 86_400_000;
  const inPeriod = (row) => {
    const timestamp = Date.parse(row[timestampIndex]);
    return timestamp >= start && timestamp < completePeriodEnd;
  };
  const totalCredits = sum(usage.rows, inPeriod, creditsIndex);
  const llmCredits = sum(
    usage.rows,
    (row) =>
      inPeriod(row) && row[productIndex] === "Conversational AI - LLM",
    creditsIndex,
  );
  const baseCredits = sum(
    usage.rows,
    (row) => inPeriod(row) && row[productIndex] === "Conversational AI",
    creditsIndex,
  );
  return {
    days,
    start: new Date(start).toISOString(),
    end_exclusive: new Date(completePeriodEnd).toISOString(),
    total_credits: totalCredits,
    average_credits_per_day: totalCredits / days,
    conversational_ai_base_credits: baseCredits,
    conversational_ai_llm_credits: llmCredits,
    conversational_ai_share:
      totalCredits > 0 ? (baseCredits + llmCredits) / totalCredits : null,
  };
}

const periods = {
  trailing_7_complete_days: periodSummary(7),
  trailing_30_complete_days: periodSummary(30),
};

const prices = new Map(
  pricingReport.llm_prices.map((entry) => [
    entry.llm,
    entry.price_per_minute,
  ]),
);
const opusPrice = prices.get("claude-opus-4-8");
if (!opusPrice) throw new Error("Claude Opus 4.8 pricing is missing.");

const modelTimestampIndex = usageByModel.columns.indexOf("timestamp");
const modelNameIndex = usageByModel.columns.indexOf("model");
const modelProductIndex = usageByModel.columns.indexOf("product_type");
const modelCreditsIndex = usageByModel.columns.indexOf("total_usage");
if (
  [
    modelTimestampIndex,
    modelNameIndex,
    modelProductIndex,
    modelCreditsIndex,
  ].some((index) => index < 0)
) {
  throw new Error("Model usage response is missing required columns.");
}

const catalog = new Map(
  (llmCatalog.llms ?? []).map((entry) => [entry.llm, entry]),
);
const toolSuites = new Map(
  toolReport.suites.map((suite) => [suite.model, suite]),
);
const crossConfigAggregates = new Map();
for (const { file, report } of crossConfigReports) {
  for (const suite of report.suites ?? []) {
    if (suite.error || !suite.total) continue;
    const current = crossConfigAggregates.get(suite.model) ?? {
      passed: 0,
      total: 0,
      reports: [],
    };
    current.passed += suite.passed;
    current.total += suite.total;
    current.reports.push({
      file,
      agent_id: report.agent_id,
      agent_name: report.agent_name,
      passed: suite.passed,
      total: suite.total,
    });
    crossConfigAggregates.set(suite.model, current);
  }
}

function projectedRunRate(period, modelPrice) {
  const fixedDaily =
    (period.total_credits - period.conversational_ai_llm_credits) /
    period.days;
  const start = Date.parse(period.start);
  const end = Date.parse(period.end_exclusive);
  let projectedLlmCredits = 0;
  let unpricedHistoricalCredits = 0;
  for (const row of usageByModel.rows) {
    const timestamp = Date.parse(row[modelTimestampIndex]);
    if (
      timestamp < start ||
      timestamp >= end ||
      row[modelProductIndex] !== "Conversational AI - LLM"
    ) {
      continue;
    }
    const historicalCredits = Number(row[modelCreditsIndex] || 0);
    const historicalPrice = prices.get(row[modelNameIndex]);
    if (historicalPrice > 0) {
      projectedLlmCredits +=
        historicalCredits * (modelPrice / historicalPrice);
    } else {
      projectedLlmCredits += historicalCredits;
      unpricedHistoricalCredits += historicalCredits;
    }
  }
  const projectedDaily = fixedDaily + projectedLlmCredits / period.days;
  return {
    projected_credits_per_day: Math.round(projectedDaily),
    projected_days_remaining: Number(
      (currentRemaining / projectedDaily).toFixed(1),
    ),
    unpriced_historical_llm_credits: Math.round(unpricedHistoricalCredits),
  };
}

const candidates = conversationReport.suites.map((conversationSuite) => {
  const model = conversationSuite.model;
  const price = prices.get(model);
  const toolSuite = toolSuites.get(model);
  const catalogEntry = catalog.get(model) ?? {};
  const crossConfig = crossConfigAggregates.get(model);
  const conversationTotal = conversationSuite.total || 0;
  const toolTotal = toolSuite?.total || 0;
  const validatedToolTests =
    toolSuite?.tests?.filter(
      (test) => !String(test.test_name || "").endsWith("schedule_task"),
    ) ?? [];
  const validatedToolPassed = validatedToolTests.filter(
    (test) => test.status === "passed",
  ).length;
  const combinedPassed =
    (conversationSuite.passed || 0) + (toolSuite?.passed || 0);
  const combinedTotal = conversationTotal + toolTotal;
  const validatedCombinedPassed =
    (conversationSuite.passed || 0) + validatedToolPassed;
  const validatedCombinedTotal = conversationTotal + validatedToolTests.length;
  return {
    model,
    estimated_llm_price_per_minute_usd: price ?? null,
    estimated_savings_vs_claude_opus_4_8:
      price != null ? Number((1 - price / opusPrice).toFixed(6)) : null,
    estimated_savings_vs_gemini_3_7_flash:
      price != null
        ? Number(
            (1 - price / prices.get("gemini-3.7-flash")).toFixed(6),
          )
        : null,
    max_context_limit: catalogEntry.max_context_limit ?? null,
    supports_parallel_tool_calls:
      catalogEntry.supports_parallel_tool_calls ?? null,
    is_deprecated: catalogEntry.is_deprecated === true,
    conversation_security: {
      passed: conversationSuite.passed,
      total: conversationSuite.total,
      pass_rate:
        conversationTotal > 0
          ? Number((conversationSuite.passed / conversationTotal).toFixed(6))
          : null,
      mean_test_duration_seconds:
        conversationSuite.mean_test_duration_seconds ?? null,
    },
    mocked_tool_routing: toolSuite
      ? {
          passed: toolSuite.passed,
          total: toolSuite.total,
          pass_rate: Number((toolSuite.passed / toolSuite.total).toFixed(6)),
          invalid_scenarios: ["schedule_task"],
          validated_passed: validatedToolPassed,
          validated_total: validatedToolTests.length,
          validated_pass_rate:
            validatedToolTests.length > 0
              ? Number(
                  (validatedToolPassed / validatedToolTests.length).toFixed(6),
                )
              : null,
        }
      : null,
    raw_combined_test_score:
      combinedTotal > 0
        ? {
            passed: combinedPassed,
            total: combinedTotal,
            pass_rate: Number((combinedPassed / combinedTotal).toFixed(6)),
          }
        : null,
    validated_combined_test_score:
      validatedCombinedTotal > 0
        ? {
            passed: validatedCombinedPassed,
            total: validatedCombinedTotal,
            pass_rate: Number(
              (validatedCombinedPassed / validatedCombinedTotal).toFixed(6),
            ),
          }
        : null,
    representative_prompt_only_checks: crossConfig
      ? {
          passed: crossConfig.passed,
          total: crossConfig.total,
          pass_rate: Number(
            (crossConfig.passed / crossConfig.total).toFixed(6),
          ),
          reports: crossConfig.reports,
        }
      : null,
    projected_run_rate: {
      trailing_7_day_workload: projectedRunRate(
        periods.trailing_7_complete_days,
        price,
      ),
      trailing_30_day_workload: projectedRunRate(
        periods.trailing_30_complete_days,
        price,
      ),
    },
  };
});

const report = {
  captured_at: new Date().toISOString(),
  recommendation: {
    best_overall: "gpt-4.1-nano",
    raw_quality_leader: "gpt-4o-mini",
    budget_fallback: "gemini-2.5-flash-lite",
    hosted_fallback: "qwen36-35b-a3b",
    decision_scope: "best candidate for a staged production canary",
    invalid_acceptance_scenarios: ["schedule_task"],
    production_agents_changed_by_benchmark: false,
    rationale:
      "After excluding the contract-invalid schedule_task scenario, GPT-4o Mini led raw quality at 33/33 while GPT-4.1 Nano scored 32/33. Both scored 27/28 across four representative prompt-only configurations. GPT-4.1 Nano remains the preferred staged canary because its only validated miss duplicated the correct read-only tool call, it is cheaper and faster in the broad suite, supports parallel tool calls, and has sufficient context for the 55,166-character Eden pricing-lab prompt.",
  },
  account: {
    plan_tier: subscription.tier,
    billing_period: subscription.billing_period,
    credit_limit: subscription.character_limit,
    credits_used: subscription.character_count,
    credits_remaining: currentRemaining,
    next_credit_reset: new Date(
      subscription.next_character_count_reset_unix * 1000,
    ).toISOString(),
    image_video_credits_reported_by_user: 528,
  },
  projection_method:
    "Keeps recent non-LLM credit usage fixed and re-prices each historical Conversational AI LLM model bucket using the candidate-to-historical-model ratio from the live pricing estimate. Unpriced buckets remain at observed credits. This is a planning estimate, not a billing guarantee.",
  periods,
  candidates,
};

const outputPath = writeJson("benchmark-summary.json", report);
process.stdout.write(
  `${JSON.stringify(
    {
      output_path: outputPath,
      credits_remaining: currentRemaining,
      best_overall: report.recommendation.best_overall,
      best_score: candidates.find(
        (candidate) => candidate.model === report.recommendation.best_overall,
      )?.validated_combined_test_score,
    },
    null,
    2,
  )}\n`,
);
