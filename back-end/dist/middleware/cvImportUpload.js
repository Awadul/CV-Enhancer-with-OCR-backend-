"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cvImportSlots = cvImportSlots;
exports.receiveCVImport = receiveCVImport;
const multer_1 = __importDefault(require("multer"));
const cvImport_1 = require("../utils/cvImport");
const parser = (0, multer_1.default)({ storage: multer_1.default.memoryStorage(), limits: { fileSize: cvImport_1.MAX_CV_FILE_BYTES, files: 1, fields: 2, fieldSize: 20000, parts: 4 }, fileFilter: (_req, file, cb) => cb(null, /\.(pdf|docx|txt)$/i.test(file.originalname)) }).single('file');
let active = 0;
function cvImportSlots(_req, res, next) {
    if (active >= 2)
        return res.status(503).json({ message: 'CV imports are busy. Please try again shortly.' });
    active++;
    let released = false;
    const release = () => { if (!released) {
        released = true;
        active--;
    } };
    res.once('finish', release);
    res.once('close', release);
    next();
}
function receiveCVImport(req, res, next) {
    parser(req, res, error => {
        if (error)
            return res.status(error instanceof multer_1.default.MulterError && error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ message: 'Upload one PDF, DOCX or TXT file up to 4 MB, with a job title and description.' });
        try {
            if (!req.file)
                throw new Error('Choose a PDF, DOCX or TXT file.');
            const ext = (0, cvImport_1.validateImportFile)(req.file.originalname, req.file.buffer);
            const importOnly = req.path === '/cv/import';
            const { jobTitle = '', jobDescription = '' } = req.body;
            if (!importOnly && (typeof jobTitle !== 'string' || !jobTitle.trim() || jobTitle.length > 200 || typeof jobDescription !== 'string' || !jobDescription.trim() || jobDescription.length > 20000))
                throw new Error('Add a job title and description within the stated limits.');
            req.body = importOnly ? { jobTitle: '', jobDescription: '' } : { jobTitle: jobTitle.trim(), jobDescription: jobDescription.trim() };
            res.locals.importExtension = ext;
            next();
        }
        catch (error) {
            return res.status(400).json({ message: error.message });
        }
    });
}
