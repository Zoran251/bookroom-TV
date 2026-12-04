import { handleAdminEventRequest } from '../lib/adminEvent.js';

async function readRequestBody(req) {
  if (req.body !== undefined && req.body !== null) {
    return req.body;
  }

  if (typeof req[Symbol.asyncIterator] !== 'function') {
    return {};
  }

  const chunks = [];
  let totalBytes = 0;
  const maxBytes = 256 * 1024;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      return null;
    }
    chunks.push(buf);
  }

  if (chunks.length === 0) return {};
  return Buffer.concat(chunks).toString('utf8');
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const rawBody = await readRequestBody(req);
  if (rawBody === null) {
    return res.status(413).json({ ok: false, error: 'Zahtjev je prevelik.' });
  }

  const authHeader = typeof req.headers?.authorization === 'string' ? req.headers.authorization : '';
  const result = await handleAdminEventRequest(rawBody, authHeader);
  return res.status(result.status).json(result.body);
}
