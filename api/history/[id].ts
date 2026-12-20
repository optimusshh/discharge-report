import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyBearerRequest } from '../_auth.js';
import { deleteHistoryItem } from '../_store.js';

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default function handler(
  req: IncomingMessage & { query?: { id?: string | string[] } },
  res: ServerResponse
) {
  const session = verifyBearerRequest(req);
  if (!session) {
    sendJson(res, 401, { error: 'Authentication required.' });
    return;
  }

  if (req.method !== 'DELETE') {
    res.setHeader('Allow', 'DELETE');
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const rawId = req.query?.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!id || typeof id !== 'string' || !/^[0-9a-f-]{8,64}$/i.test(id)) {
    sendJson(res, 400, { error: 'Invalid history entry ID.' });
    return;
  }

  const removed = deleteHistoryItem(id);
  if (!removed) {
    sendJson(res, 404, { error: 'History entry not found.' });
    return;
  }

  sendJson(res, 200, { deleted: true, id });
}
