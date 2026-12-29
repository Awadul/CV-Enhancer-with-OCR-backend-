"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.polishResume = void 0;
exports.supportedPolishSuggestions = supportedPolishSuggestions;
const openaiClient_1 = require("../utils/openaiClient");
const tailoringClaims_1 = require("../utils/tailoringClaims");
/** Drop malformed edits and edits that claim something the CV does not say. */
function supportedPolishSuggestions(result, cvData) {
    const wholeCV = JSON.stringify(cvData);
    return (Array.isArray(result?.suggestions) ? result.suggestions : []).filter((entry) => entry && ['section', 'field', 'current', 'improved', 'reason'].every(key => typeof entry[key] === 'string') &&
        // A summary may draw on any section; other edits must be supported by the text they replace.
        !(0, tailoringClaims_1.unsupportedTailoringClaim)(entry.section === 'summary' || entry.field === 'summary' ? wholeCV : entry.current, entry.improved, '') &&
        // The model reports `current` itself, so the wording must also be supported by the real CV.
        !(0, tailoringClaims_1.unsupportedTailoringClaim)(wholeCV, entry.improved, ''));
}
const polishResume = async (req, res) => {
    try {
        const { cvData } = req.body;
        if (!cvData) {
            return res.status(400).json({ message: 'cvData is required.' });
        }
        const result = await (0, openaiClient_1.sendToOpenAIForResumePolish)(cvData);
        res.json({ suggestions: supportedPolishSuggestions(result, cvData) });
    }
    catch (error) {
        console.error('Error polishing resume:', error);
        res.status(500).json({ message: 'Internal server error', error: error.message });
    }
};
exports.polishResume = polishResume;
