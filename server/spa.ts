/**
 * The spa's API: public site data, online booking, and the admin panel.
 *
 *   Public:  GET  /api/site            content, theme, treatments, salons, photos and videos
 *            GET  /api/availability    free times for a treatment at a salon
 *            POST /api/bookings        book a free time (then a WhatsApp alert goes to him)
 *   Admin:   /api/admin/*              needs the ADMIN_PASSWORD login
 *
 * Data lives in the DataStore (Firestore on Cloud Run): collection spa_settings
 * (content, schedule, private) and spa_days (one document per date with its bookings,
 * changed atomically so two people can't book the same time).
 *
 * Photos and videos are committed to this repository (public/media) with the server's
 * GitHub key, and served by the server from GitHub until the next deploy includes them.
 * Without a GitHub key they are kept in ./data/media (local development).
 */

import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createAdminAuth } from './adminAuth';
import type { DataStore } from './storage';
import {
  ACTIVE_STATUSES,
  Block,
  BookingRules,
  DayOverride,
  Period,
  Schedule,
  TIME_RE,
  addDays,
  availableTimes,
  daysBetween,
  fromMin,
  isRealDate,
  isValidTimezone,
  nowIn,
  toMin,
} from './slots';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export const THEMES = ['sand', 'forest', 'ocean', 'midnight', 'candle', 'emerald', 'plum', 'noir'] as const;
type Theme = (typeof THEMES)[number];

interface Service {
  id: string;
  name: string;
  duration: number; // minutes
  price: string;
  description: string;
  image: string; // media file name, or '' for the built-in illustration
  active: boolean;
}

interface Salon {
  id: string;
  name: string;
  address: string;
  phone: string;
  whatsapp: string;
  mapUrl: string;
}

interface MediaItem {
  id: string;
  kind: 'image' | 'video' | 'youtube';
  file: string; // for image/video: file name in media/
  sha: string; // GitHub blob, so the server can show it before the next deploy
  youtube: string; // for youtube: video ID
  caption: string;
  hero: boolean; // shown in the slideshow at the top
}

interface Business {
  name: string;
  tagline: string;
  headline: string;
  headlineAccent: string;
  intro: string;
  phone: string;
  whatsapp: string;
  email: string;
  facebook: string;
  instagram: string;
}

interface Content {
  theme: Theme;
  business: Business;
  services: Service[];
  salons: Salon[];
  media: MediaItem[];
  updatedAt: string;
}

interface PrivateSettings {
  notifyNumber: string;
  callmebotKey: string;
  /** Photos/videos uploaded to GitHub as blobs and not committed yet. */
  pendingUploads: Array<{ file: string; sha: string; at: number }>;
}

type BookingStatus = 'confirmed' | 'cancelled' | 'done' | 'no_show';
const STATUSES: BookingStatus[] = ['confirmed', 'cancelled', 'done', 'no_show'];

interface Booking {
  id: string;
  date: string;
  time: string;
  end: string;
  duration: number;
  serviceId: string;
  serviceName: string;
  price: string;
  salonId: string;
  salonName: string;
  name: string;
  phone: string;
  note: string;
  status: BookingStatus;
  createdAt: string;
  updatedAt: string;
  notify: 'sent' | 'failed' | 'off';
}

interface Day {
  date: string;
  bookings: Booking[];
}

const SETTINGS = 'spa_settings';
const DAYS = 'spa_days';

class SpaError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

/* ------------------------------------------------------------------ */
/* Defaults (he edits all of this in the admin panel)                  */
/* ------------------------------------------------------------------ */

const newId = (n = 8) => crypto.randomBytes(n).toString('base64url').replace(/[-_]/g, '').slice(0, n) || crypto.randomUUID().slice(0, n);

/**
 * Starter photos: free stock photos from Pexels (pexels.com, free to use, no credit needed),
 * in public/media. He replaces them with his own in the admin panel.
 */
const STOCK_PHOTOS: Array<[file: string, caption: string, hero: boolean]> = [
  ['stock-head-massage.jpg', 'Head and neck massage', true],
  ['stock-rose-on-back.jpg', 'Relaxation massage with warm oil', true],
  ['stock-hot-stones-top.jpg', 'Hot stone massage', true],
  ['stock-candlelit-room.jpg', 'A calm, candlelit treatment room', true],
  ['stock-herbal-compress.jpg', 'Warm herbal compress', true],
  ['stock-face-massage.jpg', 'Face and scalp massage', false],
  ['stock-cupping-close.jpg', 'Cupping therapy', false],
  ['stock-oil-and-rose.jpg', 'Warm aromatic oils', false],
  ['stock-candles.jpg', 'Quiet, candlelit rooms', false],
  ['stock-cupping-shoulder.jpg', 'Cupping on the shoulders', false],
  ['stock-oils.jpg', 'Natural oils and salts', false],
  ['stock-relaxation.jpg', 'Relaxation massage', false],
  ['stock-deep-tissue.jpg', 'Deep tissue massage', false],
  ['stock-hot-stones.jpg', 'Hot stones on the back', false],
  ['stock-sports-massage.jpg', 'Sports massage', false],
  ['stock-massage-cupping.jpg', 'Massage with cupping', false],
];

/** The starter photo list, with fresh IDs. */
export function stockMedia(): MediaItem[] {
  return STOCK_PHOTOS.map(([file, caption, hero]) => ({ id: newId(), kind: 'image', file, sha: '', youtube: '', caption, hero }));
}

