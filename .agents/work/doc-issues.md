# Document issues

Found while grounding the stack (2026-12-02), in the read-only design docs under `.agents/documentation/`. **Resolution status updated 2026-12-02 after owner approval:** the two agent folders were unified into `.agents/` and the oddly named skill folder was renamed, so D-01, D-02 and D-05 are now resolved in code/docs. The other entries are recorded history and still apply to the illustrative examples.

| ID | Location | Issue | Status / handling |
|---|---|---|---|
| D-01 | STACK-GROUNDING.md:5,36,165,204; ARCHITECTURE.md:872 (all formerly `.agent/...`) | Docs used `.agent/...` while the repo used `.agents/`, and the checker hardcoded `join(root, ".agent", "stack.manifest.json")`. | **RESOLVED.** All stack artifacts moved to `.agents/`; the checker and every doc path reference now use `.agents/`. The separate `.agent/` folder no longer exists. |
| D-02 | ARCHITECTURE.md:5 | Companion skill cited as `.agent/skills/agent-harness-engineering/SKILL.md`; the real file was `.agents/skills/agent intuition/intuition.md`. | **RESOLVED.** Folder renamed to `.agents/skills/agent-harness-engineering/` and file renamed to `SKILL.md`; README table updated. Frontmatter `name` already matched. |
| D-03 | STACK-GROUNDING.md:236 | Says the checker was tested with Bun 1.4.5 / TypeScript 5.9 / Ink 5; this repo has 1.4.4 / 7.0.2 / 8.0.0. | Historical fixture note. Manifest uses the installed versions. |
| D-04 | STACK-GROUNDING.md:61-66 vs :69 | Root-level `node_modules/ink` paths assume hoisting; installs here are isolated (`apps/cli/node_modules`). Line 69 warns about this. | Handled: versions resolved from the declaring workspace, as the checker does. |
| D-05 | STACK-GROUNDING.md:202,240-242,288 | Template `requiredScripts` includes `typecheck` and `lint`, absent here; §9/§12 ask to wire `stack:verify` into scripts/hooks/CI. | **Resolved.** Manifest lists only existing scripts; `stack:verify` is now in `package.json`, pre-commit and CI (decision recorded in `decisions.tsv`). |
| D-06 | agent-hardening-plan.md:542 | Stray dangling sentence "Your last message ended at 'and also'..." — accidental prompt residue. | Recorded; not yet cleaned up. |
| D-07 | STACK-GROUNDING.md:213 (F-003 example) | Citing "verify-stack peers check" as evidence for an Ink/React fact is circular (the check is driven by the manifest). | Peer compatibility verified directly from the installed package's `peerDependencies`. |

Design-doc files were not rewritten during discovery; after approval, only path references and the skill name were corrected as part of folder unification.
