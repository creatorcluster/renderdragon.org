import { isAllowedOrigin } from '../cors.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function getHeader(request, name) {
  const headers = request?.headers;
  if (!headers) return null;
  if (typeof headers.get === 'function') return headers.get(name);
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) return Array.isArray(value) ? value[0] : value;
  }
  return null;
}

export function getRequestUrl(request) {
  const host = getHeader(request, 'host') || 'localhost';
  return new URL(request.url || `http://${host}/`, `http://${host}`);
}

// Only the platform-provided address is trusted; Forwarded/X-Forwarded-For can
// be supplied by the caller. server.js populates x-vercel-ip from req.ip locally.
export function getClientIp(request) {
  const value = getHeader(request, 'x-vercel-ip');
  return value ? String(value).trim() : null;
}

export function corsHeaders(request, methods = 'POST, OPTIONS', allowedHeaders = 'Content-Type, Authorization') {
  const origin = getHeader(request, 'origin');
  const headers = {
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': allowedHeaders,
    Vary: 'Origin',
  };
  if (origin && isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

export function jsonResponse(request, body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(request),
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
}

export async function readJsonBody(request, maxBytes = 8192) {
  let text = '';

  if (typeof request.text === 'function') {
    text = await request.text();
  } else if (typeof request.body === 'string' || Buffer.isBuffer(request.body) || request.body instanceof Uint8Array) {
    text = Buffer.from(request.body).toString('utf8');
  } else if (request.body && typeof request.body === 'object' && typeof request.body.getReader !== 'function' && !request[Symbol.asyncIterator]) {
    text = JSON.stringify(request.body);
  } else if (request[Symbol.asyncIterator]) {
    const chunks = [];
    let total = 0;
    for await (const chunk of request) {
      const buffer = Buffer.from(chunk);
      total += buffer.length;
      if (total > maxBytes) throw new HttpError(413, 'Request body is too large');
      chunks.push(buffer);
    }
    text = Buffer.concat(chunks).toString('utf8');
  }

  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    throw new HttpError(413, 'Request body is too large');
  }
  if (!text.trim()) return {};

  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Invalid JSON request');
  }
}
