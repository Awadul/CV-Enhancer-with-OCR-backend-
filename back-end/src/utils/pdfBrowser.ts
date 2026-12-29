import puppeteer from 'puppeteer';
import { reportError } from './errorReports';

// The first start after the machine has been idle can take longer than Puppeteer's 30 second default,
// because the browser's files have to be read from disk and scanned again.
const START_TIMEOUT_MS = 90_000;

export const launchPdfBrowser = () => puppeteer.launch({
  headless: true,
  timeout: START_TIMEOUT_MS,
  ...(process.env.PUPPETEER_EXECUTABLE_PATH ? { executablePath: process.env.PUPPETEER_EXECUTABLE_PATH } : {}),
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
});

/** Starts and closes the browser once, so the first export does not pay for the slow start. */
export async function warmUpPdfBrowser(launch: () => Promise<{ close(): Promise<void> }> = launchPdfBrowser): Promise<boolean> {
  try {
    await (await launch()).close();
    return true;
  } catch (error) {
    reportError('The PDF browser could not start, so exports will fail', error);
    return false;
  }
}
