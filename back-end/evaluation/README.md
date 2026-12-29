# Evaluating the AI claim check

The product promises that AI edits do not invent experience. A language model cannot guarantee that, so every edit passes a check in code (`src/utils/supportedCvEdits.ts`) before anyone sees it. This folder measures that check.

- `cases.json`: 30 fictional CV lines from different jobs, each with a job description. Every case has two honest rewordings and two edits that invent something, labelled with what was invented.
- `summaryCases.json`: 16 fictional CVs with honest summaries and summaries that join two true facts into a false one. The tests fail if one is judged wrongly.
- `RESULTS.md`: the latest results, including every mistake. The tests fail if this file is out of date or the scores drop.
- `LIVE_RESULTS.md`: what a real model wrote for the same cases, and what the check stopped and missed.
- `previousCheck.cjs`: the older check, kept as a baseline.

`npm run eval:guard` updates the results. It is free and does not call an AI model.

## What the results do not show

- The same author, working with Claude, wrote the check, the cases and the labels. No second person has reviewed the labels, so expect lower scores on text nobody here has seen.
- The invented edits were written by hand. For what a model really produces, see [LIVE_RESULTS.md](LIVE_RESULTS.md).
- Each case is one short English line. Long CVs and other languages are not measured.
- The check looks at wording. It cannot tell whether the original CV is true, and it misses some changes of scope, such as "nationwide".

## Measuring the real model

`npm run eval:live -- --confirm-cost --cases 5` sends real requests to the first configured AI provider, which may cost money, and writes `live-results.<model>.json`. Without `--cases` it runs all 30, about nine minutes at a pace the free plans allow. If it stops at a daily limit, continue later with `--resume`, which also grades the saved answers again with the current checks. Someone must read the edits it returns, because the check cannot grade its own mistakes. The latest reading is in [LIVE_RESULTS.md](LIVE_RESULTS.md).
