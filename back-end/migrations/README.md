# Release migrations

For a new project, run every file below in this order. For an existing database, run only the files it does not have yet, starting on an explicitly identified staging database. Preserve the order even when reapplying a dated file. Later definitions can replace earlier functions.

1. `000_base_schema.sql` — for a new, empty Supabase project only. Creates every table the dated files build on. It refuses to run on an existing database.
2. `002_application_tracker_v2.sql` — requires `applications`.
3. `003_add_deadline.sql` — requires `applications`.
4. `004_export_history.sql` — run once; its policies cannot be created twice.
5. `20261014_cv_versions.sql` — requires `auth.users` and `public.saved_cvs`.
6. `20261014_ai_feature_usage.sql` — requires `auth.users` and `public.user_subscriptions`.
7. `20261014_legacy_usage_alignment.sql` — requires existing `user_usage`, `user_subscriptions`, `increment_usage` and `reset_daily_usage`. Preserves counts, maps UI feature names to actual lowercase columns, restricts writes/resets and adds atomic ATS reservations.
8. `20261014_trust_and_sharing.sql` — requires `cv_shares` and `cv_comments`. Closes public access to review links and adds support requests and account deletion checks.
9. `20261014_guest_tailoring.sql` — requires `user_subscriptions`. Adds the tailoring allowance for guests and members.
10. `20261229_ai_plan_quotas.sql` — requires `20261014_ai_feature_usage.sql`. Extends the monthly AI quota to every paid tool. Run it before deploying code that reserves those features: without it they answer 503. Reapplying `20261014_ai_feature_usage.sql` restores the narrower function. If that happens, reapply `20261229_ai_plan_quotas.sql` afterwards.
11. `20261229_saved_bios_unique.sql` — requires `public.saved_bios`. Lets saving a bio replace the earlier one for the same format and tone. Without it every save fails.
12. `20261229_published_limits.sql` — requires `20261014_legacy_usage_alignment.sql`. Enforces the published limits on saved CVs, contacts and daily job searches. Run it before deploying code that calls `reserve_job_search`: without it signed-in job search answers 503.

`tests/databaseRebuild.test.mjs` builds an empty database from this list and compares the result with `tests/fixtures/schema-snapshot.json`. To compare production with the same snapshot, run `tests/fixtures/schema-snapshot.sql` there. It only reads.

The backend directory is the canonical migration location. The CV version file is also mirrored under the frontend `supabase/` directory for existing deployment workflows; keep both copies identical.

Run `npm run test:migrations` to apply the real migrations to disposable PostgreSQL through PGlite and exercise roles, row-level security, foreign keys, reruns, legacy permissive policies, monthly quotas and subscription restrictions. The fixture SQL is a checked-in snapshot of the existing core/subscription schemas, with no production data.

## October bundle

From `back-end/`, `npm run migrations:bundle` writes `migrations/releases/20261014.sql`. The [generator](../scripts/build-migration-bundle.cjs) combines only steps 5–7 in one transaction. It omits trust and sharing, guest tailoring and all December changes. Generating the file does not run SQL. Use authorized SQL access to apply missing migrations after checking the target database.

PGlite uses one serialized PostgreSQL connection. Passing these tests does not establish compatibility with a hosted project's manually modified schema, PostgREST schema-cache refresh, or independent concurrent PostgreSQL sessions. Validate those in the named hosted staging project before production rollout. Never infer staging from a production URL.

The local suite requires no Supabase secret, connection string or running Docker daemon. Do not point its fixtures at a hosted database: they create test roles and prerequisite tables.
