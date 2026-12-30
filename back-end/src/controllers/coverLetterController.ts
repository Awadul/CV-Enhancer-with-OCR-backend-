import { Request, Response } from 'express';
import { sendToOpenAIForCoverLetter } from '../utils/openaiClient';
import { checkLetter, withoutPlaceholders } from '../utils/letterCheck';
import { sendIfBusy } from '../utils/aiClient';
import { reportError } from '../utils/errorReports';

export const createCoverLetterController = (generate = sendToOpenAIForCoverLetter) => async (req: Request, res: Response) => {
  try {
    const { cvData, jobDescription, companyName, jobTitle } = req.body;

    if (!cvData) {
      return res.status(400).json({ message: 'cvData is required.' });
    }
    if (!jobDescription?.trim()) {
      return res.status(400).json({ message: 'jobDescription is required.' });
    }
    if (!jobTitle?.trim()) {
      return res.status(400).json({ message: 'jobTitle is required.' });
    }

    const cv = typeof cvData === 'string' ? JSON.parse(cvData) : cvData;
    const letters = await generate(
      cv,
      jobDescription,
      companyName || '',
      jobTitle
    );

    // Each letter is compared with the CV here, so the candidate sees what to confirm before sending it.
    const job = { jobDescription, companyName: companyName || '', jobTitle };
    const variants = letters.map(({ style, coverLetter }) => {
      const letter = withoutPlaceholders(coverLetter);
      return { style, coverLetter: letter, ...checkLetter(cv, letter, job) };
    });
    res.json({ variants });
  } catch (error) {
    reportError('Error generating cover letter', error);
    if (sendIfBusy(error, res)) return;
    res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
  }
};
export const generateCoverLetter = createCoverLetterController();
