/** Preview login: any password works, and the "session" is a flag in this browser tab. */

import express from 'express';

const KEY = 'spa-demo-admin';
const loggedIn = () => sessionStorage.getItem(KEY) === '1';

export function createAdminAuth(_options: unknown) {
  return {
    isConfigured: () => true,
    isAdminRequest: () => loggedIn(),
    routes() {
      const router = express.Router();
      router.get('/session', (_req: any, res: any) => res.json({ configured: true, authenticated: loggedIn() }));
      router.post('/login', (req: any, res: any) => {
        if (typeof req.body?.password !== 'string' || !req.body.password) return res.status(401).json({ error: 'Type any password.' });
        sessionStorage.setItem(KEY, '1');
        res.json({ authenticated: true });
      });
      router.post('/logout', (_req: any, res: any) => {
        sessionStorage.removeItem(KEY);
        res.json({ authenticated: false });
      });
      return router;
    },
    requireAdmin(_req: any, res: any, next: () => void) {
      if (!loggedIn()) return res.status(401).json({ error: 'Please log in as admin.' });
      next();
    },
  };
}
