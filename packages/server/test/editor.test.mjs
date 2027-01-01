// The Editor (docs/editor.md): the /editor page, the workbench page and its policy, Code - OSS's files, and the
// Editor's own addresses getting nothing else of the site. A stand-in web build: only the files the server looks for.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { start } from './helpers.mjs';
import { edgekitLink } from '../dist/config.js';

function standInBuild() {
  const dir = mkdtempSync(join(tmpdir(), 'edgemods-editor-'));
  const workbench = join(dir, 'out', 'vs', 'workbench');
  mkdirSync(workbench, { recursive: true });
  writeFileSync(join(workbench, 'workbench.web.main.internal.js'), '// stand-in');
  writeFileSync(join(workbench, 'workbench.web.main.internal.css'), '/* stand-in */');
  writeFileSync(join(dir, 'out', 'nls.messages.js'), 'globalThis._VSCODE_NLS_MESSAGES=["Get Started with VS Code for the Web","Editing evolved","Open in Visual Studio Code","the VS Code API"];');
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'code-oss-dev', version: '1.143.1' }));
  const theme = join(dir, 'edgekit', 'rednode-hud-theme');
  mkdirSync(theme, { recursive: true });
  writeFileSync(join(theme, 'package.json'), JSON.stringify({ name: 'rednode-hud-theme', version: '0.3.1', contributes: { themes: [{ label: 'REDnode HUD', path: './hud.json' }] } }));
  return dir;
}

/** A GET with its own Host, which fetch cannot send. */
const getAs = (base, host, path) => new Promise((resolve, reject) => {
  const url = new URL(base);
  request({ hostname: url.hostname, port: url.port, path, headers: { host } }, (res) => {
    let body = '';
    res.on('data', (d) => { body += d; }).on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
  }).on('error', reject).end();
});

describe('the Editor as EDGEkit\'s front door (S3)', () => {
  test('three ways in; without EDGEMODS_EDGEKIT_LINK, Open my EDGEkit says it is coming and links nowhere', async () => {
    const s = await start();
    try {
      const text = await s.text('/editor');
      for (const way of ['The browser editor', 'Open my EDGEkit', 'My PCs']) assert.match(text, new RegExp(`<h2>${way}</h2>`));
      assert.match(text, /Coming with EDGEkit Remote/);
      assert.doesNotMatch(text, /edgekit-remote:/);
      assert.doesNotMatch(text, /localhost|127\.0\.0\.1/, 'the page never asks this PC');
      assert.match(text, /<a class="btn sm" href="https:\/\/github\.com\/Edgemodders\/EDGEkit\/releases\/latest">Get EDGEkit<\/a>/);
    } finally { s.close(); }
  });

  test('with the link, Open my EDGEkit follows it, with Get EDGEkit beside it', async () => {
    const s = await start({ edgekitLink: 'edgekit-remote://open' });
    try {
      const text = await s.text('/editor');
      assert.match(text, /<a class="btn go" href="edgekit-remote:\/\/open">Open my EDGEkit<\/a><a class="btn sm" href="https:\/\/github\.com\/Edgemodders\/EDGEkit\/releases\/latest">Get EDGEkit<\/a>/);
      assert.doesNotMatch(text, /Coming with EDGEkit Remote/);
    } finally { s.close(); }
  });

  test('EDGEMODS_EDGEKIT_LINK takes only a program\'s own link', () => {
    assert.equal(edgekitLink(' edgekit-remote://open '), 'edgekit-remote://open');
    assert.equal(edgekitLink(''), undefined);
    for (const bad of ['https://example.com/', 'javascript://alert(1)', 'edgekit-remote://open?x=1', 'edgekit-remote://open#a', 'edgekit-remote://"x', 'no-scheme']) {
      assert.throws(() => edgekitLink(bad), /EDGEMODS_EDGEKIT_LINK/, bad);
    }
  });
});

describe('the Editor, not set up', () => {
  let s;
  before(async () => { s = await start(); });
  after(() => s.close());

  test('/editor says so, and is in the menu', async () => {
    const text = await s.text('/editor');
    assert.match(text, /<a href="\/editor" aria-current="page">Editor<\/a>/);
    assert.match(text, /EDGEkit in the <span>browser<\/span>/);
    assert.match(text, /not set up on this server yet\.<\/p>/);
    assert.doesNotMatch(text, /EDGEMODS_EDITOR/, 'the reason is for admins only');
    const res = await s.get('/editor/app');
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), '/editor');
  });
});

