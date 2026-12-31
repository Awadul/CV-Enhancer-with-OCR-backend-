# Case study: AI edits a job seeker can trust

[mynext9to5](https://www.mynext9to5.com) helps someone adapt their CV to a specific job. You can try it with a [sample CV](https://www.mynext9to5.com/tailor?demo=1), without an account.

## The problem

Ask a language model to improve a CV and it will often add things the person never did: a percentage, a tool from the job advert, a team they did not lead. On a CV, that can cost someone a job. Asking the model not to invent anything helps, but does not guarantee it.

## The approach

**The model proposes and code decides.** Each suggested edit is compared with the person's own words. An edit is withheld if it adds a number, a named tool, a result, a leadership claim or a job-advert term that the original does not support.

**The CV is rebuilt from the original.** For the "Fix ATS" and "Trim to one page" tools, the server never returns the model's version of the CV. It starts from the original and copies across only the edits that passed. The list of changes comes from the real difference between the two, not from the model's description of its work.

**The person has the last word.** Suggestions are shown next to the original, and each one is kept or rejected.

## Does the check work?

The check is measured on 30 fictional CV and job pairs with 120 labelled edits: half honest rewording, half invented.

| | Earlier check | Current check |
|---|---|---|
| Invented claims withheld | 50 of 60 | 59 of 60 |
| Honest rewordings kept | 58 of 60 | 57 of 60 |

The main tailoring tool was still using the earlier check. These results are why it now uses the current one. The cost is one more honest edit withheld, which is the safer mistake on a CV.

These numbers are optimistic: the check, the cases and the labels have the same author, and the invented edits are hand-written rather than collected from the model. The [evaluation notes](../back-end/evaluation/README.md) explain the limits, and the [results](../back-end/evaluation/RESULTS.md) list every mistake.

The same cases were then sent to a real model, Gemini. It overstated 3 of 31 bullet edits, and the check stopped all three. It got 3 of 30 summaries wrong, and the check stopped only one: the other two joined true facts into something untrue. So each claim in a summary now has to come from a single line of the CV. In a second run with new answers, the check stopped 4 of 5 wrong summaries. The [live results](../back-end/evaluation/LIVE_RESULTS.md) list each one. Claude did the grading, so a second person still needs to confirm it.

## Other engineering decisions

- **An honest CV score.** The score is worked out by fixed rules, so the same CV always gets the same result. It is called a readiness score because no outside tool can know how an employer's system will rank someone.
- **Quotas that fail closed.** Tailoring allowances are reserved in the database before a paid AI request. If the usage check is unavailable, the request is refused.
- **Migrations tested on real PostgreSQL.** Tests run the SQL in a disposable in-process database and try to break it as an anonymous visitor, another user and the account owner.
- **Loading pages on demand.** The workspace loads signed-in screens as needed. Run `npm run build` in the frontend application directory to compare the entry script and individual page chunks. Measure a cold page load separately to include images, fonts and other requests.

## What comes next

- Have a second person grade the live results, and measure the Groq model too.
- Replace the hosting that puts the API to sleep. One first request was measured at 34 seconds.

## Stack

React, TypeScript, Vite and Tailwind on Vercel. Express and TypeScript, Groq (Gemini and OpenAI also work), Supabase (PostgreSQL and authentication) and Stripe.

## Credits

Built by Muhammad Awais Abdullah and [Nafeel](https://github.com/Nafeel-AC). The commit history in both repositories shows who wrote what. Recent work, including the evaluation, was done with Claude Code.
