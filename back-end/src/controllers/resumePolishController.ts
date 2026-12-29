import { Request, Response } from 'express';
import { sendToOpenAIForResumePolish } from '../utils/openaiClient';
import { joinsFacts, unsupportedEdit } from '../utils/supportedCvEdits';
import { sendIfBusy } from '../utils/aiClient';
import { reportError } from '../utils/errorReports';

/** Drop malformed edits and edits that claim something the CV does not say. */
export function supportedPolishSuggestions(result: any, cvData: Record<string, unknown>) {
  const wholeCV = JSON.stringify(cvData);
  return (Array.isArray(result?.suggestions) ? result.suggestions : []).filter((entry: any) =>
    entry && ['section', 'field', 'current', 'improved', 'reason'].every(key => typeof entry[key] === 'string') &&
    // A summary may draw on any section; other edits must be supported by the text they replace.
    !unsupportedEdit(entry.section === 'summary' || entry.field === 'summary' ? wholeCV : entry.current, entry.improved, '') &&
    !((entry.section === 'summary' || entry.field === 'summary') && joinsFacts(cvData, entry.improved)) &&
    // The model reports `current` itself, so the wording must also be supported by the real CV.
    !unsupportedEdit(wholeCV, entry.improved, ''));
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
    reportError('Error polishing resume', error);
    if (sendIfBusy(error, res)) return;
    res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
  }
};
