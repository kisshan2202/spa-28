/**
 * GitHub Pages preview: runs the real booking and admin API (server/spa.ts) inside the browser.
 * Calls the pages make to /api/... are answered here, and everything is saved in this
 * browser only. No WhatsApp messages are sent and photos can't be uploaded.
 *
 * Built into public/assets/demo.js by `npm run build:demo`. The pages load it only on
 * *.github.io, or after opening a page once with ?demo=1 (?demo=0 turns it off again).
 */

import { STOCK_SERVICE_IMAGES, spaRoutes, stockMedia } from '../server/spa';
import { localStore, resetLocalStore } from './store';

const router = spaRoutes(localStore);

// Bring previews saved by an earlier version up to date.
try {
  const key = 'spa-demo:spa_settings';
  const saved = JSON.parse(localStorage.getItem(key) || '{}');
  const content = saved.content;
  let changed = false;
  if (content?.business?.name === 'Healing Hands') {
    content.business.name = 'Spa 28';
    for (const s of content.salons || []) if (s.name === 'Main salon') s.name = 'Spa 28';
    changed = true;
  }
  // Previews saved before the starter photos existed: add them, keeping anything added since.
  if (content && Array.isArray(content.media) && !localStorage.getItem('spa-demo-stock') && !content.media.some((m: any) => String(m.file).startsWith('stock-'))) {
    content.media = [...stockMedia(), ...content.media];
    for (const s of content.services || []) if (!s.image && STOCK_SERVICE_IMAGES[s.name]) s.image = STOCK_SERVICE_IMAGES[s.name];
    changed = true;
  }
  // Emerald & Champagne became the default after Sand & Clay: switch earlier previews over once.
  if (content && content.theme === 'sand' && !localStorage.getItem('spa-demo-emerald')) {
    content.theme = 'emerald';
    changed = true;
  }
  localStorage.setItem('spa-demo-emerald', '1');
  if (changed) localStorage.setItem(key, JSON.stringify(saved));
  localStorage.setItem('spa-demo-stock', '1'); // add the starter photos once, never again
} catch {
  /* nothing saved yet */
}
const realFetch = window.fetch.bind(window);

const NO_SERVER = {
  '/admin/notify': 'This is a preview without a server, so WhatsApp alerts can be set up once the website runs on a server.',
  '/admin/notify/test': 'This is a preview without a server, so no WhatsApp message can be sent.',
} as Record<string, string>;

function answer(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

async function dispatch(method: string, path: string, query: Record<string, string>, body: unknown): Promise<Response> {
  if (NO_SERVER[path] && method !== 'GET') return answer(400, { error: NO_SERVER[path] });
  return new Promise((resolve) => {
    let status = 200;
    const res: any = {
      status(code: number) {
        status = code;
        return res;
      },
      set: () => res,
      type: () => res,
      json: (data: unknown) => resolve(answer(status, data)),
      send: (data: unknown) => resolve(answer(status, data)),
      end: () => resolve(new Response(null, { status })),
    };
    const req = { method, path, query, params: {} as Record<string, string>, body, ip: 'browser', headers: {} };
    router(req, res, (err?: unknown) => {
      if (err) console.error('[preview]', err);
      resolve(answer(err ? 500 : 404, { error: err ? 'Something went wrong in the preview.' : 'Not found' }));
    });
  });
}

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(raw, location.href);
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init);
  const path = url.pathname.slice(4);
  let body: unknown = undefined;
  if (typeof init?.body === 'string') {
    try {
      body = JSON.parse(init.body);
    } catch {
      body = undefined;
    }
  }
  return dispatch((init?.method || 'GET').toUpperCase(), path, Object.fromEntries(url.searchParams), body);
};

(window as any).SPA_DEMO = { reset: resetLocalStore };

// Make it clear this is a preview.
document.addEventListener('DOMContentLoaded', () => {
  if (window.top !== window) return; // theme previews inside the admin page
  const loginForm = document.querySelector('[data-login-form] [data-login-msg]');
  if (loginForm) {
    const hint = document.createElement('p');
    hint.className = 'msg';
    hint.textContent = 'Preview: type any password.';
    loginForm.before(hint);
    return; // the admin page shows its own banner once logged in
  }
  const note = document.createElement('div');
  note.setAttribute('role', 'note');
  note.style.cssText = 'padding:7px 14px;background:#2b2b2b;color:#fff;font:13px/1.4 system-ui,sans-serif;text-align:center';
  note.textContent = 'Preview: bookings made here are not real, and nothing is sent to the therapist.';
  document.body.prepend(note);
});
