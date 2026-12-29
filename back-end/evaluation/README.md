# Evaluating the AI claim check

The product promises that AI edits do not invent experience. A language model cannot guarantee that, so every edit passes a check in code (`src/utils/supportedCvEdits.ts`) before anyone sees it. This folder measures that check.

- `cases.json`: 30 fictional CV lines from different jobs, each with a job description. Every case has two honest rewordings and two edits that invent something, labelled with what was invented.
- `RESULTS.md`: the latest results, including every mistake. The tests fail if this file is out of date or the scores drop.
- `previousCheck.cjs`: the older check, kept as a baseline.

`npm run eval:guard` updates the results. It is free and does not call an AI model.

## What the results do not show

- The same author, working with Claude, wrote the check, the cases and the labels. No second person has reviewed the labels, so expect lower scores on text nobody here has seen.
- The invented edits were written by hand. They are not a sample of what the model really produces.
- Each case is one short English line. Long CVs and other languages are not measured.
- The check looks at wording. It cannot tell whether the original CV is true, and it misses some changes of scope, such as "nationwide".

## Measuring the real model

`npm run eval:live -- --confirm-cost --cases 5` sends real requests to the configured AI provider, which may cost money, and writes `live-results.json`. It has not been run yet. Someone must read the edits it returns, because the check cannot grade its own mistakes.
