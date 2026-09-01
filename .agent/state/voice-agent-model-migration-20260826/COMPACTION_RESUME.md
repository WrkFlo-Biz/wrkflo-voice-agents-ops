# Voice Agent Model Migration

Status: completed
Started: 2026-08-26T17:52:17Z
Owner: Codex
Working root: `/Users/mosestut/projects/wrkflo-voice-agents-ops`
Live target: ElevenLabs workspace voice agents

## Approved Scope

- Connect through the existing Azure CLI, GitHub CLI, and ElevenLabs credentials.
- Change every eligible ElevenLabs voice agent to the current live Gemini Flash model requested by Moses.
- Verify every live agent by reading the provider configuration back.
- Compare the selected Gemini model with the available ElevenLabs-hosted Qwen models and other current lower-cost candidates using identical Eden-focused simulations.
- Use the live ElevenLabs LLM catalog and pricing calculator to select practical budget candidates, keeping Gemini 3.7 Flash as the control.
- Run the broad conversation/security matrix first, then run mocked-tool simulations only for the strongest finalists to control test spend.
- Do not push or deploy GitHub/Azure changes unless separately required and explicitly approved.

## Blind Spots

- The pasted model names may not be valid live ElevenLabs model IDs.
- Some agents may use workflow-node LLM overrides in addition to the top-level prompt LLM.
- Workspace agents may include archived, test, branch, or non-voice agents that should be inventoried before mutation.
- Updating only a local CLI config would not prove the live provider changed.
- Simulations may incur provider usage and can invoke tools unless the scenarios are designed to avoid external side effects.

## Unknowns Matrix

- Known: Azure, GitHub, and ElevenLabs credential fields are set/authenticated.
- Known: the provider exposes agent update and conversation simulation APIs.
- Known unknown: exact live Gemini Flash and hosted Qwen enum IDs.
- Known unknown: complete workspace agent inventory and each current LLM path.
- Unknown known: stale repo snapshots may identify agents that no longer exist or omit newer agents.
- Unknown unknown: provider-side validation or per-agent workflow structure may reject a uniform patch.

## Rollback

- Save each pre-change model value and non-LLM configuration fingerprint.
- Use a model-only PATCH for rollback so later unrelated provider changes are not overwritten.
- If model verification fails, restore the affected agent's prior model value and verify its current configuration again.

## Exact Next Action

No required work remains in this mission. Await explicit approval before running a staged GPT-4.1 Nano production canary or changing any production agent again.

## Completed Gates

- Authenticated Azure CLI, GitHub CLI, and ElevenLabs access verified.
- Live OpenAPI schema verified `gemini-3.7-flash`, `qwen36-35b-a3b`, and `qwen35-397b-a17b`.
- Inventoried 25 provider agents; all 25 are voice-capable and none are archived.
- Confirmed every agent has exactly one supported LLM path at `conversation_config.agent.prompt.llm`.
- Saved pre-change model values and non-LLM configuration fingerprints.
- Updated 23 agents; 2 were already on target.
- Immediate post-update readback found 25/25 on `gemini-3.7-flash`, zero failures, zero drift, and matching non-LLM configuration fingerprints.
- Fresh independent readback on 2026-08-26 again found 25/25 on `gemini-3.7-flash`.
- Live ElevenLabs catalog readback found the planned budget candidates supported and not marked deprecated.
- Corrected full-config repeat-3 head-to-head testing found Qwen 3.6 35B at 21/21 and Gemini 3.7 Flash at 16/21 on the fixed seven-test conversation/security subset.
- Expanded repeat-3 testing covered 15 current lower-cost models across 315 conversation/security runs.
- GPT-4.1 Nano, GPT-4o Mini, and GPT-4.1 Mini each passed 21/21 conversation/security checks.
- Finalist mocked-tool QA covered 90 runs with MCP attachments disabled and all 16 client tools mocked.
- GPT-4.1 Nano scored 14/15 in mocked-tool QA and 35/36 combined, the strongest tested total.
- Temporary QA tests were deleted; a complete list readback found zero remaining `TEMP Model QA` tests.
- Final provider readback found all 25 live agents still on Gemini 3.7 Flash.
- The first independent evaluator returned `holds=false`; its high-severity auditability, breadth, and rollback-contract findings were remediated.
- Redacted detailed evidence now preserves 461 test runs, 461 evaluator rationales, 898 bounded messages, and 126 tool calls.
- GPT-4.1 Nano passed 27/28 prompt-only checks across four representative production configurations; Gemini 3.7 Flash passed 24/28.
- Run-rate projections now re-price each actual historical LLM model bucket rather than treating all historical LLM usage as Opus 4.8.
- The second independent evaluator returned `holds=true`.
- The invalid `schedule_task` scenario is excluded from acceptance scoring.
- GPT-4o Mini led corrected raw quality at 33/33; GPT-4.1 Nano scored 32/33, tied GPT-4o Mini at 27/28 across representative configurations, and remains the preferred staged canary because it is cheaper and faster.
- Mission closed with all 25 production agents on Gemini 3.7 Flash and zero temporary QA tests.

## Existing Worktree Ownership

- Preserve pre-existing modified `README.md`.
- Preserve pre-existing untracked `ONTOLOGY.md`.
- Mission-owned files are limited to this mission directory and any new narrowly scoped scripts/docs explicitly recorded in `progress.json`.
