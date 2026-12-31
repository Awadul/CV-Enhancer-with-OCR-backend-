import { Request, Response } from 'express';
import { jobTerms, reviewableSuggestions, supportedSummary } from '../utils/jobFit';
import { sendToOpenAIForCVTailor } from '../utils/openaiClient';
import { logSuccessfulTailoring, sendIfBusy } from '../utils/aiClient';
import { reportError } from '../utils/errorReports';

export const tailorCV = async (req: Request, res: Response) => {
  try {
    const { cvData, jobDescription, jobTitle } = req.body;

    if (!cvData) {
      return res.status(400).json({ message: 'cvData is required.' });
    }
    if (!jobDescription?.trim()) {
      return res.status(400).json({ message: 'jobDescription is required.' });
    }
    if (!jobTitle?.trim()) {
      return res.status(400).json({ message: 'jobTitle is required.' });
    }

    const result = await sendToOpenAIForCVTailor(
      typeof cvData === 'string' ? JSON.parse(cvData) : cvData,
      jobDescription,
      jobTitle
    );

    if (!result || typeof result.summary !== 'string' || !Array.isArray(result.suggestions)) throw new Error('Invalid provider result');
    const cv = typeof cvData === 'string' ? JSON.parse(cvData) : cvData;
    const suggestions = reviewableSuggestions(cv, result.suggestions, jobDescription, ['description']);
    res.json({ summary: supportedSummary(cv, result.summary, jobDescription), suggestions, jobTerms: jobTerms(cv, jobDescription), allowance: res.locals.tailoringAllowance });
    if (result.routing) logSuccessfulTailoring(result.routing);
  } catch (error) {
    reportError('Error tailoring CV', error);
    if (sendIfBusy(error, res, { message: `${(error as Error).message} Your draft is unchanged. This attempt counts toward your allowance.`, allowance: res.locals.tailoringAllowance })) return;
    res.status(500).json({ message: 'Tailoring could not complete. Your draft is unchanged. This attempt counts toward your allowance.', allowance: res.locals.tailoringAllowance });
  }
};
