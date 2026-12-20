import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyBearerRequest } from './_auth.js';
import { listHistory } from './_store.js';

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const session = verifyBearerRequest(req);
  if (!session) {
    sendJson(res, 401, { error: 'Please sign in to view shared history.' });
    return;
  }

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  sendJson(res, 200, { items: listHistory() });
}