describe('the Editor, with a web build', () => {
  let s;
  before(async () => { s = await start({ editorDir: standInBuild(), editorOrigins: '{{uuid}}.editor.test' }); });
  after(() => s.close());

  test('/editor opens it in a new tab', async () => {
    const { body: text } = await getAs(s.base, 'edgemods.test', '/editor');
    assert.match(text, /<a class="btn go" href="\/editor\/app" target="_blank" rel="noopener">Open the editor<\/a>/);
    assert.match(text, /Code - OSS 1\.143\.1/);
    assert.doesNotMatch(text, /editor-elsewhere/);
  });

  test('on another address (another computer, by IP), /editor says where it works, and the editor sends there', async () => {
    const page = await getAs(s.base, '192.168.1.20:8800', '/editor');
    assert.match(page.body, /<p class="label">Open it at https:\/\/edgemods\.test<\/p>/);
    assert.doesNotMatch(page.body, /Open the editor<\/a>/);
    const app = await getAs(s.base, '192.168.1.20:8800', '/editor/app');
    assert.equal(app.status, 303);
    assert.equal(app.headers.location, '/editor?note=address');
  });

  test('the workbench page: EDGEkit\'s name, Open VSX, the theme, and extensions on addresses of their own', async () => {
    const res = await getAs(s.base, 'edgemods.test', '/editor/app');
    assert.equal(res.status, 200);
    const csp = res.headers['content-security-policy'];
    assert.match(csp, /script-src 'self' 'unsafe-eval' blob:;/, 'no inline scripts');
    assert.match(csp, /frame-src 'self' https:\/\/\*\.editor\.test/);
    assert.match(csp, /frame-ancestors 'none'/);
    const text = res.body;
    assert.match(text, /<script type="module" src="\/assets\/edgekit-web\.js\?v=\w+"><\/script>/);
    assert.match(text, /<link rel="stylesheet" href="\/editor\/static\/out\/vs\/workbench\/workbench\.web\.main\.internal\.css">/);
    assert.doesNotMatch(text, /<script>|<script nonce/);
    const settings = text.match(/id="vscode-workbench-web-configuration" data-settings="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    const config = JSON.parse(settings);
    assert.equal(config.productConfiguration.nameShort, 'EDGEkit');
    assert.equal(config.productConfiguration.extensionsGallery.serviceUrl, 'https://open-vsx.org/vscode/gallery');
    assert.equal(config.productConfiguration.webEndpointUrlTemplate, 'https://{{uuid}}.editor.test/editor/static');
    assert.match(config.productConfiguration.webviewContentExternalBaseUrlTemplate, /^https:\/\/\{\{uuid\}\}\.editor\.test\/editor\/static\/out\/vs\/workbench\/contrib\/webview\/browser\/pre\/$/);
    assert.equal(config.configurationDefaults['workbench.colorTheme'], 'REDnode HUD');
    assert.deepEqual(config.additionalBuiltinExtensions, [{ scheme: 'https', authority: 'edgemods.test', path: '/editor/edgekit/rednode-hud-theme' }]);
  });

  test('Code - OSS\'s files may be framed by the workbench and fetched from the extensions\' frame', async () => {
    const res = await s.get('/editor/static/out/vs/workbench/workbench.web.main.internal.js');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-frame-options'), null);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.match(res.headers.get('content-security-policy'), /^frame-ancestors 'self' https:\/\/edgemods\.test https:\/\/\*\.editor\.test$/);
    assert.equal((await s.get('/editor/edgekit/rednode-hud-theme/package.json')).status, 200);
    assert.equal((await s.get('/editor/static/nothing.js')).status, 404);
  });

  test('the editor\'s messages say EDGEkit, as EDGEkit\'s own build does', async () => {
    const res = await s.get('/editor/static/out/nls.messages.js');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /javascript/);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.equal(await res.text(), 'globalThis._VSCODE_NLS_MESSAGES=["Get Started with EDGEkit in the browser","The Edgemodders editor for Cyberpunk 2077 mods","Open in EDGEkit","the VS Code API"];');
  });

  test('the Editor\'s own addresses get its files and nothing else of the site', async () => {
    const host = 'v--abc.editor.test';
    assert.equal((await getAs(s.base, host, '/editor/static/out/vs/workbench/workbench.web.main.internal.js')).status, 200);
    for (const path of ['/', '/mods', '/editor/app', '/api/v1/me', '/download/core-lib/1.2.0/core-lib-1.2.0.zip']) {
      assert.equal((await getAs(s.base, host, path)).status, 404, path);
    }
    assert.equal((await getAs(s.base, 'edgemods.test', '/editor/app')).status, 200, 'the site itself');
  });
});
