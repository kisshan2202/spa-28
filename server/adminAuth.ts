/**
 * Admin login: one shared password (ADMIN_PASSWORD), a signed session cookie,
 * and a simple in-memory limit on wrong-password attempts.
 */

import crypto from 'crypto';
import type { Request, Response, NextFunction, Router } from 'express';
import express from 'express';

const SESSION_HOURS = 8;

// Wrong-password limits
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS_PER_IP = 5;
const MAX_FAILS_GLOBAL = 50;

let cachedSecret: string | null = null;
function sessionSecret(): string {
  if (process.env.ADMIN_SESSION_SECRET) return process.env.ADMIN_SESSION_SECRET;
  if (!cachedSecret) {
    cachedSecret = crypto.randomBytes(32).toString('hex');
    console.warn(
      '[admin] ADMIN_SESSION_SECRET is not set. Using a random secret, so admin sessions end whenever the server restarts.'
    );
  }
  return cachedSecret;
}

function sign(payload: string): string {
  return crypto.createHmac('sha256', sessionSecret()).update(payload).digest('base64url');
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [rawKey, ...rest] = part.trim().split('=');
    if (rawKey === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

function isHttps(req: Request): boolean {
  return req.secure || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

export interface AdminAuthOptions {
  /** Cookie that holds the session. */
  cookieName: string;
  /** Environment variable that holds the password. Read on every request. */
  passwordEnv: string;
  /** Which admin area a session is for, so a session signed for another app with the same secret doesn't work here. */
  audience?: string;
}

export interface AdminAuth {
  isConfigured(): boolean;
  isAdminRequest(req: Request): boolean;
  /** Login/logout/session routes. Mount before requireAdmin. */
  routes(): Router;
  requireAdmin(req: Request, res: Response, next: NextFunction): void;
}

/** One shared password, a signed session cookie, and a simple in-memory limit on wrong attempts. */
export function createAdminAuth({ cookieName, passwordEnv, audience }: AdminAuthOptions): AdminAuth {
  const password = () => process.env[passwordEnv] || '';
  const isConfigured = () => password().length > 0;
  const notSetUp = `Admin access is not set up on this server (${passwordEnv} is missing).`;

  function createToken(): string {
    const claims: Record<string, unknown> = { exp: Date.now() + SESSION_HOURS * 3600 * 1000 };
    if (audience) claims.aud = audience;
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
    return `${payload}.${sign(payload)}`;
  }

  function verifyToken(token: string | undefined): boolean {
    if (!token) return false;
    const [payload, signature] = token.split('.');
    if (!payload || !signature) return false;

    const expected = Buffer.from(sign(payload));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return false;

    try {
      const { exp, aud } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      return typeof exp === 'number' && exp > Date.now() && aud === audience;
    } catch {
      return false;
    }
  }

  function passwordMatches(candidate: unknown): boolean {
    if (typeof candidate !== 'string' || !isConfigured()) return false;
    // Hash both sides so the comparison is constant-time regardless of length.
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(password()).digest();
    return crypto.timingSafeEqual(a, b);
  }

  function setSessionCookie(req: Request, res: Response, value: string, maxAgeSeconds: number) {
    const parts = [
      `${cookieName}=${encodeURIComponent(value)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Strict',
      `Max-Age=${maxAgeSeconds}`,
    ];
    if (isHttps(req)) parts.push('Secure');
    res.setHeader('Set-Cookie', parts.join('; '));
  }

  const failsByIp = new Map<string, number[]>();
  let globalFails: number[] = [];

  function recentOnly(times: number[]): number[] {
    const cutoff = Date.now() - FAIL_WINDOW_MS;
    return times.filter((t) => t > cutoff);
  }

  function isLockedOut(ip: string): boolean {
    globalFails = recentOnly(globalFails);
    const mine = recentOnly(failsByIp.get(ip) || []);
    failsByIp.set(ip, mine);
    return mine.length >= MAX_FAILS_PER_IP || globalFails.length >= MAX_FAILS_GLOBAL;
  }

  function recordFailure(ip: string) {
    const mine = recentOnly(failsByIp.get(ip) || []);
    mine.push(Date.now());
    failsByIp.set(ip, mine);
    globalFails.push(Date.now());
  }

  const isAdminRequest = (req: Request) => verifyToken(readCookie(req, cookieName));

  return {
    isConfigured,
    isAdminRequest,
    routes() {
      const router = express.Router();

      router.get('/session', (req, res) => {
        res.json({ configured: isConfigured(), authenticated: isAdminRequest(req) });
      });

      router.post('/login', (req, res) => {
        if (!isConfigured()) return res.status(503).json({ error: notSetUp });
        const ip = req.ip || 'unknown';
        if (isLockedOut(ip)) {
          return res.status(429).json({ error: 'Too many wrong attempts. Please wait 15 minutes and try again.' });
        }
        if (!passwordMatches(req.body?.password)) {
          recordFailure(ip);
          return res.status(401).json({ error: 'Incorrect password.' });
        }
        failsByIp.delete(ip);
        setSessionCookie(req, res, createToken(), SESSION_HOURS * 3600);
        res.json({ authenticated: true });
      });

      router.post('/logout', (req, res) => {
        setSessionCookie(req, res, '', 0);
        res.json({ authenticated: false });
      });

      return router;
    },
    requireAdmin(req, res, next) {
      if (!isConfigured()) {
        res.status(503).json({ error: notSetUp });
        return;
      }
      if (!isAdminRequest(req)) {
        res.status(401).json({ error: 'Please log in as admin.' });
        return;
      }
      next();
    },
  };
}
