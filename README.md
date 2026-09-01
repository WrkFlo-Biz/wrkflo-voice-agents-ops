# Wrk.Flo Voice Agents Ops

<!-- BEGIN AGENT GUIDE -->
## Agent Guide

### Purpose

Operational documentation and audit artifacts for Wrk.Flo voice agents:

This folder is a Git checkout on branch `main`. Origin: `WrkFlo-Biz/wrkflo-voice-agents-ops`.

### Start Here

Before changing code, configuration, runtime state, or public copy:

1. Read `~/AGENTS.md` and `~/projects/AGENTS.md` when working on Moses's local workstation.
2. Read the repository-specific files below in order.
3. Run `git status --short --branch` when this is a Git checkout.
4. Reverify any live route, service, credential status, deployment, customer, or public claim before relying on it.

- [`CLAUDE.md`](CLAUDE.md): Repository orientation and operating notes used across agent tools.
- [`ONTOLOGY.md`](ONTOLOGY.md): Canonical system map, knowledge flow, tools, skills, and improvement routing.

### Project Map

- [`services/`](services/): Deployable services and gateways.
- [`scripts/`](scripts/): Build, test, verification, migration, and operator scripts.
- [`docs/`](docs/): Architecture, operations, decisions, and project documentation.
- [`.github/`](.github/): GitHub workflows, automation, issue templates, and repository policy.

Generated build output, dependency folders, caches, downloaded assets, and runtime data are not source-of-truth unless a repository instruction explicitly says otherwise.

### Common Commands

No universal build or test command is declared at the project root.
Inspect the instruction files and relevant scripts before running or inventing a workflow.

### Working Rules

- Preserve unrelated changes in dirty worktrees; never reset or overwrite another lane's work.
- Follow repository-local ownership and coordination files before editing shared paths.
- Keep secrets, tokens, cookies, private keys, signed URLs, customer data, and provider payloads out of source, logs, screenshots, and transcripts.
- Report credential-bearing fields only as `set`, `empty`, or `missing`.
- Local implementation and verification are allowed within the assigned task. External writes, deploys, provider mutations, paid generation, sends, releases, and public claims require the exact approved scope.
- Treat dated status documents as historical until the relevant state is checked again.

### Verification

Use the narrowest useful checks first, then prove the behavior on the surface where it matters.

1. Run `git diff --check`.
2. Run the focused lint, type, unit, contract, or static checks for the changed files.
3. Run the applicable build.
4. For UI, auth, provider, runtime, deployment, or agent-workflow changes, verify the real user path or live read-only surface.
5. For substantial or security-relevant work, obtain a separate evaluator review.

### Handoff

Record the changed paths, exact commands and results, current branch/runtime target, residual risk, and the next action. Do not claim deployment, provider connectivity, or completion without fresh evidence.
<!-- END AGENT GUIDE -->

Operational documentation and audit artifacts for Wrk.Flo voice agents:
- Eden (widget): `agent_0601kja359hpeae8qfz7q40j7fhg`
- Eden v2 (widget): `agent_7301km4n7mm9egssp5aayg19ywk8`
- Ellie (phone): `agent_9601kjenmpbwewntb483he79nfvr`
- Eden gateway service: `services/eden-gateway`

## Scope
- ElevenLabs agent configuration
- Tool/integration reliability (Cal.com, Exa, live-notes webhooks)
- Telephony/Twilio behavior
- Azure webhook backend reliability
- Overhaul and validation evidence

## Current status
- Active hardening and drift-monitoring in progress.
- Canonical enterprise repo: `WrkFlo-Biz/wrkflo-voice-agents-ops`.
- Live Eden gateway revision: `wrkflo-google-webhooks--0000081`.
- GitHub OIDC deploy setup is configured; main-branch workflow deployments and live Eden tool smokes succeeded on 2026-05-09.
- Latest comprehensive report: `docs/audit/comprehensive-overhaul-validation-pack.md`
- Latest Azure/GitHub separation audit: `docs/infrastructure/azure-github-separation-audit-2026-05-09.md`
- Cross-project runtime inventory: `docs/infrastructure/cross-project-runtime-inventory-2026-05-09.md`
- Runtime placement plan: `docs/infrastructure/project-runtime-placement-plan-2026-05-09.md`
- Latest live-state evidence: `docs/testing/evidence/live-state-2026-05-09.md`
- Latest HTTPS-only hardening evidence: `docs/testing/evidence/https-only-hardening-2026-05-09.md`
- Current terminal coordination log: `docs/infrastructure/codex-terminal-coordination-2026-05-09.md`
- Eden gateway deploy runbook: `docs/runbooks/eden-gateway-github-deploy.md`

## Structure
- `docs/architecture/` system and data flow
- `docs/agents/` per-agent audits and prompt snapshots
- `docs/integrations/` service integration notes
- `docs/infrastructure/` Azure and runtime findings
- `docs/audit/` findings, residual risk, full validation report
- `docs/overhaul/` prioritized implementation plan
- `docs/testing/` scenario matrix and results
- `docs/runbooks/` incident and rollback operations
- `docs/security/` secrets/access templates
- `services/eden-gateway/` Azure Container App webhook/gateway source
- `scripts/azure/` and `scripts/local/` dry-run cleanup helpers
