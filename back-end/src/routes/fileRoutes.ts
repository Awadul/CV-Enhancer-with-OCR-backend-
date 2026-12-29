import { Router } from 'express';
import { uploadFile, parseText } from '../controllers/fileController';
import { generatePDFController } from '../controllers/pdfController';
import { checkATS } from '../controllers/atsController';
import { searchJobsHandler, extractFromUrlHandler, remoteJobsHandler } from '../controllers/jobsController';
import { generateCoverLetter } from '../controllers/coverLetterController';
import { polishResume } from '../controllers/resumePolishController';
import { generateBullets } from '../controllers/bulletController';
import { trimToOnePage } from '../controllers/trimToOnePageController';
import { fixATS } from '../controllers/fixATSController';
import { analyzeSkillGap } from '../controllers/skillGapController';
import { generateInterviewPrep } from '../controllers/interviewPrepController';
import { startSimulation, getFeedback } from '../controllers/interviewSimulationController';
import { getSalaryInsights, compareSalaries } from '../controllers/salaryInsightsController';
import { generateCareerRoadmap } from '../controllers/careerRoadmapController';
import { tailorCV } from '../controllers/cvTailorController';
import { analyzeLinkedInProfile } from '../controllers/linkedinController';
import { optimizeKeywords } from '../controllers/keywordOptimizerController';
import { analyzeKeywordDensity } from '../controllers/keywordDensityController';
import { analyzeAttention } from '../controllers/attentionController';
import { generateBios } from '../controllers/bioGeneratorController';
import upload from '../middleware/multerConfig';
import { keepRequest } from '../utils/errorReports';
import { rateLimiter } from '../middleware/rateLimiter';
import { optionalAuth } from '../middleware/authMiddleware';
import { requireAiUser, requireAiQuota, validateAiInput } from '../middleware/aiAccess';
import { limitAiUser, onlyWhenSignedIn, requireFields, requireProfile, validateAiRequest } from '../middleware/aiRequest';

import { tailoringAccess, validateTailoringInput } from '../middleware/tailoringAccess';

import { cvImportSlots, receiveCVImport } from '../middleware/cvImportUpload';
import { importAndTailorCV } from '../controllers/cvImportTailorController';

const router = Router();

