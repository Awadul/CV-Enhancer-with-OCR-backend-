import { Request, Response } from 'express';
import { sendToOpenAIForTrimToOnePage } from '../utils/openaiClient';
import { supportedCvEdits } from '../utils/supportedCvEdits';
import { sendIfBusy } from '../utils/aiClient';
import { reportError } from '../utils/errorReports';

export const createTrimController = (generate: typeof sendToOpenAIForTrimToOnePage = sendToOpenAIForTrimToOnePage) => async (req: Request, res: Response) => {
  const { cvData, maxPages } = req.body;
  if (!cvData) return res.status(400).json({ message: 'cvData is required.' });
  try {
    const original = typeof cvData === 'string' ? JSON.parse(cvData) : cvData;
    const result = await generate(original, typeof maxPages === 'number' && maxPages ? maxPages : 1);
    const proposed = result?.trimmedCvData;
    if (!proposed || typeof proposed !== 'object' || Array.isArray(proposed)) throw new Error('The model returned no usable CV.');
    const { fixedCvData, ...rest } = supportedCvEdits(original, proposed, result.changes, '', 'trim');
    return res.json({ trimmedCvData: fixedCvData, ...rest });
  } catch (error) {
    reportError('Error trimming resume', error);
    if (sendIfBusy(error, res)) return;
    return res.status(502).json({ message: 'We could not trim this CV. Your CV has not been changed. Please try again.' });
  }
};
export const trimToOnePage = createTrimController();
