import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

test('public/assets/demo.js is up to date (run npm run build:demo)', async () => {
  const { buildDemo, DEMO_OUTFILE } = await import('../scripts/build-demo.mjs' as string);
  const result = await buildDemo({ write: false });
  const built = result.outputFiles.find((f: { path: string }) => f.path === DEMO_OUTFILE);
  assert.ok(built, 'the build produced no demo.js');
  assert.equal(fs.readFileSync(DEMO_OUTFILE, 'utf8'), built.text);
});
