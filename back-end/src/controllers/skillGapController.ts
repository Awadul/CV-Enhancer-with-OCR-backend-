import { Request, Response } from 'express';
import { sendToOpenAIForSkillGap } from '../utils/openaiClient';
import { sendIfBusy } from '../utils/aiClient';
import { reportError } from '../utils/errorReports';

export const analyzeSkillGap = async (req: Request, res: Response) => {
  try {
    const { cvData, jobDescription } = req.body;

    if (!cvData) {
      return res.status(400).json({ message: 'cvData is required.' });
    }
    if (!jobDescription?.trim()) {
      return res.status(400).json({ message: 'jobDescription is required.' });
    }

    const result = await sendToOpenAIForSkillGap(
      typeof cvData === 'string' ? JSON.parse(cvData) : cvData,
      jobDescription
    );

    res.json(result);
  } catch (error) {
    reportError('Error analyzing skill gap', error);
    if (sendIfBusy(error, res)) return;
    res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
  }
};
