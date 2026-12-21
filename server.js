import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import { Readable } from 'stream';
import { handler as infoHandler } from './api/info.js';
import { handler as downloadHandler } from './api/download.js';
import { handler as downloadThumbnailHandler } from './api/downloadThumbnail.js';
import { handler as generateTitlesHandler } from './api/generateTitles.js';
import { handler as deleteAccountHandler } from './api/deleteAccount.js';
import { handler as avatarHandler } from './api/avatar.js';
import { handler as looneyCheckHandler } from './api/looney-check.js';
import { handler as musicLinkHandler } from './api/music-link.js';
import { handler as trackHandler } from './api/track.js';
import { handler as statsHandler } from './api/stats.js';
import { handler as uptimeHandler } from './api/uptime.js';
import { handler as oauthConsentHandler } from './api/oauth-consent.js';
import { isAllowedOrigin } from './api/cors.js';
import { createRouteHandler } from 'uploadthing/express';
import { uploadRouter } from './src/integrations/uploadthing/router.js';

// Match Vite's precedence: .env.local overrides .env.
dotenv.config({ path: ['.env.local', '.env'] });

const app = express();
const port = 3000;

app.use(cors({
  origin: function (origin, callback) {
    // allow requests with no origin (like mobile apps or curl requests)
    if (!origin) return callback(null, true);
    if (!isAllowedOrigin(origin)) {
      const msg = 'The CORS policy for this site does not allow access from the specified Origin.';
      return callback(new Error(msg), false);
    }
    return callback(null, true);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Looney-Browser-Id', 'X-Looney-Job-Token']
}));
app.use(express.json());

const createAdapter = (handler) => (req, res) => {
  const vercelReq = {
    method: req.method,
    headers: {
      ...req.headers,
      'x-vercel-ip': req.ip || req.socket.remoteAddress || '',
    },
    body: req.body,
    url: `http://${req.headers.host}${req.originalUrl}`,
  };

  handler(vercelReq).then(response => {
    if (!response) {
      if (!res.headersSent) {
        res.status(500).send("Handler returned no response.");
      }
      return;
    }

    res.status(response.status);
    response.headers.forEach((value, key) => {
      res.setHeader(key, value);
    });

    if (response.body) {
      Readable.fromWeb(response.body).pipe(res);
    } else {
      res.end();
    }
  }).catch(error => {
    console.error("Handler error:", error);
    if (!res.headersSent) {
      res.status(500).json({ message: 'Internal Server Error' });
    }
  });
};

app.all('/api/info', createAdapter(infoHandler));
app.all('/api/download', createAdapter(downloadHandler));
app.all('/api/downloadThumbnail', createAdapter(downloadThumbnailHandler));
app.all('/api/generateTitles', createAdapter(generateTitlesHandler));
app.all('/api/deleteAccount', createAdapter(deleteAccountHandler));
app.all('/api/avatar', createAdapter(avatarHandler));
app.all('/api/looney-check', createAdapter(looneyCheckHandler));
app.all('/api/music-link', createAdapter(musicLinkHandler));
app.all('/api/track', createAdapter(trackHandler));
app.all('/api/stats', createAdapter(statsHandler));
app.all('/api/uptime', createAdapter(uptimeHandler));
app.all('/api/oauth-consent', createAdapter(oauthConsentHandler));
// UploadThing route
app.use(
  '/api/uploadthing',
  createRouteHandler({
    router: uploadRouter,
    // Explicitly pass token from env per UploadThing v7 docs
    config: {
      token: process.env.UPLOADTHING_TOKEN,
    },
  })
);

app.listen(port, '127.0.0.1', () => {
  console.log(`[server]: Server is running at http://127.0.0.1:${port}`);
});
