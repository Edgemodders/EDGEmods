// The Editor at /editor (docs/editor.md): EDGEkit's editor in the browser, a prototype. It is Code - OSS's web build
// (the release EDGEkit is built on), loaded with EDGEkit's name, Open VSX for extensions and the REDnode HUD theme.
// The workbench is Code - OSS's own code, served from this site; extensions and webviews run on addresses of their own
// (`{{uuid}}.localhost` on a PC), so nothing a stranger's extension runs can reach the site's sign-in cookie.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type { Config } from './config.js';

/** The Editor's state on this server: ready, or why not, in a sentence. */
export type EditorState = { ready: true; setup: EditorSetup } | { ready: false; problem: string };

export interface EditorSetup {
  /** Code - OSS's web build. */
  dir: string;
  /** Its version, such as 1.143.1. */
  version: string;
  /** Extensions and webviews: `<scheme>://<host with {{uuid}}>`. */
  originTemplate: string;
  /** A host pattern for the content security policy, such as http://*.localhost:8800. */
  originPattern: string;
  /** The REDnode HUD theme, unpacked by editor/setup.mjs. */
  theme?: { folder: string; label: string; version: string };
}

/** The web build's workbench module (it exports create()) and its stylesheet, without the extension. */
const MAIN = 'out/vs/workbench/workbench.web.main.internal';
const WORKBENCH = ['out', 'vs', 'code', 'browser', 'workbench'];
const OPEN_VSX = {
  serviceUrl: 'https://open-vsx.org/vscode/gallery',
  itemUrl: 'https://open-vsx.org/vscode/item',
  extensionUrlTemplate: 'https://open-vsx.org/vscode/gallery/{publisher}/{name}/latest',
  resourceUrlTemplate: 'https://open-vsx.org/vscode/unpkg/{publisher}/{name}/{version}/{path}',
};

/** Reads the Editor's setup from the config: the web build, the theme, and where extensions run. */
export function editorState(config: Config): EditorState {
  const dir = config.editorDir;
  if (!dir) return { ready: false, problem: 'EDGEMODS_EDITOR is not set on this server.' };
  if (!existsSync(join(dir, `${MAIN}.js`))) return { ready: false, problem: `${dir} has no Code - OSS web build (${MAIN}.js).` };
  const pub = new URL(config.publicUrl);
  let host = config.editorOrigins;
  if (!host) {
    if (pub.hostname !== 'localhost') return { ready: false, problem: 'EDGEMODS_EDITOR_ORIGINS is not set, and the site is not on localhost.' };
    host = `{{uuid}}.localhost${pub.port ? `:${pub.port}` : ''}`;
  }
  if (!host.startsWith('{{uuid}}.')) return { ready: false, problem: 'EDGEMODS_EDITOR_ORIGINS must start with {{uuid}}.' };
  let version = 'unknown';
  try {
    version = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version ?? version;
  } catch { /* an older build without package.json */ }
  let theme: EditorSetup['theme'];
  const themeDir = join(dir, 'edgekit', 'rednode-hud-theme');
  try {
    const pkg = JSON.parse(readFileSync(join(themeDir, 'package.json'), 'utf8'));
    const label = pkg.contributes?.themes?.[0]?.label;
    if (typeof label === 'string') theme = { folder: 'rednode-hud-theme', label, version: String(pkg.version) };
  } catch { /* no theme: Code - OSS's own */ }
  return {
    ready: true,
    setup: { dir, version, originTemplate: `${pub.protocol}//${host}`, originPattern: `${pub.protocol}//${host.replace('{{uuid}}', '*')}`, theme },
  };
}

/** True when the request came to one of the Editor's own addresses (an extension's or a webview's). */
function onEditorOrigin(req: Request, setup: EditorSetup): boolean {
  const suffix = new URL(setup.originTemplate.replace('{{uuid}}', 'x')).host.slice(1);
  const host = req.get('host') ?? '';
  return host.endsWith(suffix) && host !== suffix.slice(1);
}

