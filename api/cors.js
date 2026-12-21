export const allowedOrigins = new Set([
  'http://localhost:5173',
  'http://localhost:8080',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:8080',
  'http://127.0.0.1:3000',
  'https://renderdragon.org',
  'https://www.renderdragon.org',
  'https://api.codersoft.xyz',
  'https://assets.codersoft.xyz',
  'https://assets-api-worker.powernplant101-c6b.workers.dev',
]);

export const isAllowedOrigin = (origin) => {
  if (typeof origin !== 'string' || origin === 'null') return false;
  return allowedOrigins.has(origin);
};
