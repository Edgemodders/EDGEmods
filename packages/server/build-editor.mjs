// Bundles the mod page editor (editor/entry.js) into public/editor.js, and copies its stylesheets beside it; and
// Browser Deck (deck/entry.js) into public/deck.js. The output is built, not committed (.gitignore). Runs with the
// server's build.
import { copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
// The package exports only some paths; its stylesheets are among them.
const css = require.resolve('@toast-ui/editor/dist/toastui-editor.css');
const dark = require.resolve('@toast-ui/editor/dist/theme/toastui-editor-dark.css');

await build({
  entryPoints: [join(here, 'editor', 'entry.js')],
  outfile: join(here, 'public', 'editor.js'),
  bundle: true,
  format: 'iife',
  minify: true,
  legalComments: 'eof',
  target: ['es2020'],
  logLevel: 'warning',
});
copyFileSync(css, join(here, 'public', 'editor.css'));
copyFileSync(dark, join(here, 'public', 'editor-dark.css'));

// Browser Deck (deck/entry.js, with fflate to unpack zips) into public/deck.js.
await build({
  entryPoints: [join(here, 'deck', 'entry.js')],
  outfile: join(here, 'public', 'deck.js'),
  bundle: true,
  format: 'iife',
  minify: true,
  legalComments: 'eof',
  target: ['es2022'],
  logLevel: 'warning',
});
