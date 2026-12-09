# Temp - framework gap investigation

Read-only investigation of what is actually left to build in the agent framework,
derived from code, tests, and wiring rather than doc status lines.

Start here: `00-framework-gap-report.md` (consolidated).

Per-part evidence:

| File                                      | Part                                                 |
| ----------------------------------------- | ---------------------------------------------------- |
| `01-execution-core-findings.md`           | 01 Execution core                                    |
| `02-protocol-surfaces-findings.md`        | 02 Protocol surfaces                                 |
| `03-memory-ontology-findings.md`          | 03 Memory and ontology                               |
| `04-adapters-assurance-findings.md`       | 04 Adapters and assurance                            |
| `05a-clients-tui-thin-client-findings.md` | 05 Clients - TUI thin client                         |
| `05b-clients-classic-cli-findings.md`     | 05 Clients - classic CLI and client framework        |
| `06-ontology-driven-agent-logic.md`       | 06 Ontology-driven agent logic - implementation spec |

Caveats: the working tree is shared with concurrent agents, so items touching
modified or untracked files are marked "in flight" and may have changed since
the audit. Nothing outside this folder was modified.
