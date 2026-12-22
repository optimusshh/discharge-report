import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import {
  claimAdminPassword,
  getAuthStatus,
  verifyAdminLogin,
  verifyAnyBearerRequest,
} from './_auth.js';
import {
  ALLOWED_SPECIALTIES,
  MAX_AUDIO_BYTES,
  generateClinicalSummary,
  sanitizeHospitalDetails,
  sanitizePatientDetails,
  type SummaryResult,
} from './_clinical.js';
import {
  addHistoryItem,
  deleteHistoryItem,
  listHistory,
  updateHistoryItem,
} from './_store.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_BYTES,
    fields: 20,
    fieldSize: 512 * 1024, // Allows hospitalDetails with base64 logo + clinical notes
  },
});

async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const session = await verifyAnyBearerRequest(req);
  if (!session) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  res.locals.authProvider = session.authProvider;
  res.locals.username = session.username;
  res.locals.uid = session.uid;
  next();
}

export function createApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/auth/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getAuthStatus(req));
  });

  app.post('/api/auth/setup', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { status, body } = claimAdminPassword(req.body?.password);
    res.status(status).json(body);
  });

  app.post('/api/auth/login', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { status, body } = verifyAdminLogin(
      req.body?.username,
      req.body?.password
    );
    res.status(status).json(body);
  });

  app.get('/api/history', requireAuth, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (res.locals.authProvider !== 'admin') {
      res.status(403).json({
        error: 'Cloud history is accessed directly from your Google account.',
      });
      return;
    }
    res.json({ items: listHistory() });
  });

  app.delete('/api/history/:id', requireAuth, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (res.locals.authProvider !== 'admin') {
      res.status(403).json({
        error: 'Cloud history is managed directly from your Google account.',
      });
      return;
    }
    const id = String(req.params.id || '');
    if (!/^[0-9a-f-]{8,64}$/i.test(id)) {
      res.status(400).json({ error: 'Invalid history entry ID.' });
      return;
    }
    const removed = deleteHistoryItem(id);
    if (!removed) {
      res.status(404).json({ error: 'History entry not found.' });
      return;
    }
    res.json({ deleted: true, id });
  });

  app.post(
    '/api/generate-summary',
    requireAuth,
    (req: Request, res: Response, next: NextFunction) => {
      const contentType = req.headers['content-type'] || '';
      if (contentType.includes('multipart/form-data')) {
        upload.single('audio')(req, res, (err: unknown) => {
          if (err instanceof multer.MulterError) {
            if (err.code === 'LIMIT_FILE_SIZE') {
              res.status(413).json({
                error:
                  'Audio file is too large. Please upload a recording under 20 MB.',
              });
              return;
            }
            if (err.code === 'LIMIT_FIELD_VALUE') {
              res.status(413).json({
                error:
                  'Hospital logo or clinical notes are too large. Please use a smaller logo image.',
              });
              return;
            }
            console.error('Multer upload error:', err.code, err.field);
            res.status(400).json({
              error: `Unable to read uploaded audio file (${err.code}).`,
            });
            return;
          }
          if (err) {
            console.error('Unexpected upload error:', err);
            res.status(400).json({ error: 'Invalid upload request.' });
            return;
          }
          next();
        });
      } else {
        next();
      }
    },
    async (req: Request, res: Response) => {
      const hospitalDetails = sanitizeHospitalDetails(req.body?.hospitalDetails);
      const patientDetails = sanitizePatientDetails(req.body?.patientDetails);

      const { status, body } = await generateClinicalSummary({
        rawSpecialty: req.body?.specialty,
        rawNotes: req.body?.notes,
        rawMode: req.body?.mode,
        hospitalDetails,
        patientDetails,
        audioFile: req.file,
      });

      res.setHeader('Cache-Control', 'no-store');

      if (status === 200 && !('error' in body)) {
        // Google/Firebase users store summaries exclusively in their own Firestore space
        if (res.locals.authProvider === 'firebase') {
          res.status(200).json(body);
          return;
        }

        const rawSpecialty =
          typeof req.body?.specialty === 'string'
            ? req.body.specialty.trim()
            : 'General Medicine';
        const specialty = ALLOWED_SPECIALTIES.has(rawSpecialty)
          ? rawSpecialty
          : 'General Medicine';
        const rawHistoryId =
          typeof req.body?.historyId === 'string' ? req.body.historyId.trim() : '';
        const mode =
          typeof req.body?.mode === 'string' ? req.body.mode.trim() : 'initial';
        const createdBy = String(res.locals.username || 'admin');

        const saved =
          mode === 'regenerate' && /^[0-9a-f-]{8,64}$/i.test(rawHistoryId)
            ? updateHistoryItem(rawHistoryId, {
                specialty,
                hospitalDetails,
                patientDetails,
                result: body as SummaryResult,
              }) ??
              addHistoryItem({
                specialty,
                createdBy,
                hospitalDetails,
                patientDetails,
                result: body as SummaryResult,
              })
            : addHistoryItem({
                specialty,
                createdBy,
                hospitalDetails,
                patientDetails,
                result: body as SummaryResult,
              });

        res.status(200).json({
          ...body,
          historyItem: saved,
        });
        return;
      }

      res.status(status).json(body);
    }
  );

  // Ensure API errors always return JSON (never Express HTML pages)
  app.use(
    (err: unknown, req: Request, res: Response, next: NextFunction) => {
      if (!req.path.startsWith('/api/')) {
        next(err);
        return;
      }
      console.error('Unhandled API error:', err);
      res.setHeader('Cache-Control', 'no-store');
      res.status(500).json({
        error: 'An unexpected server error occurred. Please try again.',
      });
    }
  );

  return app;
}
