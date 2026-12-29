# Backend Project Memory: CV Customizer App
This file serves as a persistent memory record of key architectural decisions, resolved issues, and development constraints on the back-end to ensure future tasks avoid regressions.
---
## 1. Puppeteer Cache & Browser Persistence on Render.com
### The Issue
- Render.com wipes `/opt/render/.cache/` between the build container and the live runtime container.
- Consequently, running Puppeteer's default installer places Chrome in the global cache, which disappears at runtime, leading to:
  `Error: Could not find Chrome (ver. 150.x.x.x) ...`
### The Solution
- **Local Cache Config**: We created [\.puppeteerrc.cjs](file:///d:/CV%20Customizer%20App/CV-Enhancer-with-OCR-backend-/back-end/.puppeteerrc.cjs) to force Puppeteer to store its downloaded browser binaries inside the project directory:
  ```javascript
  const { join } = require('path');
  module.exports = {
    cacheDirectory: join(__dirname, '.cache', 'puppeteer'),
  };
  ```
- **Automatic Build Installation**: We updated `package.json`'s build command to:
  `"build": "tsc && npx puppeteer browsers install chrome"`
  This installs Chrome directly into the project folder (`back-end/.cache/puppeteer`) during the build step, ensuring it is committed to the runtime disk image.
- **Render Configuration**: Never add `PUPPETEER_CACHE_DIR` to Render's environment dashboard unless it points explicitly to the project's subfolder, as it will override `.puppeteerrc.cjs` and break the runtime paths.
---
## 2. Request Payload Size Limits
### The Issue
- When the frontend calls `/pdf/generate`, it sends the complete cloned HTML of the CV preview along with all compiled CSS rules (including Tailwind utility rules and font styling).
- By default, Express restricts JSON parsing payloads to `100kb`. Large styled CV HTML strings are usually **1MB to 3MB**, which triggered `PayloadTooLargeError: request entity too large`.
### The Solution
- We configured both `express.json` and `express.urlencoded` parsers in [app.ts](file:///d:/CV%20Customizer%20App/CV-Enhancer-with-OCR-backend-/back-end/src/app.ts) to support a safe maximum limit of **5MB**:
  ```typescript
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ limit: '5mb', extended: true }));
  ```
- **Constraint**: Do not increase this payload limit beyond 5MB–10MB in production to protect the server from Denial of Service (DoS) memory exhaustion vectors.
---
## 3. Server-Side Auto-Pagination Evaluation
### The Design
- Headless Chrome on the server executes the exact same auto-pagination script inside `page.evaluate()` as the client does in [CVPreview.tsx](file:///d:/CV%20Customizer%20App/CV-Enhancer-with-OCR-frontend/front-end/src/components/CVPreview.tsx).
- **Reason**: Client display DPI, operating system fonts, and browser zoom factors skew client-side `getBoundingClientRect()` measurements. Recalculating pagination server-side under a controlled 96 DPI viewport (`794px` x `1123px` A4) guarantees 100% vector accuracy in generated PDFs.
- **Constraint**: When making updates to the frontend pagination loop in `CVPreview.tsx`, the same logic MUST be applied to the Puppeteer evaluation block in [pdfController.ts](file:///d:/CV%20Customizer%20App/CV-Enhancer-with-OCR-backend-/back-end/src/controllers/pdfController.ts).

---

## 4. Supabase Database Schema & CLI Migrations

### Architecture
- **Stateless Backend**: The Node server is 100% stateless and does not handle database CRUD or authentication routing. All database writes/reads are conducted direct-to-BaaS from the client.
- **Authentication**: Secured via Supabase Auth and Row-Level Security (RLS) policies at the PostgreSQL layer.

### Directory structure & Migrations
- All database configuration files are managed in the `supabase` root directory of the workspace.
- **Single Source of Truth**: The full, complete database schema is kept in [supabase/schema.sql](file:///d:/CV%20Customizer%20App/supabase/schema.sql). Any updates to tables, triggers, or policies must be applied here first.
- **Timestamped Migrations**: History is tracked in the `supabase/migrations/` subfolder using timestamp-stamped SQL files:
  - [20260625201000_create_user_profiles.sql](file:///d:/CV%20Customizer%20App/supabase/migrations/20260625201000_create_user_profiles.sql): Initial profile table setup.
  - [20260625204500_create_saved_cvs.sql](file:///d:/CV%20Customizer%20App/supabase/migrations/20260625204500_create_saved_cvs.sql): Table setup for saving multiple CV projects.
- **Rule**: Do not create or retain redundant files (like `supabase_schema.sql` at the project root). Keep the database definitions isolated strictly to the `supabase` folder.

---

## 5. OpenAI Parsing Pipeline (Start From Scratch)

### Architecture
- To support the "Start from Scratch" AI wizard, we added a dedicated endpoint: `POST /file/parse-text`.
- **Logic**: This endpoint receives plain text context (e.g., role, experience level, raw unstructured user text) and passes it to the OpenAI API using the `gpt-4o-mini` model.
- **Constraint**: The response from OpenAI MUST conform exactly to the strict `CVData` JSON schema expected by the frontend. We enforce this using system instructions dictating a strict JSON response format (`response_format: { type: 'json_object' }`).
- **AI Schema Hallucinations**: Even with strict formatting, OpenAI occasionally hallucinates arrays (e.g., `skills`, `experience`, `education`) as flat strings or dictionaries. The backend currently passes the raw JSON directly to the frontend.
  - *Frontend Fix*: The frontend (`useCVData.ts`) strictly sanitizes all incoming arrays before they enter the application state. If future backend development involves database writing or server-side schema validation, we must enforce `Array.isArray()` checks at the backend layer as well to prevent corrupted data from reaching Supabase.
- **File**: Implemented in [fileController.ts](file:///d:/CV%20Customizer%20App/CV-Enhancer-with-OCR-backend-/back-end/src/controllers/fileController.ts) alongside the existing PDF OCR extraction logic.

---

## 6. ATS Evaluation & Optimization Pipeline

### Endpoints
- **`POST /ats/check`** scores a CV with deterministic rules plus AI commentary. The number comes only from the rules in `src/utils/atsChecker.ts`, never from the model. It is shown to users as "CV readiness".
- Structured `cvData` is scored by field. Uploaded or pasted text is split into sections by headings. When a job description has at least three usable terms, the job match (`src/utils/jobKeywords.ts`) is half of the total. CVs under 60 words are capped at 30%, and under 120 words at 60%.
- Keyword extraction is a heuristic and must stay profession-neutral. Run `npm run test:ats` after any change.
- **`POST /resume/fix-ats`** proposes changes for a signed-in user, subject to plan quota. `src/utils/supportedCvEdits.ts` rebuilds the CV from the original plus the edits it supports, and computes `changes` from the real difference. Never return the model's CV or change list directly. Rejected edits go in `withheld` and are shown to the user. It is a conservative wording check, not proof of truth.
- **`POST /resume/trim-one-page`** uses the same check in `trim` mode: edits must be shorter than the line they replace, nothing is added, every removal is listed, and jobs and education entries always stay. It does not measure the page, so the result may still run over.
- **`POST /resume/generate-bullet`** rewords bullets the user already wrote and drops unsupported claims.
- **Removed:** `/file/ats-score` and `/file/ats-optimize` (December 2026). They were unused, unauthenticated, and the optimizer prompt asked the model to add metrics. Do not reintroduce prompts that invent achievements.
- **Access rule:** every AI route needs sign-in or an explicit guest limit. `tests/aiRoutes.test.cjs` enforces this.
- **Skills Array Fix**: Refactored the backend extraction prompts (under `skillsPromise` in `openaiClient.ts`) to return an array of category objects instead of a single object, resolving an extraction-to-rendering gap.
