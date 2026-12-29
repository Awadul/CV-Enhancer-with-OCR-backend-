"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.limitAiUser = exports.AI_DAILY_LIMIT = exports.AI_BURST_LIMIT = void 0;
exports.validateAiRequest = validateAiRequest;
exports.requireFields = requireFields;
exports.requireProfile = requireProfile;
exports.onlyWhenSignedIn = onlyWhenSignedIn;
const fs_1 = __importDefault(require("fs"));
const rateLimiter_1 = require("./rateLimiter");
/**
 * Short-term guards for billable AI routes. The monthly plan quota is separate and lives in
 * the database (see requireAiQuota).
 *
 * Both limiters are shared by every route that uses them, so the allowance is
 * per account across all of these tools rather than per tool. They live in
 * process memory: a restart clears them and instances do not share them.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
exports.AI_BURST_LIMIT = 10;
exports.AI_DAILY_LIMIT = 100;
exports.limitAiUser = [
    (0, rateLimiter_1.rateLimiter)({ perUser: true, localCheckBypass: true, limit: exports.AI_BURST_LIMIT, windowMs: 60000, message: 'You are sending AI requests too quickly. Please wait a minute and try again.' }),
    (0, rateLimiter_1.rateLimiter)({ perUser: true, localCheckBypass: true, limit: exports.AI_DAILY_LIMIT, windowMs: DAY_MS, message: 'You have reached the daily limit for AI tools. Please try again tomorrow.' }),
];
const MAX_CV_CHARS = 100000;
const DEFAULT_TEXT_CHARS = 1000;
const TEXT_LIMITS = {
    jobDescription: 30000,
    profileText: 60000,
    cvText: 60000,
    question: 4000,
    whatToLookFor: 4000,
    userAnswer: 10000,
    modelAnswer: 10000,
    currentBullet: 2000,
};
const TEXT_FIELDS = [
    ...Object.keys(TEXT_LIMITS),
    'jobTitle', 'companyName', 'company', 'roundType', 'topic', 'location', 'experienceLevel', 'targetRole', 'timeline',
];
const LIST_LIMITS = {
    locations: { items: 6, chars: 200 },
    existingBullets: { items: 30, chars: 2000 },
};
/** Bound type and size of everything that can reach a prompt. Controllers still check required fields. */
function validateAiRequest(req, res, next) {
    try {
        const body = req.body;
        if (!body || typeof body !== 'object' || Array.isArray(body))
            throw new Error('A JSON object is required.');
        if (body.cvData !== undefined) {
            const cv = typeof body.cvData === 'string' ? JSON.parse(body.cvData) : body.cvData;
            if (!cv || typeof cv !== 'object' || Array.isArray(cv) || !Object.keys(cv).length)
                throw new Error('cvData must be a nonempty JSON object.');
            // Photos are embedded as base64 and are never useful to a text prompt.
            const { photo: _photo, ...text } = cv;
            if (JSON.stringify(text).length > MAX_CV_CHARS)
                throw new Error('CV data is too large.');
            body.cvData = text;
        }
        for (const field of TEXT_FIELDS) {
            const value = body[field];
            if (value === undefined || value === null)
                continue;
            const max = TEXT_LIMITS[field] ?? DEFAULT_TEXT_CHARS;
            if (typeof value !== 'string' || value.length > max)
                throw new Error(`${field} must be text of at most ${max} characters.`);
        }
        for (const [field, max] of Object.entries(LIST_LIMITS)) {
            const value = body[field];
            if (value === undefined || value === null)
                continue;
            if (!Array.isArray(value) || value.length > max.items || value.some(item => typeof item !== 'string' || item.length > max.chars)) {
                throw new Error(`${field} must be a list of at most ${max.items} text entries.`);
            }
        }
        return next();
    }
    catch (error) {
        if (req.file?.path)
            fs_1.default.unlink(req.file.path, () => undefined);
        return res.status(400).json({ message: error instanceof SyntaxError ? 'cvData contains invalid JSON.' : error.message });
    }
}
/** Reject an incomplete request before it uses up part of the monthly quota. */
function requireFields(...fields) {
    return (req, res, next) => {
        const missing = fields.find(field => typeof req.body[field] === 'string' ? !req.body[field].trim() : !req.body[field]);
        return missing ? res.status(400).json({ message: `${missing} is required.` }) : next();
    };
}
function requireProfile(req, res, next) {
    if (req.file || req.body.profileText?.trim())
        return next();
    return res.status(400).json({ message: 'profileText or a file is required.' });
}
/** Signed-in accounts use their plan's monthly allowance; the per-IP limit covers everyone else. */
function onlyWhenSignedIn(guard) {
    return (req, res, next) => req.userId ? guard(req, res, next) : next();
}