/** Starter treatment pictures, by treatment name. */
export const STOCK_SERVICE_IMAGES: Record<string, string> = {
  'Relaxation massage': 'stock-relaxation.jpg',
  'Deep tissue massage': 'stock-deep-tissue.jpg',
  'Cupping therapy': 'stock-cupping-close.jpg',
  'Hot stone massage': 'stock-hot-stones.jpg',
  'Sports massage': 'stock-sports-massage.jpg',
  'Massage + cupping': 'stock-massage-cupping.jpg',
};

function seedContent(): Content {
  const svc = (name: string, duration: number, price: string, description: string): Service => ({
    id: newId(),
    name,
    duration,
    price,
    description,
    image: STOCK_SERVICE_IMAGES[name] || '',
    active: true,
  });
  return {
    theme: 'emerald',
    business: {
      name: 'Spa 28',
      tagline: 'Massage & Cupping',
      headline: 'Let the tension',
      headlineAccent: 'melt away',
      intro: 'Therapeutic massage and cupping by a certified therapist. Pick a free time below and you are booked in seconds.',
      phone: '',
      whatsapp: '',
      email: '',
      facebook: '',
      instagram: '',
    },
    services: [
      svc('Relaxation massage', 60, 'Rs 1,500', 'Slow, flowing strokes with warm oil to calm the body and mind.'),
      svc('Deep tissue massage', 60, 'Rs 1,800', 'Firm pressure on knots in the back, neck and shoulders.'),
      svc('Cupping therapy', 45, 'Rs 1,200', 'Glass cups lift the skin to ease muscle tension and help recovery.'),
      svc('Hot stone massage', 75, 'Rs 2,200', 'Heated stones melt away tension deep in the muscles.'),
      svc('Sports massage', 45, 'Rs 1,400', 'For runners, footballers and gym-goers, before or after training.'),
      svc('Massage + cupping', 90, 'Rs 2,500', 'A full-body massage finished with cupping.'),
    ],
    salons: [{ id: 'main', name: 'Spa 28', address: 'Add the address in the admin panel', phone: '', whatsapp: '', mapUrl: '' }],
    media: stockMedia(),
    updatedAt: new Date().toISOString(),
  };
}

function seedSchedule(): Schedule {
  const day = (start: string, end: string): Period[] => [{ salonId: 'main', start, end }];
  return {
    timezone: process.env.TIMEZONE || 'Indian/Mauritius',
    weekly: [[], day('09:00', '18:00'), day('09:00', '18:00'), day('09:00', '18:00'), day('09:00', '18:00'), day('09:00', '18:00'), day('09:00', '13:00')],
    overrides: {},
    blocks: {},
    rules: { slotStep: 30, buffer: 15, minNotice: 120, horizonDays: 56 },
  };
}

const seedPrivate = (): PrivateSettings => ({ notifyNumber: '', callmebotKey: '', pendingUploads: [] });

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

function text(value: unknown, max: number, field: string, required = false): string {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw new SpaError(`${field} must be text.`);
  const v = value.replace(/\r\n/g, '\n').trim();
  if (required && !v) throw new SpaError(`${field} is required.`);
  if (v.length > max) throw new SpaError(`${field} must be ${max} characters or fewer.`);
  return v;
}

function phoneText(value: unknown, field: string, required = false): string {
  const v = text(value, 24, field, required);
  if (v && !/^\+?[0-9][0-9 ()-]{5,22}$/.test(v)) throw new SpaError(`${field} can only contain digits, spaces and a leading +.`);
  return v;
}

