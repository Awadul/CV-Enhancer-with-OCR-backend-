-- Apply after 20261014_legacy_usage_alignment.sql and BEFORE deploying the code that calls
-- reserve_job_search. Without it signed-in job search answers 503.
-- Enforces the published limits on saved CVs, contacts and daily job searches.
-- Rows that already exceed a limit are kept and can still be edited; only new ones are refused.
BEGIN;
-- The published allowance for one plan. NULL means the item is unknown.
CREATE OR REPLACE FUNCTION public.plan_item_limit(p_plan text, p_item text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE p_item
    WHEN 'job_searches_per_day' THEN CASE WHEN p_plan IN ('premium', 'enterprise') THEN 999 WHEN p_plan = 'pro' THEN 20 ELSE 1 END
    WHEN 'resume_projects' THEN CASE WHEN p_plan IN ('pro', 'premium', 'enterprise') THEN 999 ELSE 3 END
    WHEN 'network_contacts' THEN CASE WHEN p_plan IN ('premium', 'enterprise') THEN 999 WHEN p_plan = 'pro' THEN 100 ELSE 10 END
  END;
$$;
REVOKE ALL ON FUNCTION public.plan_item_limit(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plan_item_limit(text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.active_plan(p_user_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT s.plan_id FROM public.user_subscriptions s
    WHERE s.user_id = p_user_id AND s.status IN ('active', 'trialing')
      AND (s.current_period_end IS NULL OR s.current_period_end > now())), 'starter');
$$;
REVOKE ALL ON FUNCTION public.active_plan(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.active_plan(uuid) TO service_role;

-- The browser writes these tables directly, so the limit has to live in the database.
CREATE OR REPLACE FUNCTION public.enforce_plan_item_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_item text := TG_ARGV[0];
  v_label text := TG_ARGV[1];
  v_limit integer;
  v_used integer;
BEGIN
  -- Row security refuses rows for someone else. Say nothing here about that account.
  IF auth.role() IN ('anon', 'authenticated') AND auth.uid() IS DISTINCT FROM NEW.user_id THEN RETURN NEW; END IF;
  -- Serialize inserts for this user so parallel requests cannot pass together.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(NEW.user_id::text, 0));
  v_limit := public.plan_item_limit(public.active_plan(NEW.user_id), v_item);
  EXECUTE format('SELECT count(*) FROM %I.%I WHERE user_id = $1', TG_TABLE_SCHEMA, TG_TABLE_NAME) INTO v_used USING NEW.user_id;
  IF v_used >= v_limit THEN
    RAISE EXCEPTION 'Your plan includes % %. Delete one you no longer need, or see Pricing for a higher limit.',
      v_limit, v_label || CASE WHEN v_limit = 1 THEN '' ELSE 's' END USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_plan_item_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_saved_cv_limit ON public.saved_cvs;
CREATE TRIGGER enforce_saved_cv_limit BEFORE INSERT ON public.saved_cvs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_item_limit('resume_projects', 'saved CV');
DROP TRIGGER IF EXISTS enforce_network_contact_limit ON public.network_contacts;
CREATE TRIGGER enforce_network_contact_limit BEFORE INSERT ON public.network_contacts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_item_limit('network_contacts', 'contact');

-- Counts one search for a signed-in user, in the same counter the app already displays.
CREATE OR REPLACE FUNCTION public.reserve_job_search(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_limit integer;
  v_used integer;
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'User is required'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 0));
  v_limit := public.plan_item_limit(public.active_plan(p_user_id), 'job_searches_per_day');
  SELECT CASE WHEN last_reset < (now() AT TIME ZONE 'UTC')::date THEN 0 ELSE coalesce(jobsearchesperday, 0) END
    INTO v_used FROM public.user_usage WHERE user_id = p_user_id;
  v_used := coalesce(v_used, 0);
  IF v_used >= v_limit THEN RETURN jsonb_build_object('allowed', false, 'used', v_used, 'limit', v_limit); END IF;
  PERFORM public.increment_usage(p_user_id, 'jobSearchesPerDay');
  RETURN jsonb_build_object('allowed', true, 'used', v_used + 1, 'limit', v_limit);
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_job_search(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_job_search(uuid) TO service_role;

-- Gives a search back when the job provider failed.
CREATE OR REPLACE FUNCTION public.release_job_search(p_user_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.user_usage SET jobsearchesperday = greatest(0, jobsearchesperday - 1), updated_at = now()
    WHERE user_id = p_user_id AND last_reset = (now() AT TIME ZONE 'UTC')::date;
$$;
REVOKE ALL ON FUNCTION public.release_job_search(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_job_search(uuid) TO service_role;
COMMIT;