const attr = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The page that starts the workbench (public/edgekit-web.js calls create()), with this site's configuration. */
export function workbenchPage(setup: EditorSetup, publicUrl: string, assetVersion: string): string {
  const pub = new URL(publicUrl);
  const base = '/editor/static';
  const configuration = {
    productConfiguration: {
      nameShort: 'EDGEkit',
      nameLong: 'EDGEkit in the browser',
      applicationName: 'edgekit',
      dataFolderName: '.edgekit',
      quality: 'stable',
      enableTelemetry: false,
      licenseUrl: 'https://github.com/Edgemodders/EDGEkit/blob/main/LICENSE',
      reportIssueUrl: 'https://github.com/Edgemodders/EDGEmods/issues/new',
      documentationUrl: 'https://edgemodders.github.io/EDGEkit/',
      extensionsGallery: OPEN_VSX,
      // Extensions run in a frame on an address of their own; so do webviews.
      webEndpointUrlTemplate: `${setup.originTemplate}${base}`,
      webviewContentExternalBaseUrlTemplate: `${setup.originTemplate}${base}/out/vs/workbench/contrib/webview/browser/pre/`,
      linkProtectionTrustedDomains: [pub.origin, 'https://open-vsx.org', 'https://edgemodders.ai', 'https://github.com/Edgemodders'],
    },
    additionalBuiltinExtensions: setup.theme
      ? [{ scheme: pub.protocol.slice(0, -1), authority: pub.host, path: `/editor/edgekit/${setup.theme.folder}` }]
      : [],
    configurationDefaults: {
      ...(setup.theme ? { 'workbench.colorTheme': setup.theme.label } : {}),
      'telemetry.telemetryLevel': 'off',
      // As EDGEkit (its K3 decision): no Copilot chat or agents.
      'chat.disableAIFeatures': true,
      'workbench.startupEditor': 'welcomePage',
      'security.workspace.trust.enabled': false,
    },
    welcomeBanner: {
      message: 'EDGEkit in the browser, a prototype: open a folder on your PC to edit a mod\'s files. REDcode, packing and EDGEdeck need EDGEkit on your PC.',
      actions: [
        { label: 'Get EDGEkit', href: 'https://github.com/Edgemodders/EDGEkit/releases/latest' },
        { label: 'Back to EDGEmods', href: `${pub.origin}/editor` },
      ],
    },
    homeIndicator: { href: `${pub.origin}/`, icon: 'home', title: 'EDGEmods' },
    windowIndicator: { label: '$(globe) EDGEkit', tooltip: 'EDGEkit in the browser (prototype)' },
    callbackRoute: '/editor/callback',
  };
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>EDGEkit in the browser · EDGEmods</title>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0, user-scalable=no">
<meta id="vscode-workbench-web-configuration" data-settings="${attr(JSON.stringify(configuration))}">
<meta id="vscode-workbench-web-base-url" data-settings="${base}">
<link rel="icon" type="image/png" href="/assets/icon.png">
<link rel="stylesheet" href="${base}/${MAIN}.css">
</head>
<body aria-label="">
<script type="module" src="/assets/edgekit-web.js?v=${assetVersion}"></script>
</body>
</html>`;
}

/** Upstream's names in the editor's messages, as EDGEkit's: its name, and the Welcome page's subtitle (EDGEkit's). */
export function renameMessages(text: string): string {
  return text
    .replaceAll('VS Code for the Web', 'EDGEkit in the browser')
    .replaceAll('Visual Studio Code', 'EDGEkit')
    .replace(/VS Code(?! API)/g, 'EDGEkit')
    .replaceAll('Editing evolved', 'The Edgemodders editor for Cyberpunk 2077 mods');
}

/** Code - OSS's policy for the workbench page (src/vs/server/node/webClientServer.ts), without a remote; no inline
 *  scripts at all. */
function workbenchCsp(setup: EditorSetup): string {
  return [
    "default-src 'self'",
    "img-src 'self' https: data: blob:",
    "media-src 'self'",
    "script-src 'self' 'unsafe-eval' blob:",
    "child-src 'self'",
    `frame-src 'self' ${setup.originPattern}`,
    "worker-src 'self' data: blob:",
    "style-src 'self' 'unsafe-inline'",
    // Open VSX for extensions; installed web extensions reach the web as in any Code - OSS in a browser.
    "connect-src 'self' https:",
    "font-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/**
 * The Editor's routes: the workbench page, Code - OSS's files and the theme. The Editor's own addresses (extensions,
 * webviews) get Code - OSS's files and nothing else of the site.
 */
export function editorRoutes(app: Express, config: Config, state: EditorState, assetVersion: string): void {
  if (!state.ready) {
    app.get('/editor/app', (_req, res) => res.redirect(303, '/editor'));
    return;
  }
  const { setup } = state;
  const pub = new URL(config.publicUrl);
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!onEditorOrigin(req, setup)) return next();
    if (req.path.startsWith('/editor/static/') || req.path.startsWith('/editor/edgekit/')) return next();
    res.status(404).type('text').send('Not found');
  });

  app.get('/editor/app', (req, res) => {
    // Only on the site's own address: the theme, the extensions' addresses and folder access all hang on it (on a
    // PC, `localhost`; another computer on the network reaches it by IP, where none of the three work).
    if (req.get('host') !== pub.host) {
      res.redirect(303, '/editor?note=address');
      return;
    }
    res.set({
      'Content-Security-Policy': workbenchCsp(setup),
      'Cache-Control': 'no-cache',
      // The page lets the player open a folder on their PC (the File System Access API).
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    });
    res.type('html').send(workbenchPage(setup, config.publicUrl, assetVersion));
  });

  // Code - OSS's files and the theme: framed by the workbench and by each other, fetched from the extensions' frame.
  const files = (_req: Request, res: Response, next: NextFunction): void => {
    res.removeHeader('X-Frame-Options');
    res.set({
      'Content-Security-Policy': `frame-ancestors 'self' ${pub.origin} ${setup.originPattern}`,
      'Access-Control-Allow-Origin': '*',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    res.removeHeader('Cross-Origin-Opener-Policy');
    next();
  };
  // EDGEkit's name in the editor's messages, as EDGEkit's own build does (EDGEkit's tools/remove-branding.mjs): the
  // app never says Visual Studio Code. Read once, renamed in memory; the web build's file stays as it is.
  let messages: string | undefined;
  app.get('/editor/static/out/nls.messages.js', files, (_req, res) => {
    messages ??= renameMessages(readFileSync(join(setup.dir, 'out', 'nls.messages.js'), 'utf8'));
    res.type('application/javascript').set('Cache-Control', 'public, max-age=3600').send(messages);
  });
  const missing = (_req: Request, res: Response): void => {
    res.status(404).type('text').send('Not found');
  };
  app.use('/editor/static', files, express.static(setup.dir, { maxAge: '1h', index: false, dotfiles: 'ignore' }), missing);
  app.use('/editor/edgekit', files, express.static(join(setup.dir, 'edgekit'), { maxAge: '1h', index: false }), missing);
  app.get('/editor/callback', (_req, res) => {
    const callback = join(setup.dir, ...WORKBENCH, 'callback.html');
    if (!existsSync(callback)) {
      res.status(404).type('text').send('Not found');
      return;
    }
    res.set('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'").sendFile(callback);
  });
}
