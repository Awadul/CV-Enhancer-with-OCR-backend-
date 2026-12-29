import { Request, Response } from 'express';
import { sendToOpenAIForFixATS } from '../utils/openaiClient';
import { supportedCvEdits } from '../utils/supportedCvEdits';
import { sendIfBusy } from '../utils/aiClient';
import { reportError } from '../utils/errorReports';

export const createFixATSController = (generate: typeof sendToOpenAIForFixATS = sendToOpenAIForFixATS) => async (req: Request, res: Response) => {
  const { cvData, jobDescription, issues } = req.body;
  if (!cvData) return res.status(400).json({ message: 'cvData is required.' });
  try {
    const original = typeof cvData === 'string' ? JSON.parse(cvData) : cvData;
    const job = typeof jobDescription === 'string' ? jobDescription : undefined;
    const result = await generate(original, job, issues);
    const proposed = result?.fixedCvData;
    if (!proposed || typeof proposed !== 'object' || Array.isArray(proposed)) throw new Error('The model returned no usable CV.');
    return res.json(supportedCvEdits(original, proposed, result.changes, job));
  } catch (error) {
    reportError('Error fixing ATS issues', error);
    if (sendIfBusy(error, res)) return;
    return res.status(502).json({ message: 'We could not prepare edits for this CV. Your CV has not been changed. Please try again.' });
  }
};
export const fixATS = createFixATSController();
