"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.trimToOnePage = exports.createTrimController = void 0;
const openaiClient_1 = require("../utils/openaiClient");
const supportedCvEdits_1 = require("../utils/supportedCvEdits");
const createTrimController = (generate = openaiClient_1.sendToOpenAIForTrimToOnePage) => async (req, res) => {
    const { cvData, maxPages } = req.body;
    if (!cvData)
        return res.status(400).json({ message: 'cvData is required.' });
    try {
        const original = typeof cvData === 'string' ? JSON.parse(cvData) : cvData;
        const result = await generate(original, typeof maxPages === 'number' && maxPages ? maxPages : 1);
        const proposed = result?.trimmedCvData;
        if (!proposed || typeof proposed !== 'object' || Array.isArray(proposed))
            throw new Error('The model returned no usable CV.');
        const { fixedCvData, ...rest } = (0, supportedCvEdits_1.supportedCvEdits)(original, proposed, result.changes, '', 'trim');
        return res.json({ trimmedCvData: fixedCvData, ...rest });
    }
    catch (error) {
        console.error('Error trimming resume:', error.message);
        return res.status(502).json({ message: 'We could not trim this CV. Your CV has not been changed. Please try again.' });
    }
};
exports.createTrimController = createTrimController;
exports.trimToOnePage = (0, exports.createTrimController)();
