import 'dotenv/config';
import express from 'express';
import path from 'path';
import cors from 'cors';
import fileRoutes from './routes/fileRoutes';
import stripeRoutes from './routes/stripeRoutes';
import trustRoutes from './routes/trustRoutes';
import healthRoutes from './routes/healthRoutes';
import { deleteAllFilesInUploads, scheduleDailyUploadsCleanup } from './utils/fileCleanup';
import { warmUpPdfBrowser } from './utils/pdfBrowser';
import errorRoutes from './routes/errorRoutes';
import { handleUncaught, reportError, startErrorLog, trackErrors } from './utils/errorReports';

startErrorLog();
// Records a crash before Node stops the process. It does not keep a broken server running.
process.on('uncaughtExceptionMonitor', error => reportError('The server crashed', error));

const app = express();
const PORT = parseInt(process.env.PORT || '7000', 10);
const proxyHops = Number(process.env.TRUST_PROXY_HOPS || '0');
if (!Number.isInteger(proxyHops) || proxyHops < 0 || proxyHops > 5) throw new Error('TRUST_PROXY_HOPS must be an integer from 0 to 5.');
if (proxyHops > 0) app.set('trust proxy', proxyHops);

app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

app.use(trackErrors);

app.use(cors({ origin: ['https://mynext9to5.com', 'https://www.mynext9to5.com', 'http://localhost:5173', 'http://localhost:3001'] }));

// Raw body parser for Stripe webhooks (MUST come before express.json)
app.use('/api/stripe/webhook', express.raw({ type: 'application/json' }));
app.use('/stripe/webhook', express.raw({ type: 'application/json' }));

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ limit: '5mb', extended: true }));

app.use(express.static(path.join(__dirname, '../public')));

app.use('/api', healthRoutes);
app.use('/api', errorRoutes);
app.use('/api', fileRoutes);
app.use('/api', stripeRoutes);
app.use('/api', trustRoutes);
app.use(trustRoutes);
app.use(fileRoutes);
app.use(stripeRoutes);

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

app.use(handleUncaught);

// Initialize database and start server
const startServer = async () => {
  try {
    // Cleanup uploads immediately on server start
    deleteAllFilesInUploads()
      .then(() => console.log('[uploads-cleanup] Startup cleanup completed'))
      .catch((err) => reportError('[uploads-cleanup] Startup cleanup failed', err));

    // Schedule daily cleanup
    scheduleDailyUploadsCleanup();

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`🚀 Server running on port ${PORT}`);
      // A small host needs its memory for requests, so only local servers start the browser early.
      if (!process.env.RENDER && process.env.NODE_ENV !== 'production') void warmUpPdfBrowser();
    });
  } catch (error) {
    reportError('The server could not start', error);
    process.exit(1);
  }
};

startServer();
