import { Request, Response } from 'express';
import { sendToOpenAIForInterviewPrep } from '../utils/openaiClient';
import { sendIfBusy } from '../utils/aiClient';
import { reportError } from '../utils/errorReports';

export const generateInterviewPrep = async (req: Request, res: Response) => {
  try {
    const { cvData, jobDescription, jobTitle, companyName } = req.body;

    if (!cvData) {
      return res.status(400).json({ message: 'cvData is required.' });
    }
    if (!jobDescription?.trim()) {
      return res.status(400).json({ message: 'jobDescription is required.' });
    }
    if (!jobTitle?.trim()) {
      return res.status(400).json({ message: 'jobTitle is required.' });
    }

    const result = await sendToOpenAIForInterviewPrep(
      typeof cvData === 'string' ? JSON.parse(cvData) : cvData,
      jobDescription,
      jobTitle,
      companyName || ''
    );

    res.json(result);
  } catch (error) {
    reportError('Error generating interview prep', error);
    if (sendIfBusy(error, res)) return;
    res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
  }
};
