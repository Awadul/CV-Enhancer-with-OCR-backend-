-- Apply after 20261014_ai_feature_usage.sql and BEFORE deploying the code that reserves these
-- features. Without it the new checks fail closed and the tools answer 503.
-- Extends the monthly AI quota to every paid tool. Existing counts are kept.
BEGIN;
ALTER TABLE public.ai_feature_usage DROP CONSTRAINT IF EXISTS ai_feature_usage_feature_check;
ALTER TABLE public.ai_feature_usage ADD CONSTRAINT ai_feature_usage_feature_check CHECK (feature IN (
    'bios', 'ats_fix', 'resume_trim', 'cover_letter', 'interview_prep',
    'interview_simulation', 'interview_feedback', 'skill_gap', 'keyword_scan', 'linkedin',
    'career_roadmap', 'salary', 'resume_polish'));

-- The published allowance for one plan. NULL means the feature is unknown; 0 means not included.
CREATE OR REPLACE FUNCTION public.ai_feature_limit(p_plan text, p_feature text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN p_feature IN ('bios', 'cover_letter', 'interview_simulation', 'skill_gap') THEN
      CASE WHEN p_plan IN ('premium', 'enterprise') THEN 999 WHEN p_plan = 'pro' THEN 999 ELSE 0 END
    WHEN p_feature IN ('ats_fix', 'linkedin', 'career_roadmap', 'salary', 'resume_polish') THEN
      CASE WHEN p_plan IN ('premium', 'enterprise') THEN 999 WHEN p_plan = 'pro' THEN 0 ELSE 0 END
    WHEN p_feature IN ('resume_trim', 'interview_prep', 'keyword_scan') THEN
      CASE WHEN p_plan IN ('premium', 'enterprise') THEN 999 WHEN p_plan = 'pro' THEN 999 ELSE 3 END
    WHEN p_feature IN ('interview_feedback') THEN
      CASE WHEN p_plan IN ('premium', 'enterprise') THEN 9990 WHEN p_plan = 'pro' THEN 9990 ELSE 0 END
  END;
$$;
REVOKE ALL ON FUNCTION public.ai_feature_limit(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_feature_limit(text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_ai_feature_usage(p_user_id uuid, p_feature text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_plan text := 'starter';
  v_limit integer;
  v_used integer;
  v_period date := date_trunc('month', now() AT TIME ZONE 'UTC')::date;
BEGIN
  IF p_user_id IS NULL OR public.ai_feature_limit('starter', p_feature) IS NULL THEN
    RAISE EXCEPTION 'Invalid AI usage request';
  END IF;
  -- Serialize attempts for this user across instances, including first-row creation.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 0));
  SELECT s.plan_id INTO v_plan FROM public.user_subscriptions s
    WHERE s.user_id = p_user_id AND s.status IN ('active', 'trialing')
      AND (s.current_period_end IS NULL OR s.current_period_end > now());
  v_limit := public.ai_feature_limit(coalesce(v_plan, 'starter'), p_feature);
  IF v_limit = 0 THEN RETURN jsonb_build_object('allowed', false, 'reason', 'plan'); END IF;
  INSERT INTO public.ai_feature_usage(user_id, feature, period_start)
    VALUES (p_user_id, p_feature, v_period) ON CONFLICT DO NOTHING;
  UPDATE public.ai_feature_usage SET used = used + 1, updated_at = now()
    WHERE user_id = p_user_id AND feature = p_feature AND period_start = v_period AND used < v_limit
    RETURNING used INTO v_used;
  IF NOT FOUND THEN RETURN jsonb_build_object('allowed', false, 'reason', 'quota'); END IF;
  RETURN jsonb_build_object('allowed', true, 'used', v_used, 'limit', v_limit, 'period_start', v_period);
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_ai_feature_usage(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_ai_feature_usage(uuid, text) TO service_role;
COMMIT;
