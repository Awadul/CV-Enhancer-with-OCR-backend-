"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generatePDFController = void 0;
const puppeteer_1 = __importDefault(require("puppeteer"));
let pdfGenerationInProgress = false;
const generatePDFController = async (req, res) => {
    let browser = null;
    let ownsGenerationSlot = false;
    try {
        const { html } = req.body;
        if (typeof html !== 'string' || !html.trim() || Buffer.byteLength(html, 'utf8') > 2000000) {
            return res.status(400).json({ message: 'Provide CV HTML under 2 MB' });
        }
        if (pdfGenerationInProgress) {
            res.setHeader('Retry-After', '5');
            return res.status(503).json({
                message: 'PDF generation is busy. Please retry in a few seconds.',
            });
        }
        pdfGenerationInProgress = true;
        ownsGenerationSlot = true;
        // Launch headless browser
        browser = await puppeteer_1.default.launch({
            headless: true,
            ...(process.env.PUPPETEER_EXECUTABLE_PATH ? { executablePath: process.env.PUPPETEER_EXECUTABLE_PATH } : {}),
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--disable-gpu',
            ]
        });
        const page = await browser.newPage();
        // PDF input is untrusted HTML: never run its scripts or fetch arbitrary URLs.
        await page.setJavaScriptEnabled(false);
        await page.setRequestInterception(true);
        page.on('request', request => {
            let allowed = request.url().startsWith('data:');
            try {
                const url = new URL(request.url());
                allowed || (allowed = url.protocol === 'https:' && ['www.mynext9to5.com', 'mynext9to5.com'].includes(url.hostname) && !url.username && !url.password && (!url.port || url.port === '443') && url.pathname.startsWith('/assets/'));
            }
            catch { }
            if (allowed)
                void request.continue();
            else
                void request.abort();
        });
        page.setDefaultTimeout(15000);
        page.setDefaultNavigationTimeout(15000);
        // Set A4 viewport at 96 DPI
        await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 1 });
        // Set page content and wait for it to load
        await page.setContent(html, { waitUntil: 'load', timeout: 15000 });
        // Wait for all web fonts to be fully loaded before generating PDF
        await page.evaluate(async () => {
            await document.fonts.ready;
            const container = document.getElementById('cv-preview-container');
            if (!container)
                return;
            const pageHeightPx = 297 * 3.779527559;
            const breakables = container.querySelectorAll('.cv-page-breakable');
            // Reset all margins first to measure natural layout
            breakables.forEach(el => {
                const htmlEl = el;
                htmlEl.style.marginTop = '';
                const parent = htmlEl.parentElement;
                const grandparent = parent?.parentElement;
                if (parent && grandparent && htmlEl === parent.firstElementChild) {
                    grandparent.style.marginTop = '';
                }
            });
            // Measure and apply sequentially
            breakables.forEach(el => {
                const htmlEl = el;
                const parent = htmlEl.parentElement;
                const grandparent = parent?.parentElement;
                const isFirst = !!(parent && grandparent && htmlEl === parent.firstElementChild);
                const targetEl = (isFirst ? grandparent : htmlEl);
                const containerRect = container.getBoundingClientRect();
                const targetRect = targetEl.getBoundingClientRect();
                const elRect = htmlEl.getBoundingClientRect();
                // Calculate absolute coordinates relative to the container
                const startY = targetRect.top - containerRect.top;
                const endY = elRect.bottom - containerRect.top;
                const blockHeight = endY - startY;
                const startPage = Math.floor(startY / pageHeightPx);
                // Define safe margins (approx height of 1 h2 tag + spacing)
                const MARGIN_BOTTOM = 40;
                const MARGIN_TOP = 40;
                // The safe bottom limit for the page this item starts on
                const pageBottomThreshold = (startPage + 1) * pageHeightPx - MARGIN_BOTTOM;
                // If it ends below the safe threshold, and it's small enough to fit on a single page
                if (endY > pageBottomThreshold && blockHeight < (pageHeightPx - MARGIN_TOP - MARGIN_BOTTOM)) {
                    // Push it so it starts exactly below the top margin of the next page
                    const targetY = (startPage + 1) * pageHeightPx + MARGIN_TOP;
                    const pushAmount = targetY - startY;
                    targetEl.style.marginTop = `${pushAmount}px`;
                }
            });
        });
        // Generate PDF buffer
        const pdfBuffer = await page.pdf({
            format: 'A4',
            printBackground: true,
            margin: {
                top: '0px',
                bottom: '0px',
                left: '0px',
                right: '0px'
            }
        });
        // Convert Uint8Array to Node Buffer so Express sends it as raw binary rather than JSON
        const binaryBuffer = Buffer.from(pdfBuffer);
        // Send binary response
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'attachment; filename=cv.pdf');
        res.send(binaryBuffer);
    }
    catch (error) {
        console.error('PDF generation failed');
        res.status(500).json({ message: 'PDF generation failed. Please retry shortly; your CV is unchanged.' });
    }
    finally {
        if (browser) {
            await browser.close().catch((closeError) => {
                console.error('Error closing PDF browser:', closeError);
            });
        }
        if (ownsGenerationSlot) {
            pdfGenerationInProgress = false;
        }
    }
};
exports.generatePDFController = generatePDFController;
