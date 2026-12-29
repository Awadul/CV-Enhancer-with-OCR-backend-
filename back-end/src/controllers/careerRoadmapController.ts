import { Request, Response } from 'express';
import { sendToOpenAIForCareerRoadmap } from '../utils/openaiClient';
import { sendIfBusy } from '../utils/aiClient';
import { reportError } from '../utils/errorReports';

export const generateCareerRoadmap = async (req: Request, res: Response) => {
  try {
    const { cvData, targetRole, timeline, experienceLevel } = req.body;

    if (!cvData) {
      return res.status(400).json({ message: 'cvData is required.' });
    }
    if (!targetRole?.trim()) {
      return res.status(400).json({ message: 'targetRole is required.' });
    }

    const result = await sendToOpenAIForCareerRoadmap(
      typeof cvData === 'string' ? JSON.parse(cvData) : cvData,
      targetRole,
      timeline || '12 months',
      experienceLevel || ''
    );

    res.json(result);
  } catch (error) {
    reportError('Error generating career roadmap', error);
    if (sendIfBusy(error, res)) return;
    res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
  }
};
