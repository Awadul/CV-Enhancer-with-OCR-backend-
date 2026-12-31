# Evaluating the AI claim check

The [tailoring check](../src/utils/supportedCvEdits.ts) filters proposed edits for unsupported claims. These evaluations measure which edits it keeps and rejects. Cover letters use a separate check that flags sentences for review. Run the commands below from `back-end/`.

- `cases.json`: 30 fictional CV lines from different jobs, each with a job description. Every case has two honest rewordings and two edits that invent something, labelled with what was invented.
- `summaryCases.json`: 16 fictional CVs with honest summaries and summaries that join two true facts into a false one. The tests fail if one is judged wrongly.
- `letterCases.json`: 52 sentences a real model wrote in cover letters for 11 fictional people, labelled as fine or as going beyond the CV. The tests fail if one is judged wrongly.
- `RESULTS.md`: the latest results, including every mistake. The tests fail if this file is out of date or the scores drop.
- `LIVE_RESULTS.md`: what a real model wrote for the same cases, and what the check stopped and missed.
- `previousCheck.cjs`: the older check, kept as a baseline.

`npm run eval:guard` updates the results. It is free and does not call an AI model.

## What the results do not show

- The same author, working with Claude, wrote the check, the cases and the labels. No second person has reviewed the labels, so expect lower scores on text nobody here has seen.
- The invented edits were written by hand. For what a model really produces, see [LIVE_RESULTS.md](LIVE_RESULTS.md).
- Each case is one short English line. Long CVs and other languages are not measured.
- The check looks at wording. It cannot tell whether the original CV is true, and it misses some changes of scope, such as "nationwide".

## Cover letters

Letters use a separate check, `src/utils/letterCheck.ts`, because a letter may also describe the employer and the candidate's plans. It never removes text. It lists sentences that go beyond the CV and the candidate decides.

- The cases come from 42 letters. The check was adjusted after reading them, so they stop it getting worse but do not measure how it does on new letters.
- Before the last adjustment, 12 letters it had not seen were read by hand. The six written with the current prompt had no flags and no invented figure, tool or qualification was found. The six written with the old prompt had 16 flags, about half of them false alarms. The causes that could be fixed were fixed.
- It misses inventions with no figure, name or strong claim in them, such as "I was the go-to person for subcontractors".
- It reads English only. Other languages are reported as not checked.

## Measuring the real model

`npm run eval:live -- --confirm-cost --cases 5` sends real requests to the first configured AI provider, which may cost money, and writes `live-results.<model>.json`. Without `--cases` it runs all 30, about nine minutes at a pace the free plans allow. If it stops at a daily limit, continue later with `--resume`, which also grades the saved answers again with the current checks. Someone must read the edits it returns, because the check cannot grade its own mistakes. The latest reading is in [LIVE_RESULTS.md](LIVE_RESULTS.md).
