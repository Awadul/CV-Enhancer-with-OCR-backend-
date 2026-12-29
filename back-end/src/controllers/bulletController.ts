import { Request, Response } from 'express';
import { sendToOpenAIForBullets } from '../utils/openaiClient';
import { unsupportedEdit } from '../utils/supportedCvEdits';
import { sendIfBusy } from '../utils/aiClient';
import { reportError } from '../utils/errorReports';

export function createBulletController(generate = sendToOpenAIForBullets) {
  return async (req: Request, res: Response) => {
    const { jobTitle, company, currentBullet, existingBullets } = req.body;
    const bullets = [...new Set([currentBullet, ...(existingBullets || [])]
      .filter((value): value is string => typeof value === 'string')
      .map(value => value.trim())
      .filter(Boolean))];
    // Without the candidate's own words there is nothing to rewrite, only facts to invent.
    if (!bullets.length) return res.status(400).json({ message: 'Write at least one bullet about what you did, then AI can suggest stronger wording.' });

    try {
      const result = await generate(bullets, jobTitle || '', company || '');
      const evidence = [jobTitle, company, ...bullets].filter(Boolean).join('\n');
      const suggestions = (Array.isArray(result?.bullets) ? result.bullets : [])
        .filter((value: unknown): value is string => typeof value === 'string' && !!value.trim() && value.length <= 600)
        .map((value: string) => value.trim())
        .filter((value: string) => !bullets.includes(value) && !unsupportedEdit(evidence, value, ''));
      return res.json({ bullets: [...new Set(suggestions)].slice(0, 5) });
    } catch (error) {
      reportError('Bullet generation failed', error);
      if (sendIfBusy(error, res)) return;
      return res.status(502).json({ message: 'Suggestions are unavailable right now. Your CV is unchanged; please try again.' });
    }
  };
}
export const generateBullets = createBulletController();
