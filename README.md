# mynext9to5 API

Backend for [mynext9to5.com](https://www.mynext9to5.com), which tailors a CV to a specific job. A user adds a CV and a job description, reviews each suggested edit, and exports a PDF.

The main design constraint is that **the AI must not invent experience**. Suggested edits are checked in code before the user sees them, and nothing is applied without review.

The React app lives in the separate `CV-Enhancer-with-OCR-frontend` repository. Try the [sample review](https://www.mynext9to5.com/tailor?demo=1) without an account.

Read the [case study](docs/CASE_STUDY.md) for the main design decisions, or see how the [AI claim check is evaluated](back-end/evaluation/README.md).

## How it works

```mermaid
flowchart LR
  B[React app on Vercel] -->|Auth and user-owned rows, RLS| S[(Supabase Postgres)]
  B --> A[Express API]
  A -->|Verify session, reserve quota| S
  A --> O[Groq, Gemini or OpenAI]
  A --> C[Headless Chrome, PDF]
  A --> J[Adzuna and Remotive jobs]
  A <-->|Checkout and signed webhooks| T[Stripe]
```

A tailoring request goes through these steps:

1. **Access.** Verify the session, or derive a keyed hash of the guest's IP address. The browser's claims about user, plan or usage are ignored.
2. **Quota.** Reserve usage atomically in Postgres before calling the AI provider. If the check is unavailable, the request is refused.
3. **Import.** Validate the file, then extract text in a worker thread with memory and time limits.
4. **Generate.** Ask the model for structured edits. CV and job text are passed as data, not instructions.
5. **Check.** Drop malformed edits and edits that add unsupported numbers, skills or seniority.
6. **Review.** The user accepts or rejects each remaining edit in the frontend.

## Engineering notes

| Problem | Approach | Source |
| --- | --- | --- |
| Models invent metrics and skills | Compare proposed wording with the source text and reject unsupported claims | [`supportedCvEdits.ts`](back-end/src/utils/supportedCvEdits.ts), [measured results](back-end/evaluation/RESULTS.md) |
| Uploaded files are untrusted | Check signatures and ZIP expansion, then parse in an isolated worker | [`cvImport.ts`](back-end/src/utils/cvImport.ts) |
| Job links can target private networks (SSRF) | Allow public HTTPS only, pin the resolved address, and re-check every redirect | [`publicJobPage.ts`](back-end/src/utils/publicJobPage.ts) |
| AI calls cost money | Require sign-in or a guest allowance, bound input size, and limit usage | [`aiAccess.ts`](back-end/src/middleware/aiAccess.ts), [`aiRequest.ts`](back-end/src/middleware/aiRequest.ts), [`tailoringAccess.ts`](back-end/src/middleware/tailoringAccess.ts) |
| Exported HTML is untrusted | Disable page scripts and block outbound requests except the site's own assets | [`pdfController.ts`](back-end/src/controllers/pdfController.ts) |
| Imports are slow | Stream progress as NDJSON, with a plain JSON fallback | [`cvImportTailorController.ts`](back-end/src/controllers/cvImportTailorController.ts) |

## API

Use `/api` as the base path for every endpoint below. The [Express app](back-end/src/app.ts) also mounts file, trust and billing routes at the root for older clients. Health checks and browser error reports require the prefix.

| Area | Endpoints | Access |
| --- | --- | --- |
| Tailoring | `POST /cv/import`, `/cv/tailor`, `/cv/tailor/upload`; `GET /cv/tailor/allowance` | Guest or signed in, database quota |
| CV parsing | `POST /file/upload`, `/file/parse-text` | Signed in, database quota |
| CV rewriting | `POST /resume/trim-one-page`, `/resume/fix-ats`, `/bios/generate` | Signed in, monthly plan quota |
| CV polish | `POST /resume/polish` | Signed in, account rate limits and monthly plan quota |
| Bullet suggestions | `POST /resume/generate-bullet` | Signed in, account rate limits |
| Career tools | `POST /cover-letter/generate`, `/skills/gap`, `/interview/prep`, `/interview/simulate`, `/interview/feedback`, `/salary/insights`, `/salary/compare`, `/career/roadmap`, `/linkedin/analyze` | Signed in, account rate limits and monthly plan quotas |
| ATS check | `POST /ats/check` | 1 guest scan per 30 days; monthly plan quota when signed in |
| Keyword scan | `POST /ats/keyword-optimize` | 1 guest scan per IP every 30 days. Signed-in scans use account rate limits and a monthly plan quota |
| Text analysis | `POST /attention/analyze`, `/keyword/density` | Public, rate limited |
| Jobs | `POST /jobs/search`, `/jobs/remote`, `/jobs/extract` | Public, rate limited. Signed-in country searches also reserve a daily allowance |
| Export | `POST /pdf/generate` | Public, rate limited, one render at a time |
| Reviews and account | `POST /reviews/create`, `/reviews/read`, `/reviews/comment`, `/support/requests`, `GET /account/export`, `DELETE /account` | See [`trustRoutes.ts`](back-end/src/routes/trustRoutes.ts) |
| Errors | `POST /client-errors` | Public, 20 a minute. The browser reports its own failures here |
| Health | `GET /health`, `/health/ready` | Public. `/health` shows the process is up and which commit runs; `/health/ready` also checks the database |
| Billing | `GET /stripe/config`, `POST /stripe/create-checkout`, `/stripe/customer-portal`, `/stripe/webhook` | See [`stripeRoutes.ts`](back-end/src/routes/stripeRoutes.ts) |

The account limit is 10 requests a minute and 100 a day, shared across the tools that use it.

## Run locally

You need Node.js 22.13 or newer and a Supabase project.

```sh
cd back-end
npm ci
cp .env.example .env  # for a new checkout only
```

Fill in the development settings in `.env` before starting the server with `npm run dev`. The default origin is `http://localhost:7000` unless `PORT` is set. Use `GET /api/health` for liveness and `GET /api/health/ready` for database readiness.

| Variable | Needed for |
| --- | --- |
| `GROQ_API_KEY`, `GEMINI_API_KEY` or `OPENAI_API_KEY` | All AI features. Tried in that order: when one is rate limited or down, the request goes to the next one set. Gemini's free tier must not receive real CVs, so do not set a free Gemini key in production, even as a backup |
| `AI_MODEL` | Optional. Replaces the default model of the first provider set |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Sign-in checks and quotas |
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | Country job search |
| `STRIPE_*`, `FRONTEND_ORIGIN` | Billing. In Stripe’s customer portal settings, turn on **Switch plan** and add the Pro and Premium prices. It is off by default, and without it paying customers can’t change plan |
| `ENABLE_OCR` | Reading scanned PDFs through `/file/upload` |
| `TRUST_PROXY_HOPS` | Integer from 0 to 5, default 0. Match the number of trusted proxy hops. Wrong values make guests share one limit |
| `LOCAL_DISABLE_CHECK_LIMITS` | Opt-in [development override](back-end/docs/LOCAL_CHECK_LIMITS.md) for selected checks on direct loopback requests |

The service-role key bypasses row-level security. Never expose it to the browser.

A new database needs the base schema and the release migrations. Follow [`migrations/README.md`](back-end/migrations/README.md) and test on staging first. The October bundle contains only three migrations. Use the full ordered list for a new database.

## Test

```sh
npm run check:release
```

This type-checks the code and runs the release suites. It needs no credentials or hosted database: migrations and access rules run against an in-process Postgres (PGlite), and AI providers are stubbed. CI runs the same command.

`tests/aiRoutes.test.cjs` lists every route as sign-in required or deliberately public. Adding a route without classifying it fails the build.

## Find out what failed

```sh
npm run errors            # everything recorded, repeats grouped
npm run errors -- 24 -v   # the last 24 hours, with code locations
```

Failed requests, crashes, unreadable AI replies and failures in the browser are recorded in `logs/`, up to about 2 MB each for the API and the browser. The browser also reports database requests that fail, because CVs are saved straight from the browser to Supabase. Quoted text, addresses, links and keys are removed before anything is written, and the person and IP address are never recorded. See `src/utils/errorReports.ts`.

## Deploy

```sh
npm run build
npm start
```

The build compiles TypeScript and installs Chrome inside the project directory so it survives into the runtime image. `dist/` is not in the repository; `npm install` also compiles it, so a deploy that only installs still works. Apply database migrations before deploying code that depends on them.

## Known limitations

- Cover letters are checked too, but their sentences are pointed out rather than withheld, and only in English.
- The claim check is conservative word and number matching. It does not prove an edit is true, so user review is still required.
- The CV readiness score is a rule-based checklist, not the score of any real applicant tracking system. Its keyword extraction is a heuristic and supports English only.
- IP and account rate limits are held in memory. They reset on restart and are not shared between instances. Database quotas are not affected.
- PDF export handles one render at a time per process and asks clients to retry when busy.
- Error records are kept in a local file. They are lost when a host replaces its disk on deploy, and nothing sends an alert.
- OCR applies only when a PDF has no extractable text, and is not used by the guest import.

## Maintenance notes

- [Express setup](back-end/src/app.ts) accepts up to 5 MB for JSON and URL-encoded bodies. Stripe webhooks need the raw body before those parsers run. The PDF endpoint separately caps HTML at 2,000,000 UTF-8 bytes. Each process handles one export at a time and returns HTTP 503 with a five-second retry interval when busy.
- [PDF generation](back-end/src/controllers/pdfController.ts) uses [headless Chrome](back-end/src/utils/pdfBrowser.ts) with page scripts disabled and restricted asset requests. It waits for fonts and measures `.cv-page-breakable` elements inside `#cv-preview-container`. Compare multi-page output with the frontend paginator after changing either implementation. Check the [project cache configuration](back-end/.puppeteerrc.cjs) if Chrome is missing after deployment.
- [Provider selection](back-end/src/utils/aiClient.ts) tries configured providers in order, starting with Groq, then Gemini and OpenAI. Check [route definitions](back-end/src/routes/fileRoutes.ts) for access rules before testing import or parsing. Run `npm run test:ai-client` for fallback behavior and `npm run test:ats` for scoring and claim checks.
- Every AI route requires sign-in or an explicit guest limit. Run `npm run test:ai-access` when changing routes. Keep generated bullets grounded in the supplied experience. The one-page trim endpoint shortens content without measuring the final PDF, so verify the resulting page count.
- Add schema changes to the [migration list](back-end/migrations/README.md) and run `npm run test:migrations`. Keep service credentials on the server.

## Contributors

Muhammad Awais Abdullah and Nafeel Mannan.
