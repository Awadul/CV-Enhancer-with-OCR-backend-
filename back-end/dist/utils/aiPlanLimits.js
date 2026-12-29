"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AI_PLAN_LIMITS = void 0;
/**
 * Monthly AI allowances by plan. 0 means the plan does not include the tool.
 *
 * The database enforces these: `ai_feature_limit` in migrations/20261229_ai_plan_quotas.sql
 * must return the same numbers, and tests/migrations.test.mjs compares every one.
 * The frontend publishes them in src/data/pricing.ts.
 */
exports.AI_PLAN_LIMITS = {
    bios: { starter: 0, pro: 999, premium: 999, enterprise: 999 },
    ats_fix: { starter: 0, pro: 0, premium: 999, enterprise: 999 },
    resume_trim: { starter: 3, pro: 999, premium: 999, enterprise: 999 },
    cover_letter: { starter: 0, pro: 999, premium: 999, enterprise: 999 },
    interview_prep: { starter: 3, pro: 999, premium: 999, enterprise: 999 },
    interview_simulation: { starter: 0, pro: 999, premium: 999, enterprise: 999 },
    // One simulation asks about ten questions, and each answer is reviewed separately.
    interview_feedback: { starter: 0, pro: 9990, premium: 9990, enterprise: 9990 },
    skill_gap: { starter: 0, pro: 999, premium: 999, enterprise: 999 },
    keyword_scan: { starter: 3, pro: 999, premium: 999, enterprise: 999 },
    linkedin: { starter: 0, pro: 0, premium: 999, enterprise: 999 },
    career_roadmap: { starter: 0, pro: 0, premium: 999, enterprise: 999 },
    salary: { starter: 0, pro: 0, premium: 999, enterprise: 999 },
    resume_polish: { starter: 0, pro: 0, premium: 999, enterprise: 999 },
};
