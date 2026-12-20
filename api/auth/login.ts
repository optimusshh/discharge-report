import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyAdminLogin } from '../_auth.js';
import { readJsonBody } from '../_clinical.js';

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default async function handler(
  req: IncomingMessage & { body?: Record<string, unknown> },
  res: ServerResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  try {
    const body =
      req.body && typeof req.body === 'object'
        ? req.body
        : await readJsonBody(req, 16 * 1024);

    const { status, body: out } = verifyAdminLogin(body.username, body.password);
    sendJson(res, status, out);
  } catch {
    sendJson(res, 400, { error: 'Invalid request body.' });
  }
}
