/**
 * The small part of Express that server/spa.ts uses, for running its routes in the browser
 * (GitHub Pages preview). Requests are dispatched in memory; nothing goes over the network.
 */

type Next = (err?: unknown) => void;
type Handler = (req: any, res: any, next: Next) => unknown;
interface Layer {
  method: string | null; // null: use() (path prefix, any method)
  path: string;
  regex: RegExp;
  keys: string[];
  handlers: Handler[];
}

function compile(path: string, prefix: boolean): { regex: RegExp; keys: string[] } {
  const keys: string[] = [];
  const pattern = path
    .split('/')
    .map((part) => (part.startsWith(':') ? (keys.push(part.slice(1)), '([^/]+)') : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    .join('/');
  return { regex: new RegExp(`^${pattern === '/' ? '' : pattern}${prefix ? '(?=/|$)' : '/?$'}`), keys };
}

function Router() {
  const layers: Layer[] = [];

  function add(method: string | null, args: any[]) {
    const path = typeof args[0] === 'string' ? args.shift() : '/';
    const { regex, keys } = compile(path, method === null);
    layers.push({ method, path, regex, keys, handlers: args.flat() });
  }

  const router: any = function handle(req: any, res: any, done: Next) {
    let i = 0;
    const next: Next = (err) => {
      if (err) return done(err);
      while (i < layers.length) {
        const layer = layers[i++];
        if (layer.method && layer.method !== req.method) continue;
        const m = layer.regex.exec(req.path);
        if (!m) continue;
        layer.keys.forEach((k, n) => (req.params[k] = decodeURIComponent(m[n + 1])));
        const fullPath = req.path;
        if (!layer.method) req.path = fullPath.slice(m[0].length) || '/'; // mounted: hand on the rest of the path
        let h = 0;
        const step: Next = (e) => {
          req.path = fullPath;
          if (e) return done(e);
          const fn = layer.handlers[h++];
          if (!fn) return next();
          if (!layer.method) req.path = fullPath.slice(m[0].length) || '/';
          Promise.resolve(fn(req, res, step)).catch(done);
        };
        return step();
      }
      done();
    };
    next();
  };
  router.get = (...a: any[]) => add('GET', a);
  router.post = (...a: any[]) => add('POST', a);
  router.put = (...a: any[]) => add('PUT', a);
  router.use = (...a: any[]) => add(null, a);
  return router;
}

const passThrough = () => (_req: any, _res: any, next: Next) => next();

const express: any = { Router, json: passThrough, raw: passThrough };
export default express;
