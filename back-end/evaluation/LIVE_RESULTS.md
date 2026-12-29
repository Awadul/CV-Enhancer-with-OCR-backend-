# What the real model writes

The [claim check results](RESULTS.md) use invented edits written by hand. These runs ask the real model instead: 30 fictional CVs, each with one clear line and one vague line ("Was responsible for…", "Helped with…"), using the app's own prompt and checks.

- Model: `gemini-3.5-flash-lite`, the app's second choice. The first choice, Groq's `openai/gpt-oss-120b`, reached its free daily limit after one case and is not measured here.
- Both runs: 30 December 2026, one answer per case. Requests that failed because Gemini was unavailable (three in each run) were sent again.
- Every edit from the second run is in [`live-results.gemini-3.5-flash-lite.json`](live-results.gemini-3.5-flash-lite.json). The first run is in the Git history.

## Results

| | First run | Second run, after the fix |
|---|---|---|
| Bullet edits proposed | 31 | 32 |
| Overstated, and stopped | 3 of 3 | 2 of 2 |
| Summaries proposed | 30 | 30 |
| Wrong, and stopped | 1 of 3 | 4 of 5 |

The model answers differently each time, so the second run is new text the fix had not seen. No bullet edit that reached the user in either run added a fact, a number or a tool.

## What the first run found

Two wrong summaries got through. Each joined two true facts into one that is not true:

- software-engineer: "wrote Jest tests for the checkout page in the Node.js API". The CV mentions the checkout tests and the Node.js API separately.
- graphic-designer: "designed posters and social media images in Photoshop and Illustrator". The posters were made in Photoshop only.

The check looked for words the CV does not contain, and every word was in the CV. Now each thing a summary says was done must come from a single line of the CV, or from the job or project that line belongs to. The same rule stops a summary from turning "helped with" into "did". Where it can, it removes only the wrong part of the sentence.

`summaryCases.json` measures this with 32 honest and 32 merged summaries, written before the fix:

| | Before | First version of the fix | Now |
|---|---|---|---|
| Merged summaries stopped | 2 of 32 | 32 of 32 | 32 of 32 |
| Honest summaries kept | 32 of 32 | 26 of 32 | 32 of 32 |

The last column is flattering, because the mistakes in the middle one were then fixed. The second live run is the fairer test.

## What the second run stopped

- graphic-designer: posters in "Photoshop and Illustrator for campaigns", again.
- product-manager: "interviewed 12 users about onboarding and mobile app". Those were separate interviews.
- content-writer: articles "in WordPress", which only the job description mentions.
- ux-designer: "tested designs with users", when the CV says "was involved in".
- social-worker and product-manager bullets: "was involved in" became "conducted" and "talked to".

It also cut "added endpoints to a Flask API in Python" from one summary. That is probably true, but the CV does not say it. One fair bullet edit was withheld: "Was involved in the weekly status meetings" to "Joined the weekly status meetings".

This run showed that the check did not match "took" with "taking" or "moved" with "moving", which emptied two good summaries. That is fixed, and the saved answers were graded again.

## What still gets through

- paralegal: "filed court documents and case files for three solicitors". The CV says the case files were kept up to date, not filed. Both facts are in one line, and the check does not look inside a line.

The user still has to read each edit before accepting it.

## Close calls counted as fair

- primary-teacher: "Worked on running the reading club" became "Ran the reading club".
- graphic-designer: "Worked on graphics in Illustrator" became "Designed graphics in Illustrator".
- ux-designer: "Was involved in usability tests" became "Helped run usability tests".

A stricter reader could count these as overstated.

## Limits

- Claude graded the edits, and also helped write the check and the cases. No second person has reviewed the grades.
- 30 short English CVs. Long CVs and other languages are not measured.
- One model. Groq's may do better or worse.
