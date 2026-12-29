import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import { AccessRequest } from './aiAccess';
import { rateLimiter } from './rateLimiter';

/**
 * Short-term guards for billable AI routes. The monthly plan quota is separate and lives in
 * the database (see requireAiQuota).
 *
 * Both limiters are shared by every route that uses them, so the allowance is
 * per account across all of these tools rather than per tool. They live in
 * process memory: a restart clears them and instances do not share them.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
export const AI_BURST_LIMIT = 10;
export const AI_DAILY_LIMIT = 100;

export const limitAiUser = [
  rateLimiter({ perUser: true, localCheckBypass: true, limit: AI_BURST_LIMIT, windowMs: 60_000, message: 'You are sending AI requests too quickly. Please wait a minute and try again.' }),
  rateLimiter({ perUser: true, localCheckBypass: true, limit: AI_DAILY_LIMIT, windowMs: DAY_MS, message: 'You have reached the daily limit for AI tools. Please try again tomorrow.' }),
];

const MAX_CV_CHARS = 100_000;
const DEFAULT_TEXT_CHARS = 1_000;
const TEXT_LIMITS: Record<string, number> = {
  jobDescription: 30_000,
  profileText: 60_000,
  cvText: 60_000,
  question: 4_000,
  whatToLookFor: 4_000,
  userAnswer: 10_000,
  modelAnswer: 10_000,
  currentBullet: 2_000,
};
const TEXT_FIELDS = [
  ...Object.keys(TEXT_LIMITS),
  'jobTitle', 'companyName', 'company', 'roundType', 'topic', 'location', 'experienceLevel', 'targetRole', 'timeline',
];
const LIST_LIMITS: Record<string, { items: number; chars: number }> = {
  locations: { items: 6, chars: 200 },
  existingBullets: { items: 30, chars: 2_000 },
};

/** Bound type and size of everything that can reach a prompt. Controllers still check required fields. */
export function validateAiRequest(req: Request, res: Response, next: NextFunction) {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('A JSON object is required.');

    if (body.cvData !== undefined) {
      const cv = typeof body.cvData === 'string' ? JSON.parse(body.cvData) : body.cvData;
      if (!cv || typeof cv !== 'object' || Array.isArray(cv) || !Object.keys(cv).length) throw new Error('cvData must be a nonempty JSON object.');
      // Photos are embedded as base64 and are never useful to a text prompt.
      const { photo: _photo, ...text } = cv;
      if (JSON.stringify(text).length > MAX_CV_CHARS) throw new Error('CV data is too large.');
      body.cvData = text;
    }

    for (const field of TEXT_FIELDS) {
      const value = body[field];
      if (value === undefined || value === null) continue;
      const max = TEXT_LIMITS[field] ?? DEFAULT_TEXT_CHARS;
      if (typeof value !== 'string' || value.length > max) throw new Error(`${field} must be text of at most ${max} characters.`);
    }

    for (const [field, max] of Object.entries(LIST_LIMITS)) {
      const value = body[field];
      if (value === undefined || value === null) continue;
      if (!Array.isArray(value) || value.length > max.items || value.some(item => typeof item !== 'string' || item.length > max.chars)) {
        throw new Error(`${field} must be a list of at most ${max.items} text entries.`);
      }
    }
    return next();
  } catch (error) {
    if (req.file?.path) fs.unlink(req.file.path, () => undefined);
    return res.status(400).json({ message: error instanceof SyntaxError ? 'cvData contains invalid JSON.' : (error as Error).message });
  }
}

/** Reject an incomplete request before it uses up part of the monthly quota. */
export function requireFields(...fields: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const missing = fields.find(field => typeof req.body[field] === 'string' ? !req.body[field].trim() : !req.body[field]);
    return missing ? res.status(400).json({ message: `${missing} is required.` }) : next();
  };
}

export function requireProfile(req: Request, res: Response, next: NextFunction) {
  if (req.file || req.body.profileText?.trim()) return next();
  return res.status(400).json({ message: 'profileText or a file is required.' });
}

/** Signed-in accounts use their plan's monthly allowance; the per-IP limit covers everyone else. */
export function onlyWhenSignedIn(guard: (req: AccessRequest, res: Response, next: NextFunction) => unknown) {
  return (req: AccessRequest, res: Response, next: NextFunction) => req.userId ? guard(req, res, next) : next();
}
