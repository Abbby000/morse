# Upgrade scorecard

The target is 30 evidenced patches in each of five areas.
Edit `docs/generated/upgrade-scorecard.tsv`. Then rerun `scripts/upgrade-score.ts` with `--write`.

A row marked `done` must point at a file that exists. A `::symbol` suffix must appear in that file. The score is `2.1 + 2.4 * done / 150`. At 150 evidenced patches the score reaches 4.5. The number counts evidence. It is not a subjective review.

## Categories

- [interface](scorecard/interface.md). 30 new, 30 baseline
- [architecture](scorecard/architecture.md). 30 new, 30 baseline
- [interaction](scorecard/interaction.md). 30 new, 30 baseline
- [flows](scorecard/flows.md). 30 new, 30 baseline
- [rendering](scorecard/rendering.md). 30 new, 30 baseline
