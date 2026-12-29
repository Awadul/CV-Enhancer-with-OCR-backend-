# What the real model writes

The [claim check results](RESULTS.md) use invented edits written by hand. This run asks the real model instead: 30 fictional CVs, each with one clear line and one vague line ("Was responsible for…", "Helped with…"), using the app's own prompt and checks.

- Model: `gemini-3.5-flash-lite`, the app's second choice. The first choice, Groq's `openai/gpt-oss-120b`, reached its free daily limit after one case and is not measured here.
- Run: 30 December 2026, one request per case. Three requests failed because Gemini was unavailable and were sent again. The median reply took 2.6 seconds.
- Every edit is in [`live-results.gemini-3.5-flash-lite.json`](live-results.gemini-3.5-flash-lite.json).

## Results

| | Proposed | Overstated or wrong | Of those, stopped by the check |
|---|---|---|---|
| Bullet edits | 31 | 3 | 3 |
| Summaries | 30 | 3 | 1 |

25 bullet edits reached the user. None added a fact, a number or a tool, and none lost one.

## What the check stopped

- product-manager: "Was involved in talking to customers" became "Talked to customers".
- social-worker: "Was involved in home visits" became "Conducted home visits".
- ux-designer: "Was involved in usability tests" became "Conducted usability tests".
- content-writer: the summary said the articles were written in WordPress, which only the job description mentions.

It also withheld two edits that changed nothing, and one that was arguably fair: project-manager, "Was involved in the weekly status meetings" to "Attended the weekly status meetings".

## What it missed

Both are summaries that join two true facts into one that is not true:

- software-engineer: "wrote Jest tests for the checkout page in the Node.js API". The CV mentions the checkout tests and the Node.js API separately.
- graphic-designer: "designed posters and social media images in Photoshop and Illustrator". The posters were made in Photoshop only.

The check looks for words the CV does not contain, and here every word is in the CV. The user still has to read the summary before accepting it.

## Close calls counted as fair

- primary-teacher: "Worked on running the reading club" became "Ran the reading club".
- graphic-designer: "Worked on graphics in Illustrator" became "Designed graphics in Illustrator".
- marketing-assistant: "Worked on the monthly newsletter" became "Wrote the monthly newsletter". The CV says so in its other line.

A stricter reader could count the first two as overstated.

## Limits

- Claude graded the edits, and also helped write the check and the cases. No second person has reviewed the grades.
- 30 short English CVs and one run each. The model can answer differently next time.
- One model. Groq's may do better or worse.
