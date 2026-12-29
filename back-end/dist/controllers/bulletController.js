"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateBullets = void 0;
exports.createBulletController = createBulletController;
const openaiClient_1 = require("../utils/openaiClient");
const tailoringClaims_1 = require("../utils/tailoringClaims");
function createBulletController(generate = openaiClient_1.sendToOpenAIForBullets) {
    return async (req, res) => {
        const { jobTitle, company, currentBullet, existingBullets } = req.body;
        const bullets = [...new Set([currentBullet, ...(existingBullets || [])]
                .filter((value) => typeof value === 'string')
                .map(value => value.trim())
                .filter(Boolean))];
        // Without the candidate's own words there is nothing to rewrite, only facts to invent.
        if (!bullets.length)
            return res.status(400).json({ message: 'Write at least one bullet about what you did, then AI can suggest stronger wording.' });
        try {
            const result = await generate(bullets, jobTitle || '', company || '');
            const evidence = [jobTitle, company, ...bullets].filter(Boolean).join('\n');
            const suggestions = (Array.isArray(result?.bullets) ? result.bullets : [])
                .filter((value) => typeof value === 'string' && !!value.trim() && value.length <= 600)
                .map((value) => value.trim())
                .filter((value) => !bullets.includes(value) && !(0, tailoringClaims_1.unsupportedTailoringClaim)(evidence, value, ''));
            return res.json({ bullets: [...new Set(suggestions)].slice(0, 5) });
        }
        catch (error) {
            console.error('Bullet generation failed:', error);
            return res.status(502).json({ message: 'Suggestions are unavailable right now. Your CV is unchanged; please try again.' });
        }
    };
}
exports.generateBullets = createBulletController();
