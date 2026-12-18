/**
 * Builds public/assets/demo.js: the real booking and admin API (server/spa.ts) bundled to run
 * in the browser, for the GitHub Pages preview. Express, Node modules and the admin login are
 * swapped for the small stand-ins in demo/shims.
 *
 *   npm run build:demo
 *
 * tests/demo.test.ts fails if the committed file is out of date.
 */

import { build } from 'esbuild';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shim = (name) => path.join(root, 'demo', 'shims', `${name}.ts`);
export const DEMO_OUTFILE = path.join(root, 'public', 'assets', 'demo.js');

export function buildDemo({ write = true } = {}) {
  return build({
    absWorkingDir: root,
    entryPoints: ['demo/browser.ts'],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    minify: true,
    legalComments: 'none',
    banner: {
      js: '/* GitHub Pages preview: server/spa.ts built for the browser by `npm run build:demo`. Do not edit. */\nvar process = { env: {}, cwd: function () { return "/"; } };',
    },
    plugins: [
      {
        name: 'browser-stand-ins',
        setup(b) {
          const map = { express: 'express', crypto: 'crypto', fs: 'fs', path: 'path' };
          b.onResolve({ filter: /^(express|crypto|fs|path)$/ }, (args) => ({ path: shim(map[args.path]) }));
          b.onResolve({ filter: /\/adminAuth$/ }, () => ({ path: shim('adminAuth') }));
        },
      },
    ],
    outfile: DEMO_OUTFILE,
    write,
    logLevel: 'warning',
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildDemo();
  console.log(`Built ${path.relative(root, DEMO_OUTFILE)}`);
}