function url(value: unknown, field: string): string {
  const v = text(value, 300, field);
  if (v && !/^https:\/\/[^\s"'<>]+$/i.test(v)) throw new SpaError(`${field} must be a link starting with https://`);
  return v;
}

function int(value: unknown, min: number, max: number, field: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new SpaError(`${field} must be a whole number from ${min} to ${max}.`);
  return n;
}

function id(value: unknown): string {
  return typeof value === 'string' && /^[A-Za-z0-9]{1,24}$/.test(value) ? value : newId();
}

const MEDIA_FILE_RE = /^[a-z0-9][a-z0-9-]{0,60}\.(jpg|png|webp|mp4|webm|mov)$/;
const YOUTUBE_RE = /^[A-Za-z0-9_-]{11}$/;

function readBusiness(raw: any): Business {
  raw = raw || {};
  return {
    name: text(raw.name, 60, 'Business name', true),
    tagline: text(raw.tagline, 60, 'Tagline'),
    headline: text(raw.headline, 80, 'Headline'),
    headlineAccent: text(raw.headlineAccent, 60, 'Headline accent'),
    intro: text(raw.intro, 600, 'Intro'),
    phone: phoneText(raw.phone, 'Phone'),
    whatsapp: phoneText(raw.whatsapp, 'WhatsApp number'),
    email: text(raw.email, 120, 'Email'),
    facebook: url(raw.facebook, 'Facebook link'),
    instagram: url(raw.instagram, 'Instagram link'),
  };
}

function readServices(raw: unknown, mediaFiles: Set<string>): Service[] {
  if (!Array.isArray(raw)) throw new SpaError('The treatments list is missing.');
  if (raw.length > 40) throw new SpaError('At most 40 treatments.');
  const seen = new Set<string>();
  return raw.map((s: any, i) => {
    let sid = id(s?.id);
    if (seen.has(sid)) sid = newId();
    seen.add(sid);
    const image = typeof s?.image === 'string' && mediaFiles.has(s.image) ? s.image : '';
    return {
      id: sid,
      name: text(s?.name, 80, `Treatment ${i + 1} name`, true),
      duration: int(s?.duration, 10, 480, `Treatment ${i + 1} length`),
      price: text(s?.price, 30, `Treatment ${i + 1} price`),
      description: text(s?.description, 400, `Treatment ${i + 1} description`),
      image,
      active: s?.active !== false,
    };
  });
}

function readSalons(raw: unknown): Salon[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new SpaError('Add at least one salon.');
  if (raw.length > 10) throw new SpaError('At most 10 salons.');
  const seen = new Set<string>();
  return raw.map((s: any, i) => {
    let sid = id(s?.id);
    if (seen.has(sid)) sid = newId();
    seen.add(sid);
    return {
      id: sid,
      name: text(s?.name, 60, `Salon ${i + 1} name`, true),
      address: text(s?.address, 200, `Salon ${i + 1} address`),
      phone: phoneText(s?.phone, `Salon ${i + 1} phone`),
      whatsapp: phoneText(s?.whatsapp, `Salon ${i + 1} WhatsApp`),
      mapUrl: url(s?.mapUrl, `Salon ${i + 1} map link`),
    };
  });
}

function readPeriods(raw: unknown, salonIds: Set<string>, label: string): Period[] {
  if (!Array.isArray(raw)) return [];
  if (raw.length > 6) throw new SpaError(`${label}: at most 6 blocks of hours.`);
  const periods = raw.map((p: any) => {
    if (!p || !TIME_RE.test(p.start) || !TIME_RE.test(p.end)) throw new SpaError(`${label}: times must look like 09:30.`);
    if (toMin(p.end) <= toMin(p.start)) throw new SpaError(`${label}: the end time must be after the start time.`);
    if (!salonIds.has(p.salonId)) throw new SpaError(`${label}: choose a salon for each block of hours.`);
    return { salonId: p.salonId as string, start: p.start as string, end: p.end as string };
  });
  const sorted = [...periods].sort((a, b) => toMin(a.start) - toMin(b.start));
  for (let i = 1; i < sorted.length; i++) {
    if (toMin(sorted[i].start) < toMin(sorted[i - 1].end)) throw new SpaError(`${label}: two blocks of hours overlap.`);
  }
  return sorted;
}

function readBlocks(raw: unknown, label: string): Block[] {
  if (!Array.isArray(raw)) return [];
  if (raw.length > 20) throw new SpaError(`${label}: at most 20 busy times.`);
  return raw
    .map((b: any) => {
      if (!b || !TIME_RE.test(b.start) || !TIME_RE.test(b.end)) throw new SpaError(`${label}: times must look like 09:30.`);
      if (toMin(b.end) <= toMin(b.start)) throw new SpaError(`${label}: a busy time must end after it starts.`);
      return { id: id(b.id), start: b.start as string, end: b.end as string, note: text(b.note, 80, 'Busy time note') };
    })
    .sort((a, b) => toMin(a.start) - toMin(b.start));
}

function readRules(raw: any): BookingRules {
  raw = raw || {};
  return {
    slotStep: int(raw.slotStep, 5, 120, 'Time between start times'),
    buffer: int(raw.buffer, 0, 120, 'Break between clients'),
    minNotice: int(raw.minNotice, 0, 7 * 24 * 60, 'Earliest booking'),
    horizonDays: int(raw.horizonDays, 1, 365, 'How far ahead'),
  };
}

/* ------------------------------------------------------------------ */
/* Data access                                                         */
/* ------------------------------------------------------------------ */

function normalizeContent(c: Content | null): Content {
  const seed = seedContent();
  if (!c) return seed;
  return {
    ...seed,
    ...c,
    theme: THEMES.includes(c.theme) ? c.theme : 'emerald',
    business: { ...seed.business, ...(c.business || {}) },
    services: Array.isArray(c.services) ? c.services : seed.services,
    salons: Array.isArray(c.salons) && c.salons.length ? c.salons : seed.salons,
    media: Array.isArray(c.media) ? c.media : [],
  };
}

function normalizeSchedule(s: Schedule | null): Schedule {
  const seed = seedSchedule();
  if (!s) return seed;
  const weekly = Array.isArray(s.weekly) && s.weekly.length === 7 ? s.weekly : seed.weekly;
  return {
    timezone: s.timezone && isValidTimezone(s.timezone) ? s.timezone : seed.timezone,
    weekly,
    overrides: s.overrides || {},
    blocks: s.blocks || {},
    rules: { ...seed.rules, ...(s.rules || {}) },
  };
}

function makeData(store: () => DataStore) {
  return {
    async content(): Promise<Content> {
      const saved = await store().getDoc<Content>(SETTINGS, 'content');
      if (saved) return normalizeContent(saved);
      // First visit: save the starting content, so treatment IDs stay the same from now on.
      return normalizeContent(await store().updateDoc<Content>(SETTINGS, 'content', (cur) => cur || seedContent()));
    },
    async updateContent(change: (c: Content) => Content): Promise<Content> {
      return store().updateDoc<Content>(SETTINGS, 'content', (cur) => ({ ...change(normalizeContent(cur)), updatedAt: new Date().toISOString() }));
    },
    async schedule(): Promise<Schedule> {
      return normalizeSchedule(await store().getDoc<Schedule>(SETTINGS, 'schedule'));
    },
    async updateSchedule(change: (s: Schedule) => Schedule): Promise<Schedule> {
      return store().updateDoc<Schedule>(SETTINGS, 'schedule', (cur) => change(normalizeSchedule(cur)));
    },
    async private(): Promise<PrivateSettings> {
      return { ...seedPrivate(), ...((await store().getDoc<PrivateSettings>(SETTINGS, 'private')) || {}) };
    },
    async updatePrivate(change: (p: PrivateSettings) => PrivateSettings): Promise<PrivateSettings> {
      return store().updateDoc<PrivateSettings>(SETTINGS, 'private', (cur) => change({ ...seedPrivate(), ...(cur || {}) }));
    },
    async day(date: string): Promise<Day> {
      return (await store().getDoc<Day>(DAYS, date)) || { date, bookings: [] };
    },
    async days(from: string, to: string): Promise<Day[]> {
      return store().listDocsInRange<Day>(DAYS, 'date', from, to);
    },
    async updateDay(date: string, change: (d: Day) => Day): Promise<Day> {
      return store().updateDoc<Day>(DAYS, date, (cur) => change(cur || { date, bookings: [] }));
    },
  };
}

/* ------------------------------------------------------------------ */
/* WhatsApp alerts (CallMeBot: free, sends to his own number)          */
/* ------------------------------------------------------------------ */

async function sendWhatsApp(number: string, apikey: string, message: string): Promise<{ ok: boolean; error?: string }> {
  const base = process.env.CALLMEBOT_API_URL || 'https://api.callmebot.com/whatsapp.php';
  const phone = '+' + number.replace(/\D/g, '');
  const target = `${base}?phone=${encodeURIComponent(phone)}&text=${encodeURIComponent(message)}&apikey=${encodeURIComponent(apikey)}`;
  try {
    const res = await fetch(target, { signal: AbortSignal.timeout(10000) });
    const body = (await res.text()).slice(0, 2000);
    if (!res.ok || /error|invalid|not (been )?activated|wrong/i.test(body.replace(/<[^>]*>/g, ' '))) {
      const detail = body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
      return { ok: false, error: `WhatsApp service said: ${detail || `HTTP ${res.status}`}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.name === 'TimeoutError' ? 'The WhatsApp service did not answer in time.' : String(err?.message || err) };
  }
}

function prettyDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function bookingMessage(b: Booking): string {
  const digits = b.phone.replace(/\D/g, '');
  return [
    '✅ *New booking*',
    '',
    `💆 ${b.serviceName} (${b.duration} min)`,
    `📅 ${prettyDate(b.date)}, ${b.time} – ${b.end}`,
    `📍 ${b.salonName}`,
    `👤 ${b.name}`,
    `📞 ${b.phone}`,
    ...(b.note ? [`📝 ${b.note}`] : []),
    '',
    `Reply to the client: https://wa.me/${digits}`,
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* Photos and videos                                                   */
/* ------------------------------------------------------------------ */

const MEDIA_LIMITS = { image: 8 * 1024 * 1024, video: 25 * 1024 * 1024 };
const LOCAL_MEDIA_DIR = path.join(process.cwd(), 'data', 'media');

function githubConfig() {
  return {
    token: process.env.MEDIA_GITHUB_TOKEN || '',
    repo: process.env.MEDIA_GITHUB_REPO || 'kisshan2202/spa-28',
    branch: process.env.MEDIA_GITHUB_BRANCH || 'main',
    folder: 'public/media',
    api: process.env.MEDIA_GITHUB_API_URL || 'https://api.github.com', // override only for testing
  };
}

const mediaOnGithub = () => githubConfig().token.length > 0;

async function github(pathPart: string, init: { method?: string; body?: unknown; accept?: string } = {}) {
  const { token, repo, api } = githubConfig();
  const res = await fetch(`${api}/repos/${repo}${pathPart}`, {
    method: init.method || 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: init.accept || 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'spa-28-admin',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  if (!res.ok) {
    let detail = '';
    try {
      detail = ((await res.json()) as any).message || '';
    } catch {
      /* ignore */
    }
    const err: any = new Error(`GitHub ${res.status}${detail ? `: ${detail}` : ''}`);
    err.githubStatus = res.status;
    throw err;
  }
  return res;
}

/** Checks the file really is what it says, from its first bytes. */
function sniff(buf: Buffer): { kind: 'image' | 'video'; ext: string } | null {
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { kind: 'image', ext: 'jpg' };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { kind: 'image', ext: 'png' };
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return { kind: 'image', ext: 'webp' };
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp') {
    return { kind: 'video', ext: buf.subarray(8, 10).toString('latin1') === 'qt' ? 'mov' : 'mp4' };
  }
  if (buf.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return { kind: 'video', ext: 'webm' };
  return null;
}

const MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
};

/* ------------------------------------------------------------------ */
/* Rate limits                                                         */
/* ------------------------------------------------------------------ */

function limiter(perIp: number, global: number, windowMs: number) {
  const byIp = new Map<string, number[]>();
  let all: number[] = [];
  return {
    check(ip: string) {
      const cutoff = Date.now() - windowMs;
      all = all.filter((t) => t > cutoff);
      const mine = (byIp.get(ip) || []).filter((t) => t > cutoff);
      byIp.set(ip, mine);
      if (mine.length >= perIp || all.length >= global) {
        throw new SpaError('Too many attempts. Please wait a little and try again, or contact us on WhatsApp.', 429);
      }
    },
    record(ip: string) {
      all.push(Date.now());
      byIp.set(ip, [...(byIp.get(ip) || []), Date.now()]);
    },
  };
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

export const spaAdmin = createAdminAuth({ cookieName: 'spa_admin', passwordEnv: 'ADMIN_PASSWORD', audience: 'spa' });

function sendError(res: express.Response, err: any, fallback: string) {
  if (err instanceof SpaError) return res.status(err.status).json({ error: err.message });
  console.error(`[spa] ${fallback}:`, err);
  const gh = err?.githubStatus;
  if (gh === 401 || gh === 403) {
    return res.status(502).json({ error: "The server's GitHub key was refused, so photos can't be saved. Ask for the key to be renewed." });
  }
  res.status(500).json({ error: `${fallback}. Please try again.` });
}

/** What customers see. Nothing private (no bookings, no WhatsApp key). */
function publicSite(content: Content, schedule: Schedule) {
  const today = nowIn(schedule.timezone).date;
  return {
    theme: content.theme,
    business: content.business,
    services: content.services.filter((s) => s.active).map(({ active, ...s }) => s),
    salons: content.salons,
    media: content.media.map(({ sha, ...m }) => m),
    weekly: schedule.weekly,
    today,
    horizonDays: schedule.rules.horizonDays,
    updatedAt: content.updatedAt,
  };
}

export function spaRoutes(getStore: () => DataStore): express.Router {
  const data = makeData(getStore);
  const router = express.Router();
  const bookingLimit = limiter(6, 120, 3600 * 1000);
  const testLimit = limiter(10, 30, 3600 * 1000);

  /* ----------------------------- public ----------------------------- */

  router.get('/site', async (req, res) => {
    try {
      const [content, schedule] = await Promise.all([data.content(), data.schedule()]);
      res.set('Cache-Control', 'no-store').json(publicSite(content, schedule));
    } catch (err) {
      sendError(res, err, 'Could not load the site');
    }
  });

  // ?service=ID&salon=ID&from=YYYY-MM-DD&days=N  ->  { days: [{ date, times: [...] }] }
  router.get('/availability', async (req, res) => {
    try {
      const [content, schedule] = await Promise.all([data.content(), data.schedule()]);
      const service = content.services.find((s) => s.active && s.id === req.query.service);
      const salon = content.salons.find((s) => s.id === req.query.salon);
      if (!service || !salon) throw new SpaError('Choose a treatment and a salon.');
      const now = nowIn(schedule.timezone);
      let from = String(req.query.from || now.date);
      if (!isRealDate(from) || from < now.date) from = now.date;
      const count = Math.min(Math.max(parseInt(String(req.query.days || '42'), 10) || 42, 1), 62);
      const last = addDays(from, count - 1);
      const booked = new Map((await data.days(from, last)).map((d) => [d.date, d.bookings]));
      const days = [];
      for (let i = 0; i < count; i++) {
        const date = addDays(from, i);
        if (daysBetween(now.date, date) > schedule.rules.horizonDays) break;
        days.push({ date, times: availableTimes({ schedule, date, salonId: salon.id, duration: service.duration, bookings: booked.get(date) || [], now }) });
      }
      res.set('Cache-Control', 'no-store').json({ today: now.date, horizonDays: schedule.rules.horizonDays, days });
    } catch (err) {
      sendError(res, err, 'Could not load free times');
    }
  });

  router.post('/bookings', async (req, res) => {
    const ip = req.ip || 'unknown';
    try {
      const body = req.body || {};
      if (body.website) throw new SpaError('Could not book that time.'); // honeypot field, hidden from people
      bookingLimit.check(ip);

      const [content, schedule] = await Promise.all([data.content(), data.schedule()]);
      const service = content.services.find((s) => s.active && s.id === body.serviceId);
      const salon = content.salons.find((s) => s.id === body.salonId);
      if (!service) throw new SpaError('Choose a treatment.');
      if (!salon) throw new SpaError('Choose a salon.');
      const date = String(body.date || '');
      const time = String(body.time || '');
      if (!isRealDate(date) || !TIME_RE.test(time)) throw new SpaError('Choose a day and a time.');
      const name = text(body.name, 80, 'Your name', true);
      const phone = phoneText(body.phone, 'WhatsApp number', true);
      if (phone.replace(/\D/g, '').length < 7) throw new SpaError('Please enter your full WhatsApp number.');
      const note = text(body.note, 400, 'Note');

      const nowIso = new Date().toISOString();
      const booking: Booking = {
        id: newId(10),
        date,
        time,
        end: fromMin(toMin(time) + service.duration),
        duration: service.duration,
        serviceId: service.id,
        serviceName: service.name,
        price: service.price,
        salonId: salon.id,
        salonName: salon.name,
        name,
        phone,
        note,
        status: 'confirmed',
        createdAt: nowIso,
        updatedAt: nowIso,
        notify: 'off',
      };

      // Check and save in one step, so two people can't take the same time.
      await data.updateDay(date, (day) => {
        const free = availableTimes({ schedule, date, salonId: salon.id, duration: service.duration, bookings: day.bookings, now: nowIn(schedule.timezone) });
        if (!free.includes(time)) throw new SpaError('Sorry, that time was just taken. Please pick another time.', 409);
        if (day.bookings.length >= 60) throw new SpaError('This day is full.', 409);
        return { date, bookings: [...day.bookings, booking] };
      });
      bookingLimit.record(ip);

      // WhatsApp alert to him. The booking stands even if the alert fails.
      const priv = await data.private();
      if (priv.notifyNumber && priv.callmebotKey) {
        const sent = await sendWhatsApp(priv.notifyNumber, priv.callmebotKey, bookingMessage(booking));
        if (!sent.ok) console.error('[spa] WhatsApp alert failed:', sent.error);
        const notify = sent.ok ? 'sent' : 'failed';
        await data.updateDay(date, (day) => ({ ...day, bookings: day.bookings.map((b) => (b.id === booking.id ? { ...b, notify } : b)) }));
      }

      res.status(201).json({
        booking: {
          id: booking.id,
          date,
          time,
          end: booking.end,
          duration: booking.duration,
          serviceName: booking.serviceName,
          price: booking.price,
          salonName: salon.name,
          salonAddress: salon.address,
          name,
        },
      });
    } catch (err) {
      sendError(res, err, 'Could not save your booking');
    }
  });

  /* ------------------------------ admin ----------------------------- */

  router.use('/admin', spaAdmin.routes());
  router.use('/admin', spaAdmin.requireAdmin);

  router.get('/admin/state', async (req, res) => {
    try {
      const [content, schedule, priv] = await Promise.all([data.content(), data.schedule(), data.private()]);
      res.set('Cache-Control', 'no-store').json({
        content,
        schedule,
        today: nowIn(schedule.timezone).date,
        notify: { number: priv.notifyNumber, hasKey: !!priv.callmebotKey },
        media: { store: mediaOnGithub() ? 'github' : 'local', limits: MEDIA_LIMITS },
        storage: getStore().kind,
      });
    } catch (err) {
      sendError(res, err, 'Could not load the admin data');
    }
  });

  // Business details, treatments and salons. Body: { business, services, salons }
  router.put('/admin/content', async (req, res) => {
    try {
      const body = req.body || {};
      const business = readBusiness(body.business);
      const salons = readSalons(body.salons);
      const salonIds = new Set(salons.map((s) => s.id));
      const content = await data.updateContent((c) => {
        const files = new Set(c.media.filter((m) => m.file).map((m) => m.file));
        return { ...c, business, salons, services: readServices(body.services, files) };
      });
      // Hours at a deleted salon are dropped.
      await data.updateSchedule((s) => ({
        ...s,
        weekly: s.weekly.map((day) => day.filter((p) => salonIds.has(p.salonId))),
        overrides: Object.fromEntries(
          Object.entries(s.overrides).map(([d, o]) => [d, { ...o, periods: o.periods.filter((p) => salonIds.has(p.salonId)) }])
        ),
      }));
      res.json({ content });
    } catch (err) {
      sendError(res, err, 'Could not save');
    }
  });

  router.put('/admin/theme', async (req, res) => {
    try {
      const theme = req.body?.theme;
      if (!THEMES.includes(theme)) throw new SpaError('Unknown theme.');
      const content = await data.updateContent((c) => ({ ...c, theme }));
      res.json({ theme: content.theme });
    } catch (err) {
      sendError(res, err, 'Could not publish the theme');
    }
  });

  // Usual week and booking rules. Body: { weekly: Period[][7], rules, timezone }
  router.put('/admin/schedule', async (req, res) => {
    try {
      const body = req.body || {};
      const content = await data.content();
      const salonIds = new Set(content.salons.map((s) => s.id));
      if (!Array.isArray(body.weekly) || body.weekly.length !== 7) throw new SpaError('The usual week is missing.');
      const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const weekly = body.weekly.map((day: unknown, i: number) => readPeriods(day, salonIds, names[i]));
      const rules = readRules(body.rules);
      const timezone = text(body.timezone, 60, 'Time zone', true);
      if (!isValidTimezone(timezone)) throw new SpaError('Unknown time zone.');
      const schedule = await data.updateSchedule((s) => ({ ...s, weekly, rules, timezone }));
      res.json({ schedule });
    } catch (err) {
      sendError(res, err, 'Could not save the hours');
    }
  });

  // One date: usual hours, different hours or day off, plus busy times.
  // Body: { mode: 'usual' | 'custom' | 'off', periods, blocks }
  router.put('/admin/day/:date', async (req, res) => {
    try {
      const date = req.params.date;
      if (!isRealDate(date)) throw new SpaError('Invalid date.');
      const body = req.body || {};
      const content = await data.content();
      const salonIds = new Set(content.salons.map((s) => s.id));
      const mode = body.mode;
      if (!['usual', 'custom', 'off'].includes(mode)) throw new SpaError('Choose usual hours, different hours or day off.');
      const periods = mode === 'custom' ? readPeriods(body.periods, salonIds, 'Hours') : [];
      if (mode === 'custom' && periods.length === 0) throw new SpaError('Add at least one block of hours, or choose Day off.');
      const blocks = readBlocks(body.blocks, 'Busy times');
      const schedule = await data.updateSchedule((s) => {
        const today = nowIn(s.timezone).date;
        // Forget changes to dates that have passed, so the document stays small.
        const overrides = Object.fromEntries(Object.entries(s.overrides).filter(([d]) => d >= today && d !== date));
        const allBlocks = Object.fromEntries(Object.entries(s.blocks).filter(([d]) => d >= today && d !== date));
        if (mode !== 'usual') overrides[date] = { mode, periods } as DayOverride;
        if (blocks.length) allBlocks[date] = blocks;
        return { ...s, overrides, blocks: allBlocks };
      });
      res.json({ schedule });
    } catch (err) {
      sendError(res, err, 'Could not save that day');
    }
  });

  // ?from=YYYY-MM-DD&to=YYYY-MM-DD
  router.get('/admin/bookings', async (req, res) => {
    try {
      const schedule = await data.schedule();
      const today = nowIn(schedule.timezone).date;
      const from = isRealDate(String(req.query.from)) ? String(req.query.from) : addDays(today, -30);
      const to = isRealDate(String(req.query.to)) ? String(req.query.to) : addDays(today, 120);
      if (daysBetween(from, to) > 400 || to < from) throw new SpaError('Choose a shorter date range.');
      const bookings = (await data.days(from, to))
        .flatMap((d) => d.bookings)
        .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
      res.set('Cache-Control', 'no-store').json({ today, bookings });
    } catch (err) {
      sendError(res, err, 'Could not load bookings');
    }
  });

  // Body: { status: 'confirmed' | 'cancelled' | 'done' | 'no_show' }
  router.post('/admin/bookings/:date/:id/status', async (req, res) => {
    try {
      const { date, id: bookingId } = req.params;
      if (!isRealDate(date)) throw new SpaError('Invalid date.');
      const status = req.body?.status;
      if (!STATUSES.includes(status)) throw new SpaError('Unknown status.');
      let found: Booking | null = null;
      await data.updateDay(date, (day) => {
        const target = day.bookings.find((b) => b.id === bookingId);
        if (!target) throw new SpaError('Booking not found.', 404);
        if (status !== 'cancelled' && target.status === 'cancelled') {
          // Bringing a cancelled booking back only works if nobody else took the time meanwhile.
          const others = day.bookings.filter((b) => b.id !== bookingId);
          const clash = others.some(
            (b) => ACTIVE_STATUSES.has(b.status) && toMin(b.time) < toMin(target.end) && toMin(target.time) < toMin(b.end)
          );
          if (clash) throw new SpaError('That time has been booked by someone else since it was cancelled.', 409);
        }
        found = { ...target, status, updatedAt: new Date().toISOString() };
        return { ...day, bookings: day.bookings.map((b) => (b.id === bookingId ? found! : b)) };
      });
      res.json({ booking: found });
    } catch (err) {
      sendError(res, err, 'Could not change the booking');
    }
  });

  // Body: { number, key }  (key left empty keeps the saved one)
  router.put('/admin/notify', async (req, res) => {
    try {
      const number = phoneText(req.body?.number, 'WhatsApp number');
      const key = text(req.body?.key, 40, 'CallMeBot key');
      if (key && !/^[A-Za-z0-9]+$/.test(key)) throw new SpaError('The CallMeBot key is only letters and digits.');
      const priv = await data.updatePrivate((p) => ({ ...p, notifyNumber: number, callmebotKey: req.body?.clearKey ? '' : key || p.callmebotKey }));
      res.json({ notify: { number: priv.notifyNumber, hasKey: !!priv.callmebotKey } });
    } catch (err) {
      sendError(res, err, 'Could not save');
    }
  });

  router.post('/admin/notify/test', async (req, res) => {
    try {
      testLimit.check(req.ip || 'unknown');
      testLimit.record(req.ip || 'unknown');
      const [priv, content] = await Promise.all([data.private(), data.content()]);
      if (!priv.notifyNumber || !priv.callmebotKey) throw new SpaError('Save your WhatsApp number and CallMeBot key first.');
      const sent = await sendWhatsApp(priv.notifyNumber, priv.callmebotKey, `👋 Test from the ${content.business.name} website. Booking alerts will arrive here.`);
      if (!sent.ok) throw new SpaError(sent.error || 'The test message could not be sent.', 502);
      res.json({ sent: true });
    } catch (err) {
      sendError(res, err, 'Could not send the test message');
    }
  });

  // Upload one photo or video. Raw body; the server checks what it is.
  router.post(
    '/admin/media/upload',
    express.raw({ type: () => true, limit: MEDIA_LIMITS.video }),
    async (req, res) => {
      try {
        const buf: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (buf.length === 0) throw new SpaError('The file is empty.');
        const type = sniff(buf);
        if (!type) throw new SpaError('Only JPEG, PNG or WebP photos and MP4, MOV or WebM videos can be added.');
        if (buf.length > MEDIA_LIMITS[type.kind]) {
          throw new SpaError(type.kind === 'video' ? 'Videos can be at most 25 MB. Try a shorter clip, or add it as a YouTube link.' : 'Photos can be at most 8 MB.');
        }
        const file = `${new Date().toISOString().slice(0, 10)}-${newId(8).toLowerCase()}.${type.ext}`;
        let sha = '';
        if (mediaOnGithub()) {
          const blob = await (await github('/git/blobs', { method: 'POST', body: { content: buf.toString('base64'), encoding: 'base64' } })).json() as any;
          sha = blob.sha;
          await data.updatePrivate((p) => ({
            ...p,
            pendingUploads: [...p.pendingUploads.filter((u) => Date.now() - u.at < 7 * 86400000), { file, sha, at: Date.now() }].slice(-200),
          }));
        } else {
          await fs.promises.mkdir(LOCAL_MEDIA_DIR, { recursive: true });
          await fs.promises.writeFile(path.join(LOCAL_MEDIA_DIR, file), buf);
        }
        res.status(201).json({ file, kind: type.kind, sha });
      } catch (err) {
        sendError(res, err, 'Could not upload the file');
      }
    }
  );

  // Save the photo and video list. New uploads are committed to the repository in one go,
  // and files taken off the list are deleted from it. Body: { media: MediaItem[] }
  router.put('/admin/media', express.json({ limit: '200kb' }), async (req, res) => {
    try {
      const raw = req.body?.media;
      if (!Array.isArray(raw)) throw new SpaError('The photo list is missing.');
      if (raw.length > 120) throw new SpaError('At most 120 photos and videos.');
      const [content, priv] = await Promise.all([data.content(), data.private()]);
      const known = new Map(content.media.filter((m) => m.file).map((m) => [m.file, m]));
      const pending = new Map(priv.pendingUploads.map((u) => [u.file, u]));

      const seen = new Set<string>();
      const media: MediaItem[] = raw.map((m: any, i: number) => {
        const caption = text(m?.caption, 120, `Caption ${i + 1}`);
        const hero = !!m?.hero;
        if (m?.kind === 'youtube') {
          const yt = String(m.youtube || '');
          if (!YOUTUBE_RE.test(yt)) throw new SpaError(`Item ${i + 1} is not a valid YouTube video.`);
          return { id: id(m.id), kind: 'youtube', file: '', sha: '', youtube: yt, caption, hero };
        }
        const file = String(m?.file || '');
        if (!MEDIA_FILE_RE.test(file)) throw new SpaError(`Item ${i + 1} has an invalid file name.`);
        if (seen.has(file)) throw new SpaError(`${file} is in the list twice.`);
        seen.add(file);
        const ext = file.split('.').pop()!;
        const kind = ['mp4', 'mov', 'webm'].includes(ext) ? 'video' : 'image';
        const sha = known.get(file)?.sha || pending.get(file)?.sha || '';
        if (!known.has(file) && !pending.has(file) && !(!mediaOnGithub() && fs.existsSync(path.join(LOCAL_MEDIA_DIR, file)))) {
          throw new SpaError(`${file} isn't uploaded. Please add it again.`);
        }
        return { id: id(m.id), kind, file, sha, youtube: '', caption, hero };
      });

      const kept = new Set(media.map((m) => m.file).filter(Boolean));
      const added = media.filter((m) => m.file && !known.has(m.file));
      const removed = [...known.keys()].filter((f) => !kept.has(f));
      // Only files that were saved to GitHub can be deleted there.
      const removedFromGithub = removed.filter((f) => known.get(f)?.sha);

      if (mediaOnGithub() && (added.length || removedFromGithub.length)) {
        const { folder, branch } = githubConfig();
        const commitOnce = async () => {
          const ref = await (await github(`/git/ref/heads/${encodeURIComponent(branch)}`)).json() as any;
          const base = await (await github(`/git/commits/${ref.object.sha}`)).json() as any;
          const tree = [
            ...added.map((m) => ({ path: `${folder}/${m.file}`, mode: '100644', type: 'blob', sha: m.sha })),
            ...removedFromGithub.map((f) => ({ path: `${folder}/${f}`, mode: '100644', type: 'blob', sha: null })),
          ];
          const newTree = await (await github('/git/trees', { method: 'POST', body: { base_tree: base.tree.sha, tree } })).json() as any;
          const bits = [added.length && `${added.length} added`, removedFromGithub.length && `${removedFromGithub.length} removed`].filter(Boolean).join(', ');
          const commit = await (
            await github('/git/commits', { method: 'POST', body: { message: `Update website photos and videos (${bits})`, tree: newTree.sha, parents: [ref.object.sha] } })
          ).json() as any;
          await github(`/git/refs/heads/${encodeURIComponent(branch)}`, { method: 'PATCH', body: { sha: commit.sha } });
        };
        try {
          await commitOnce();
        } catch (err: any) {
          // Someone pushed in the meantime: retry once from the newest commit.
          if (err?.githubStatus !== 422) throw err;
          await commitOnce();
        }
      } else if (!mediaOnGithub()) {
        for (const f of removed) await fs.promises.rm(path.join(LOCAL_MEDIA_DIR, f), { force: true });
      }

      const saved = await data.updateContent((c) => ({
        ...c,
        media,
        services: c.services.map((s) => (s.image && !kept.has(s.image) ? { ...s, image: '' } : s)),
      }));
      if (added.length) {
        const done = new Set(added.map((m) => m.file));
        await data.updatePrivate((p) => ({ ...p, pendingUploads: p.pendingUploads.filter((u) => !done.has(u.file)) }));
      }
      res.json({ content: saved, added: added.length, removed: removed.length });
    } catch (err) {
      sendError(res, err, 'Could not save the photos and videos');
    }
  });

  router.use((req, res) => res.status(404).json({ error: 'Not found' }));
  return router;
}

/**
 * Serves /media/<file>: from the deployed site if it's there, else from the
 * local media folder, else straight from GitHub (for files saved since the last deploy).
 */
export function mediaRoute(getStore: () => DataStore): express.RequestHandler {
  const data = makeData(getStore);
  const roots = [path.join(process.cwd(), 'public', 'media'), LOCAL_MEDIA_DIR];
  return async (req, res, next) => {
    const file = req.params.file;
    if (!MEDIA_FILE_RE.test(file)) return next();
    for (const root of roots) {
      const full = path.join(root, file);
      if (fs.existsSync(full)) {
        return res.sendFile(full, { maxAge: '30d', immutable: true, headers: { 'Content-Type': MIME[file.split('.').pop()!] } });
      }
    }
    if (!mediaOnGithub()) return res.status(404).end();
    try {
      const content = await data.content();
      const sha = content.media.find((m) => m.file === file)?.sha || (await data.private()).pendingUploads.find((u) => u.file === file)?.sha;
      if (!sha) return res.status(404).end();
      const gh = await github(`/git/blobs/${sha}`, { accept: 'application/vnd.github.raw' });
      res
        .type(MIME[file.split('.').pop()!])
        .set('Cache-Control', 'public, max-age=600')
        .send(Buffer.from(await gh.arrayBuffer()));
    } catch (err: any) {
      if (err?.githubStatus === 404) return res.status(404).end();
      console.error('[spa] Could not load media from GitHub:', err);
      res.status(502).end();
    }
  };
}

export function isAdminConfigured(): boolean {
  return spaAdmin.isConfigured();
}

export function isMediaOnGithub(): boolean {
  return mediaOnGithub();
}
