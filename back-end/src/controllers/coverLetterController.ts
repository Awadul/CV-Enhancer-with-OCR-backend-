import { Request, Response } from 'express';
import { sendToOpenAIForCoverLetter } from '../utils/openaiClient';
import { sendIfBusy } from '../utils/aiClient';
import { reportError } from '../utils/errorReports';

export const generateCoverLetter = async (req: Request, res: Response) => {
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

    const variants = await sendToOpenAIForCoverLetter(
      typeof cvData === 'string' ? JSON.parse(cvData) : cvData,
      jobDescription,
      companyName || '',
      jobTitle
    );

    res.json({ variants });
  } catch (error) {
    reportError('Error generating cover letter', error);
    if (sendIfBusy(error, res)) return;
    res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
  }
};
