/**
 * Spa website server: the public site and admin page (public/), the booking and admin API
 * (/api, see server/spa.ts), and photos and videos (/media).
 */

import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import { isAdminConfigured, isMediaOnGithub, mediaRoute, spaRoutes } from './server/spa';
import { DataStore, openDataStore } from './server/storage';

dotenv.config();

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const PUBLIC_DIR = path.join(process.cwd(), 'public');

app.disable('x-powered-by');

// Behind a proxy (Cloud Run, nginx, Cloudflare) the visitor's real IP is in X-Forwarded-For.
// The login and booking limits count per IP, so trust one proxy hop on Cloud Run by default.
const trustProxy = process.env.TRUST_PROXY || (process.env.K_SERVICE ? '1' : '');
if (trustProxy) app.set('trust proxy', /^\d+$/.test(trustProxy) ? parseInt(trustProxy, 10) : trustProxy);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN'); // the admin's theme previews frame the site itself
  next();
});

// Small JSON bodies, except the routes that read their own larger bodies (photo uploads and the photo list).
const smallJson = express.json({ limit: '100kb' });
const OWN_BODY_ROUTES = new Set(['/api/admin/media', '/api/admin/media/upload']);
app.use((req, res, next) => (OWN_BODY_ROUTES.has(req.path) ? next() : smallJson(req, res, next)));

// Opened in start(), before the server takes requests.
let store: DataStore;

app.use('/api', spaRoutes(() => store));
app.get('/media/:file', mediaRoute(() => store));
app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));
app.use((req, res) => res.status(404).type('text/plain').send('Page not found.'));

async function start() {
  store = await openDataStore();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Spa website on port ${PORT} (storage: ${store.kind})`);
    console.log(`[spa] Admin login: ${isAdminConfigured() ? 'on' : 'off (ADMIN_PASSWORD not set)'}`);
    console.log(`[spa] Photos and videos saved to ${isMediaOnGithub() ? 'GitHub' : 'local files (no MEDIA_GITHUB_TOKEN)'}`);
  });
}

start().catch((err) => {
  console.error('CRITICAL: Server failed to start:', err);
  process.exit(1);
});
