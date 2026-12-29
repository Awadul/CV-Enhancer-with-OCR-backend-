import { Request, Response } from 'express';
import { sendToOpenAIForKeywordOptimization } from '../utils/openaiClient';
import { sendIfBusy } from '../utils/aiClient';
import { reportError } from '../utils/errorReports';

export const optimizeKeywords = async (req: Request, res: Response) => {
  try {
    const { cvData, jobDescription } = req.body;

    if (!cvData) {
      return res.status(400).json({ message: 'cvData is required.' });
    }
    if (!jobDescription?.trim()) {
      return res.status(400).json({ message: 'jobDescription is required.' });
    }

    const result = await sendToOpenAIForKeywordOptimization(
      typeof cvData === 'string' ? JSON.parse(cvData) : cvData,
      jobDescription
    );

    res.json(result);
  } catch (error) {
    reportError('Error optimizing keywords', error);
    if (sendIfBusy(error, res)) return;
    res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
  }
};