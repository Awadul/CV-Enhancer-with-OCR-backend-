import { Request, Response } from 'express';
import { sendToOpenAIForSalaryInsights, sendToOpenAIForSalaryComparison } from '../utils/openaiClient';
import { sendIfBusy } from '../utils/aiClient';
import { reportError } from '../utils/errorReports';

export const getSalaryInsights = async (req: Request, res: Response) => {
  try {
    const { jobTitle, location, experienceLevel, company } = req.body;

    if (!jobTitle?.trim()) {
      return res.status(400).json({ message: 'jobTitle is required.' });
    }

    const result = await sendToOpenAIForSalaryInsights(
      jobTitle,
      location || '',
      experienceLevel || 'Mid-level',
      company || ''
    );

    res.json(result);
  } catch (error) {
    reportError('Error getting salary insights', error);
    if (sendIfBusy(error, res)) return;
    res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
  }
};

export const compareSalaries = async (req: Request, res: Response) => {
  try {
    const { jobTitle, locations, experienceLevel, company } = req.body;

    if (!jobTitle?.trim()) {
      return res.status(400).json({ message: 'jobTitle is required.' });
    }
    if (!Array.isArray(locations) || locations.length < 2) {
      return res.status(400).json({ message: 'At least 2 locations are required for comparison.' });
    }

    const result = await sendToOpenAIForSalaryComparison(
      jobTitle,
      locations,
      experienceLevel || 'Mid-level',
      company || ''
    );

    res.json(result);
  } catch (error) {
    reportError('Error comparing salaries', error);
    if (sendIfBusy(error, res)) return;
    res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
  }
};
