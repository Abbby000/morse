# Branch protection

Host-side settings for `main`. These are the enforcement layer the
repo gates cannot provide for themselves: an agent (or human) working
locally can skip hooks, but cannot merge past a required status check.

## Required settings

Apply to `main` (Settings → Branches → Add classic protection rule,
or the ruleset below):

- Require a pull request before merging.
- Require status checks to pass before merging, and require branches
  to be up to date before merging.
  - Required check: `check` (the single CI job in
    `.github/workflows/ci.yml`, which runs `bun run static` then
    `bun test`).
- Block force pushes.
- Block deletions.
- Require conversation resolution before merging.
- Dismiss stale pull request approvals when new commits are pushed.

## Reviews and CODEOWNERS

`.github/CODEOWNERS` assigns every path, with gate-defining files
(`architecture.json`, tsconfigs, `modules.json`, `package.json`,
workflows, baselines, snapshots) listed explicitly.

Do **not** enable "Require review from Code Owners" while there is a
single maintainer: GitHub will not let the author approve their own
PR, so `main` would deadlock. Enable it when a second maintainer
joins, together with "Require approvals" (at least 1).

## Bypass

Leave bypass to repository administrators only, and treat a bypass
merge as a recorded incident: say so in the PR and run the full
static gates immediately afterwards.

## Ruleset equivalent

Settings → Rules → Rulesets → New branch ruleset, target `main`:

- Restrict deletions: on
- Block force pushes: on
- Require a pull request before merging: on
- Require status checks to pass: on, add `check`
- Require branches to be up to date before merging: on
- Require conversation resolution before merging: on

Equivalent API sketch (confirm the check context string from a
completed CI run before applying):

```sh
gh api -X POST repos/Abbby000/morse/rulesets \
  -F name="main protection" -F target=branch -F enforcement=active \
  -f 'conditions[ref_name][include][]=refs/heads/main' \
  -f 'rules[]={"type":"deletion"}' \
  -f 'rules[]={"type":"non_fast_forward"}' \
  -f 'rules[]={"type":"required_status_checks","parameters":{"strict_required_status_checks_policy":true,"required_status_checks":[{"context":"check","integration_id":15368}]}}'
```
