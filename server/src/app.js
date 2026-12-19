import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { getDbMode } from './db/index.js';
import { UNIVERSITY_GRADING_SCALE } from './services/gradeEngine.js';
import authRoutes from './routes/authRoutes.js';
import studentRoutes from './routes/studentRoutes.js';
import instructorRoutes from './routes/instructorRoutes.js';
import adminRoutes from './routes/adminRoutes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDistDir = path.resolve(__dirname, '../../client/dist');

export function createApp() {
  const app = express();

  // On Render the app sits behind one proxy; trusting it lets the login limiter see each
  // visitor's real address instead of treating everyone as the proxy.
  if (process.env.NODE_ENV === 'production' || process.env.TRUST_PROXY === '1') {
    app.set('trust proxy', 1);
  }

  const allowedOrigin = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim())
    : true;

  app.use(
    cors({
      origin: allowedOrigin,
      credentials: true
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'GradePulse REST API',
      db_driver: getDbMode(),
      grading_scale: UNIVERSITY_GRADING_SCALE,
      timestamp: new Date().toISOString()
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/student', studentRoutes);
  app.use('/api/instructor', instructorRoutes);
  app.use('/api/admin', adminRoutes);

  // Serve built Vite SPA automatically when client/dist exists (convenient for local preview / monolithic run)
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      return res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Centralized error handler with plain, direct error messages (WCAG / Section C clarity goal)
  app.use(errorHandler);

  return app;
}

/**
 * Centralized error handler with plain, direct messages (WCAG / Section C clarity goal).
 * Request problems (4xx, e.g. malformed JSON) keep their message; server faults (5xx) get a
 * generic message so database or internal details never reach the browser. Full detail is logged.
 */
export function errorHandler(err, _req, res, _next) {
  console.error('[API Error]', err);
  const status = Number(err.status || err.statusCode) || 500;
  if (status >= 400 && status < 500) {
    return res.status(status).json({
      error: status === 400 && err.type === 'entity.parse.failed'
        ? 'The request could not be read. Please try again.'
        : err.message || 'The request could not be completed.'
    });
  }
  return res.status(500).json({
    error: 'An unexpected server error occurred. Please try again.'
  });
}
