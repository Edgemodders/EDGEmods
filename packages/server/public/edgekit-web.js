// The Editor (docs/editor.md): starts Code - OSS's web workbench on /editor/app. Code - OSS's web build exports
// create() and leaves the page to whoever embeds it; this is that page's script. The workspace provider is adapted
// from Code - OSS's src/vs/code/browser/workbench/workbench.ts (MIT, Copyright (c) Microsoft Corporation): the folder
// open in the tab is in the address (?folder=, ?ew=true for none), so a reload or a new tab opens the same one.

const config = JSON.parse(document.getElementById('vscode-workbench-web-configuration').dataset.settings);
const base = new URL(document.getElementById('vscode-workbench-web-base-url').dataset.settings, location.origin).toString();
globalThis._VSCODE_FILE_ROOT = `${base}/out/`;

await import(`${base}/out/nls.messages.js`);
const { create, URI } = await import(`${base}/out/vs/workbench/workbench.web.main.internal.js`);

function workspaceFromAddress() {
  const query = new URL(location.href).searchParams;
  if (query.has('folder')) return { folderUri: URI.parse(query.get('folder')) };
  if (query.has('workspace')) return { workspaceUri: URI.parse(query.get('workspace')) };
  return undefined;
}

function addressOf(workspace) {
  const here = `${location.origin}${location.pathname}`;
  if (!workspace) return `${here}?ew=true`;
  if (workspace.folderUri) return `${here}?folder=${encodeURIComponent(workspace.folderUri.toString(true))}`;
  if (workspace.workspaceUri) return `${here}?workspace=${encodeURIComponent(workspace.workspaceUri.toString(true))}`;
  return undefined;
}

const workspace = workspaceFromAddress();
const workspaceProvider = {
  workspace,
  trusted: true,
  payload: Object.create(null),
  async open(next, options) {
    const target = addressOf(next);
    if (!target) return false;
    if (options?.reuse && !options.payload && target === addressOf(workspace)) return true;
    if (options?.reuse) {
      location.href = target;
      return true;
    }
    return Boolean(window.open(target));
  },
  // Nothing here is remote: folders are on the player's PC, opened by the browser.
  hasRemote: () => false,
};

document.getElementById('vscode-startup-fallback')?.remove();
create(document.body, { ...config, workspaceProvider });
