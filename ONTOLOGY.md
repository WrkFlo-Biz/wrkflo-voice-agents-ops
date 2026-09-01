<!-- BEGIN PROJECT ONTOLOGY -->
# Wrk.Flo Voice Agents Ops - Project Ontology

> Canonical high-level map for agents and maintainers. Use the README for
> quick start instructions and this file for system structure, knowledge
> flow, tools, skills, ownership boundaries, and improvement routing.

## 1. System Identity

Operational documentation and audit artifacts for Wrk.Flo voice agents:

Git checkout on branch `main`. Repository: `WrkFlo-Biz/wrkflo-voice-agents-ops`.

This file describes repository structure, not current production health. Reverify live services, deployments, credentials, provider connections, customer state, and public claims before relying on them.

## 2. Agent Entry Protocol

| Step | Read | Why |
|---:|---|---|
| 1 | [`CLAUDE.md`](CLAUDE.md) | Repository instructions, boundaries, or design context. |
| 2 | [`README.md`](README.md) | Quick start, commands, and agent guide. |
| 3 | `ONTOLOGY.md` | Full system map and improvement routing. |

After orientation, run `git status --short --branch` when applicable and identify active ownership before editing.

## 3. Component Map

| Path | Authority | Responsibility |
|---|---|---|
| [`.github/`](.github/) | Support | Repository automation, workflows, templates, and policy. |
| [`docs/`](docs/) | Knowledge / policy | Architecture, decisions, operating procedures, and historical context. |
| [`scripts/`](scripts/) | Support | Build, verification, migration, provisioning, and operator scripts. |
| [`services/`](services/) | Implementation | Deployable services, workers, and gateways. |

Generated output, dependency folders, caches, downloaded assets, and runtime state are not source-of-truth unless repository instructions explicitly designate them.

## 4. Knowledge And Context Table Of Contents

| Location | Content | Freshness / handling |
|---|---|---|
| [`docs/`](docs/) | Architecture, decisions, operating procedures, and historical context. | Read as repository context; verify any claim tied to live systems or external audiences. |
| [`README.md`](README.md) | Root-level project context and operating guidance. | Reverify dated or live-state statements. |
| [`CLAUDE.md`](CLAUDE.md) | Root-level project context and operating guidance. | Reverify dated or live-state statements. |

Private, customer, investor, legal, medical, credential-bearing, or account-specific material must remain in its approved boundary and must not be copied into public documentation.

## 5. Knowledge Flow

- Knowledge and documentation guide agents and operators. They are not automatically available to a running model unless an explicit loader, retrieval index, prompt builder, or tool path wires them in.

When improving knowledge access, document the complete path: source -> ingest or loader -> policy/redaction -> retrieval or prompt assembly -> runtime consumer -> verification evidence.

## 6. Tools And Skills Registry

| Location | Kind | Use |
|---|---|---|
| [`scripts/`](scripts/) | Directory | Build, verification, migration, provisioning, and operator scripts. |

Tool presence is not authorization. Separate read-only inspection from external writes, paid calls, deployments, sends, provider mutations, and destructive operations.

## 7. Change Routing And Verification

| Change type | Start here | Minimum proof |
|---|---|---|
| Application or API behavior | [`services/`](services/) | Focused tests, applicable build, then real user or API path. |
| Knowledge or policy | [`docs/`](docs/) | Source/provenance review, link checks, and retrieval or loader proof when applicable. |
| Tools, automation, or providers | [`scripts/`](scripts/) | Dry-run or read-only status first; external mutation remains approval-gated. |
| Infrastructure or operations | [`.github/`](.github/) | Static validation, local simulation, and explicit live-target verification. |

Use the coding-session loop for non-trivial changes:

1. Orient on current files, branch, ownership, runtime target, and dirty state.
2. Define observable validation assertions before editing.
3. Implement one bounded and reversible slice.
4. Run focused checks, the applicable build, and the real behavior path.
5. Use an independent evaluator for substantial or security-relevant work.
6. Record changed paths, commands, results, residual risk, and the next action.
7. Update this ontology when a load-bearing component, knowledge source, tool, skill, ownership boundary, or runtime knowledge flow changes.

Maintenance rule: keep this map structural and durable. Put transient progress in mission state or handoff files, not here.
<!-- END PROJECT ONTOLOGY -->
