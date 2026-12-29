"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fixATS = exports.createFixATSController = void 0;
const openaiClient_1 = require("../utils/openaiClient");
const supportedCvEdits_1 = require("../utils/supportedCvEdits");
const createFixATSController = (generate = openaiClient_1.sendToOpenAIForFixATS) => async (req, res) => {
    const { cvData, jobDescription, issues } = req.body;
    if (!cvData)
        return res.status(400).json({ message: 'cvData is required.' });
    try {
        const original = typeof cvData === 'string' ? JSON.parse(cvData) : cvData;
        const job = typeof jobDescription === 'string' ? jobDescription : undefined;
        const result = await generate(original, job, issues);
        const proposed = result?.fixedCvData;
        if (!proposed || typeof proposed !== 'object' || Array.isArray(proposed))
            throw new Error('The model returned no usable CV.');
        return res.json((0, supportedCvEdits_1.supportedCvEdits)(original, proposed, result.changes, job));
    }
    catch (error) {
        console.error('Error fixing ATS issues:', error.message);
        return res.status(502).json({ message: 'We could not prepare edits for this CV. Your CV has not been changed. Please try again.' });
    }
};
exports.createFixATSController = createFixATSController;
exports.fixATS = (0, exports.createFixATSController)();