router.post('/file/upload', rateLimiter({ localCheckBypass: true, limit: 8, windowMs: 60000 }), requireAiUser, tailoringAccess.preflight, cvImportSlots, keepRequest(upload.single('file')), tailoringAccess.reserve, uploadFile);
router.post('/file/parse-text', rateLimiter({ localCheckBypass: true, limit: 8, windowMs: 60000 }), requireAiUser, (req, res, next) => { if (typeof req.body?.text !== 'string' || !req.body.text.trim() || req.body.text.length > 60000) { res.status(400).json({ message: 'Provide CV text of at most 60000 characters.' }); return; } next(); }, tailoringAccess.reserve, parseText);
router.post('/pdf/generate', rateLimiter({ limit: 6, windowMs: 60000 }), generatePDFController);
// A failed check is given back, so the per-minute limit covers repeated bad uploads.
router.post('/ats/check', optionalAuth, rateLimiter({ localCheckBypass: true, limit: 20, windowMs: 60000, message: 'Please wait a minute before checking again.' }), rateLimiter({ localCheckBypass: true, limit: 1, refundFailed: true }), keepRequest(upload.single('file')), validateAiRequest, checkATS);
router.post('/jobs/remote', rateLimiter({ limit: 6, windowMs: 60000 }), remoteJobsHandler);
router.post('/jobs/search', rateLimiter({ limit: 6, windowMs: 60000 }), optionalAuth, searchJobsHandler);
router.post('/jobs/extract', rateLimiter({ limit: 6, windowMs: 60000 }), extractFromUrlHandler);
router.post('/cover-letter/generate', requireAiUser, validateAiRequest, requireFields('cvData', 'jobDescription', 'jobTitle'), limitAiUser, requireAiQuota('cover_letter'), generateCoverLetter);
router.post('/resume/polish', requireAiUser, validateAiRequest, requireFields('cvData'), limitAiUser, requireAiQuota('resume_polish'), polishResume);
router.post('/resume/generate-bullet', requireAiUser, validateAiRequest, limitAiUser, generateBullets);
router.post('/resume/trim-one-page', requireAiUser, validateAiInput('resume_trim'), requireAiQuota('resume_trim'), trimToOnePage);
router.post('/resume/fix-ats', requireAiUser, validateAiInput('ats_fix'), requireAiQuota('ats_fix'), fixATS);
router.post('/skills/gap', requireAiUser, validateAiRequest, requireFields('cvData', 'jobDescription'), limitAiUser, requireAiQuota('skill_gap'), analyzeSkillGap);
router.post('/interview/prep', requireAiUser, validateAiRequest, requireFields('cvData', 'jobDescription', 'jobTitle'), limitAiUser, requireAiQuota('interview_prep'), generateInterviewPrep);
router.post('/interview/simulate', requireAiUser, validateAiRequest, requireFields('cvData', 'roundType'), limitAiUser, requireAiQuota('interview_simulation'), startSimulation);
router.post('/interview/feedback', requireAiUser, validateAiRequest, requireFields('question', 'userAnswer'), limitAiUser, requireAiQuota('interview_feedback'), getFeedback);
router.post('/salary/insights', requireAiUser, validateAiRequest, requireFields('jobTitle'), limitAiUser, requireAiQuota('salary'), getSalaryInsights);
router.post('/salary/compare', requireAiUser, validateAiRequest, requireFields('jobTitle', 'locations'), limitAiUser, requireAiQuota('salary'), compareSalaries);
router.post('/career/roadmap', requireAiUser, validateAiRequest, requireFields('cvData', 'targetRole'), limitAiUser, requireAiQuota('career_roadmap'), generateCareerRoadmap);
router.get('/cv/tailor/allowance', rateLimiter({ localCheckBypass: true, limit: 30, windowMs: 60000, message: 'Please wait before checking usage again.' }), tailoringAccess.allowance);
router.post('/cv/import', rateLimiter({ localCheckBypass: true, limit: 8, windowMs: 60000, message: 'Please wait before importing again.' }), tailoringAccess.preflight, cvImportSlots, receiveCVImport, tailoringAccess.reserve, importAndTailorCV);
router.post('/cv/tailor/upload', rateLimiter({ localCheckBypass: true, limit: 8, windowMs: 60000, message: 'Please wait before importing again.' }), tailoringAccess.preflight, cvImportSlots, receiveCVImport, tailoringAccess.reserve, importAndTailorCV);
router.post('/cv/tailor', rateLimiter({ localCheckBypass: true, limit: 12, windowMs: 60000, message: 'Please wait before retrying tailoring.' }), validateTailoringInput, tailoringAccess.reserve, tailorCV);
router.post('/linkedin/analyze', requireAiUser, limitAiUser, keepRequest(upload.single('file')), validateAiRequest, requireProfile, requireAiQuota('linkedin'), analyzeLinkedInProfile);
// Also powers the public keyword scanner, which advertises one scan a month without an account.
router.post('/ats/keyword-optimize', optionalAuth, validateAiRequest, requireFields('cvData', 'jobDescription'), rateLimiter({ localCheckBypass: true, limit: 1, message: 'You have used your free keyword scan for this month. Sign in to run more scans.' }), limitAiUser, onlyWhenSignedIn(requireAiQuota('keyword_scan')), optimizeKeywords);
// Local text analysis only; no AI provider call.
router.post('/keyword/density', optionalAuth, rateLimiter({ localCheckBypass: true, limit: 30, windowMs: 60000, message: 'Please wait a minute before analysing again.' }), analyzeKeywordDensity);
router.post('/attention/analyze', optionalAuth, requireFields('layoutSummary'), rateLimiter({ localCheckBypass: true, limit: 5 }), limitAiUser, analyzeAttention);
router.post('/bios/generate', requireAiUser, validateAiInput('bios'), requireAiQuota('bios'), generateBios);

export default router;
