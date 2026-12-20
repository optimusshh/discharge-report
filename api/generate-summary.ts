import type { IncomingMessage, ServerResponse } from 'node:http';
import multer from 'multer';
import { verifyBearerRequest } from './_auth.js';
import {
  ALLOWED_SPECIALTIES,
  MAX_AUDIO_BYTES,
  generateClinicalSummary,
  readJsonBody,
  type SummaryResult,
} from './_clinical.js';
import { addHistoryItem, updateHistoryItem } from './_store.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_BYTES,
    fields: 10,
    fieldSize: 100 * 1024,
  },
});

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

function runMulterSingle(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  return new Promise((resolve, reject) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    upload.single('audio')(req as any, res as any, (err: unknown) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

export default async function handler(
  req: IncomingMessage & {
    body?: Record<string, unknown>;
    file?: { buffer: Buffer; mimetype: string; originalname: string };
  },
  res: ServerResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const session = verifyBearerRequest(req);
  if (!session) {
    sendJson(res, 401, { error: 'Please sign in to generate summaries.' });
    return;
  }

  try {
    const contentType = String(req.headers['content-type'] || '');
    let fields: Record<string, unknown> = {};
    let audioFile:
      | { buffer: Buffer; mimetype: string; originalname: string }
      | undefined;

    if (contentType.includes('multipart/form-data')) {
      try {
        await runMulterSingle(req, res);
      } catch (err: unknown) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          sendJson(res, 413, {
            error:
              'Audio file is too large. Please upload a recording under 20 MB.',
          });
          return;
        }
        sendJson(res, 400, { error: 'Unable to read uploaded audio file.' });
        return;
      }
      fields = (req.body as Record<string, unknown>) || {};
      audioFile = req.file;
    } else if (req.body && typeof req.body === 'object') {
      fields = req.body;
    } else {
      try {
        fields = await readJsonBody(req);
      } catch (err: unknown) {
        if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
          sendJson(res, 413, { error: 'Request payload is too large.' });
          return;
        }
        sendJson(res, 400, { error: 'Invalid JSON request body.' });
        return;
      }
    }

    const { status, body } = await generateClinicalSummary({
      rawSpecialty: fields.specialty,
      rawNotes: fields.notes,
      rawMode: fields.mode,
      audioFile,
    });

    if (status === 200 && !('error' in body)) {
      const rawSpecialty =
        typeof fields.specialty === 'string'
          ? fields.specialty.trim()
          : 'General Medicine';
      const specialty = ALLOWED_SPECIALTIES.has(rawSpecialty)
        ? rawSpecialty
        : 'General Medicine';
      const rawHistoryId =
        typeof fields.historyId === 'string' ? fields.historyId.trim() : '';
      const mode = typeof fields.mode === 'string' ? fields.mode.trim() : 'initial';

      const saved =
        mode === 'regenerate' && /^[0-9a-f-]{8,64}$/i.test(rawHistoryId)
          ? updateHistoryItem(rawHistoryId, {
              specialty,
              result: body as SummaryResult,
            }) ??
            addHistoryItem({
              specialty,
              createdBy: session.username,
              result: body as SummaryResult,
            })
          : addHistoryItem({
              specialty,
              createdBy: session.username,
              result: body as SummaryResult,
            });

      sendJson(res, 200, {
        ...body,
        historyItem: saved,
      });
      return;
    }

    sendJson(res, status, body);
  } catch (err: unknown) {
    console.error('Vercel generate-summary handler error:', err);
    sendJson(res, 500, {
      error: 'Unexpected server error. Please try again.',
    });
  }
}
