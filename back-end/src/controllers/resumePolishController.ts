import { Request, Response } from 'express';
import { sendToOpenAIForResumePolish } from '../utils/openaiClient';
import { unsupportedTailoringClaim } from '../utils/tailoringClaims';

/** Drop malformed edits and edits that claim something the CV does not say. */
export function supportedPolishSuggestions(result: any, cvData: Record<string, unknown>) {
  const wholeCV = JSON.stringify(cvData);
  return (Array.isArray(result?.suggestions) ? result.suggestions : []).filter((entry: any) =>
    entry && ['section', 'field', 'current', 'improved', 'reason'].every(key => typeof entry[key] === 'string') &&
    // A summary may draw on any section; other edits must be supported by the text they replace.
    !unsupportedTailoringClaim(entry.section === 'summary' || entry.field === 'summary' ? wholeCV : entry.current, entry.improved, '') &&
    // The model reports `current` itself, so the wording must also be supported by the real CV.
    !unsupportedTailoringClaim(wholeCV, entry.improved, ''));
}

export const polishResume = async (req: Request, res: Response) => {
  try {
    const { cvData } = req.body;

    if (!cvData) {
      return res.status(400).json({ message: 'cvData is required.' });
    }

    const result = await sendToOpenAIForResumePolish(cvData);

    res.json({ suggestions: supportedPolishSuggestions(result, cvData) });
  } catch (error) {
    console.error('Error polishing resume:', error);
    res.status(500).json({ message: 'Internal server error', error: (error as Error).message });
  }
};
