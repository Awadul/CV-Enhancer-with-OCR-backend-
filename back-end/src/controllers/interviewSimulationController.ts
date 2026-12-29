import { Request, Response } from 'express';
import { sendToOpenAIForInterviewSimulation, sendToOpenAIForInterviewFeedback } from '../utils/openaiClient';
import { sendIfBusy } from '../utils/aiClient';
import { reportError } from '../utils/errorReports';

export const startSimulation = async (req: Request, res: Response) => {
  try {
    const { cvData, jobDescription, jobTitle, companyName, roundType, topic } = req.body;

    if (!cvData) {
      return res.status(400).json({ message: 'cvData is required.' });
    }
    if (!roundType?.trim()) {
      return res.status(400).json({ message: 'roundType is required.' });
    }

    const result = await sendToOpenAIForInterviewSimulation(
      typeof cvData === 'string' ? JSON.parse(cvData) : cvData,
      jobDescription || '',
      jobTitle || '',
      companyName || '',
      roundType,
      topic || ''
    );

    res.json(result);
  } catch (error) {
    reportError('Error starting simulation', error);
    if (sendIfBusy(error, res)) return;
    res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
  }
};

export const getFeedback = async (req: Request, res: Response) => {
  try {
    const { question, userAnswer, modelAnswer, whatToLookFor } = req.body;

    if (!question?.trim()) {
      return res.status(400).json({ message: 'question is required.' });
    }
    if (!userAnswer?.trim()) {
      return res.status(400).json({ message: 'userAnswer is required.' });
    }

    const result = await sendToOpenAIForInterviewFeedback(
      question,
      userAnswer,
      modelAnswer || '',
      whatToLookFor || ''
    );

    res.json(result);
  } catch (error) {
    reportError('Error getting feedback', error);
    if (sendIfBusy(error, res)) return;
    res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
  }
};
