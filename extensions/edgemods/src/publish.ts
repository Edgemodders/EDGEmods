// Publishing from VS Code, VP2 (docs/design.md, "Publishing from VS Code"; the owner, 2026-12-26). EDGEmods: Publish
// this folder as a mod takes the folder to the website's Add a mod steps:
//   1. the folder on GitHub: its git remote, or VS Code's own Publish to GitHub (the owner's choice), with source/raw
//      left out by default (the owner, 2026-12-10); commits not pushed yet are offered a push;
//   2. GitHub connected to the EDGEmods account (on the website, once) and the EDGEmods App given the repository;
//   3. the Publish tab: the website's fields, the card, the zips from this folder, the requirements, and the page,
//      written in VS Code as a file the extension keeps (never in the mod's folder, so a pull after Publish is clean);
//   4. Publish, after a yes: the site makes one commit, the release, and puts the mod on EDGEmods.
// Nothing reaches GitHub but the uploaded files until the modder presses Publish and says yes.

// Publishing the open REDcode project (docs/design.md, "Three more ways onto EDGEmods", section 3; the owner,
// 2027-01-01): when the folder is the project REDcode has open, the same steps also
//   - show the files that stay out of the repository (core/project.ts, PACKAGING) before it goes to GitHub;
//   - offer a Pack when the last one is older than the project's files, and zip the packed folder as the release file;
//   - fill the form from the project (quickFill: only over the draft's weak defaults) and offer its card picture.

import { mkdir, readFile, stat, writeFile, appendFile, rm } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';
import * as vscode from 'vscode';
import {
  ApiError, detailsFields, findArchives, ignoreBlock, packIsStale, PublishClient, publishRemote, quickFill, readProject, rulesFor, zipName, zipPacked,
  type Api, type DetailsLike, type DraftView, type ProjectFacts, type PublishRepo, type RedcodeProject,
} from './core/index.js';
import { redcodeApi } from './project.js';
import { esc, shell, webviewOptions } from './webview.js';

/** What the open project adds to a draft's tab: the quick-filled fields, its card and the zip of its pack. */
interface Prefill {
  fields: Partial<DetailsLike>;
  from: Record<string, string>;
  card?: string;
  zip?: { path: string; name: string; size: number };
}

const sameDir = (a: string, b: string): boolean => {
  const n = (p: string) => normalize(p).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? n(a).toLowerCase() === n(b).toLowerCase() : n(a) === n(b);
};

export interface PublishHost {
  api(): Api;
  signedIn(): Promise<boolean>;
  signIn(): Promise<unknown>;
  log(line: string): void;
}

// ---- the little of VS Code's git extension API this uses ----

interface GitRemote { name: string; fetchUrl?: string; pushUrl?: string }
interface GitRepository {
  rootUri: vscode.Uri;
  state: { remotes: GitRemote[]; HEAD?: { ahead?: number; upstream?: unknown }; workingTreeChanges: unknown[]; indexChanges: unknown[]; untrackedChanges?: unknown[] };
  push(): Promise<void>;
  pull(): Promise<void>;
  status(): Promise<void>;
}
interface GitApi { getRepository(uri: vscode.Uri): GitRepository | null; openRepository?(uri: vscode.Uri): Promise<GitRepository | null> }

async function gitApi(): Promise<GitApi | undefined> {
  const ext = vscode.extensions.getExtension<{ getAPI(v: 1): GitApi }>('vscode.git');
  if (!ext) return undefined;
  const exports = ext.isActive ? ext.exports : await ext.activate();
  return exports.getAPI(1);
}

const exists = async (path: string): Promise<boolean> => stat(path).then(() => true, () => false);
const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export class Publisher {
  static readonly viewType = 'edgemods.publish';
  private readonly panels = new Map<string, PublishPanel>();

  constructor(private readonly context: vscode.ExtensionContext, private readonly host: PublishHost) {}

  private get client(): PublishClient {
    return new PublishClient(this.host.api());
  }

  /** EDGEmods: Publish this folder as a mod (from the command palette, or a folder's menu in the Explorer). */
  async publishFolder(arg?: unknown): Promise<void> {
    try {
      await this.run(arg instanceof vscode.Uri ? arg : undefined);
    } catch (err) {
      this.host.log(`publish: ${message(err)}`);
      void vscode.window.showErrorMessage(`EDGEmods: ${message(err)}`);
    }
  }

  private async run(given?: vscode.Uri): Promise<void> {
    if (!(await this.host.signedIn())) {
      const c = await vscode.window.showInformationMessage('Sign in to EDGEmods to publish a mod.', 'Sign in');
      if (!c || !(await this.host.signIn()) || !(await this.host.signedIn())) return;
    }
    const folder = given ?? (await this.pickFolder());
    if (!folder) return;
    const redcode = await redcodeApi();
    const open = redcode?.project();
    const project = open && sameDir(open.dir, folder.fsPath) ? open : undefined;

    // 1. The folder on GitHub.
    const git = await gitApi();
    if (!git) throw new Error('VS Code\'s Git support is turned off, and publishing needs it. Turn on the built-in Git extension.');
    let repo = git.getRepository(folder) ?? (await git.openRepository?.(folder)) ?? null;
    let fullName = repo ? publishRemote(repo.state.remotes) : undefined;
    if (!fullName) {
      if (!(await this.toGitHub(folder))) return;
      repo = git.getRepository(folder) ?? (await git.openRepository?.(folder)) ?? null;
      fullName = repo ? publishRemote(repo.state.remotes) : undefined;
      if (!fullName) {
        void vscode.window.showWarningMessage('The folder is not on GitHub yet. When Publish to GitHub has finished, run EDGEmods: Publish this folder as a mod again.');
        return;
      }
    }
    if (repo && !(await this.allPushed(repo, fullName))) return;

    // 2. GitHub connected, and the App given the repository.
    const choice = await this.repoChoice(fullName);
    if (!choice) return;
    if (choice.modId) {
      const c = await vscode.window.showInformationMessage(`${fullName} is on EDGEmods already, as ${choice.modId}. A new version is a GitHub release tagged v plus its version, with edgemods.json updated: EDGEmods reads it from there.`, 'Open its page');
      if (c) await vscode.env.openExternal(vscode.Uri.parse(this.host.api().page(`/mods/${encodeURIComponent(choice.modId)}`)));
      return;
    }
    if (choice.why) throw new Error(`${fullName} cannot be published: ${choice.why}`);

    // 3. The draft, in its tab: filled from the project when it is REDcode's open one.
    const draft = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `EDGEmods: reading ${fullName}` }, () => this.client.start(fullName!));
    const prefill = project && redcode ? await this.fromProject(project, redcode, draft, fullName) : undefined;
    if (project && redcode && !prefill) return;
    this.open(draft, folder.fsPath, repo, prefill);
  }

  /** The project's part: Pack when it is worth it, the zip of the pack, and the form's fields. Undefined: stopped. */
  private async fromProject(project: RedcodeProject, redcode: { pack(): Promise<unknown> }, draft: DraftView, fullName: string): Promise<Prefill | undefined> {
    let facts: ProjectFacts = await readProject(project);
    if (await packIsStale(project, facts.pack)) {
      const buttons = facts.pack ? ['Pack', 'Use the last pack'] : ['Pack'];
      const c = await vscode.window.showInformationMessage(
        facts.pack ? `${project.name} has changed since its last pack. Pack it now, so the release has the newest files?` : `${project.name} is not packed yet. The release file is made from the pack.`,
        { modal: true }, ...buttons,
      );
      if (!c) return undefined;
      if (c === 'Pack') {
        const before = facts.pack?.at;
        try {
          await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Packing ${project.name}` }, () => redcode.pack());
        } catch (err) {
          throw new Error(`The pack did not work: ${message(err)}`);
        }
        facts = await readProject(project);
        // REDcode says nothing in the window when there was nothing to pack (EDGEweb's run of test 15, 2027-01-01).
        if (!facts.pack || facts.pack.at === before) {
          void vscode.window.showWarningMessage(`Nothing was packed: ${project.name} has no files in source/archive or source/resources yet.${facts.pack ? ' The Publish tab offers the last pack.' : ' The Publish tab has no zip from the pack: add files in REDcode, Pack, then add the zip.'}`);
        }
      }
    }
    const { fields, from } = quickFill(draft.data, fullName.split('/')[1] ?? fullName, facts);
    let zip: Prefill['zip'];
    if (facts.pack) {
      const name = zipName(project.modName || project.name, fields.version ?? draft.data.version ?? '1.0.0');
      const path = join(this.context.globalStorageUri.fsPath, 'publish', draft.id.replace(/[^A-Za-z0-9_-]/g, '_'), 'zips', name);
      await rm(dirname(path), { recursive: true, force: true });
      const made = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `EDGEmods: zipping the pack as ${name}` }, () => zipPacked(project.packed, path));
      zip = { path, name, size: made.bytes };
      this.host.log(`publish: zipped ${made.files} packed files of ${project.name} as ${name} (${made.bytes} bytes)`);
    }
    return { fields, from, card: facts.card ? join(project.dir, ...facts.card.split('/')) : undefined, zip };
  }

  private async pickFolder(): Promise<vscode.Uri | undefined> {
    const folders = vscode.workspace.workspaceFolders ?? [];
    if (!folders.length) {
      const c = await vscode.window.showInformationMessage('Open your mod\'s folder in VS Code first, then publish it.', 'Open Folder');
      if (c) await vscode.commands.executeCommand('workbench.action.files.openFolder');
      return undefined;
    }
    if (folders.length === 1) return folders[0].uri;
    return (await vscode.window.showWorkspaceFolderPick({ placeHolder: 'Which folder is the mod?' }))?.uri;
  }

  /**
   * A folder not on GitHub: what stays out of the repository is shown and written into .gitignore (source/raw by the
   * owner's rule, 2026-12-10; Pack's output, logs, tools' own files; only what the folder has), then VS Code's own
   * Publish to GitHub.
   */
  private async toGitHub(folder: vscode.Uri): Promise<boolean> {
    const root = folder.fsPath;
    const ignore = join(root, '.gitignore');
    const text = await readFile(ignore, 'utf8').catch(() => '');
    const rules = await rulesFor(root, text);
    if (rules.length) {
      const c = await vscode.window.showInformationMessage(
        'Leave these out of the mod\'s repository? Recommended: players get the mod from the release zip, and nobody else needs these.',
        { modal: true, detail: rules.map((r) => `${r.line}  ${r.why}`).join('\n') },
        'Leave them out', 'Include them',
      );
      if (!c) return false;
      if (c === 'Leave them out') await appendFile(ignore, ignoreBlock(text, rules));
    }
    const c = await vscode.window.showInformationMessage(
      `${vscode.workspace.asRelativePath(folder)} is not on GitHub yet. VS Code's own Publish to GitHub puts it there with your GitHub sign-in. Choose a public repository: mods on EDGEmods live in public ones.`,
      { modal: true }, 'Publish to GitHub',
    );
    if (!c) return false;
    await vscode.commands.executeCommand('github.publish', folder);
    return true;
  }

  /** EDGEmods reads the mod from GitHub: offer a push, and say so about changes not committed. */
  private async allPushed(repo: GitRepository, fullName: string): Promise<boolean> {
    await repo.status().catch(() => undefined);
    const ahead = repo.state.HEAD?.ahead ?? 0;
    const changed = repo.state.workingTreeChanges.length + repo.state.indexChanges.length + (repo.state.untrackedChanges?.length ?? 0);
    if (!ahead && !changed) return true;
    const parts = [ahead ? `${ahead} commit${ahead === 1 ? '' : 's'} not pushed` : '', changed ? `${changed} change${changed === 1 ? '' : 's'} not committed` : ''].filter(Boolean).join(' and ');
    const buttons = ahead && !changed ? ['Push, then go on', 'Go on without them'] : ['Open Source Control', 'Go on without them'];
    const c = await vscode.window.showWarningMessage(`This folder has ${parts}. EDGEmods reads the mod from ${fullName} on GitHub, so those are not part of it.`, { modal: true }, ...buttons);
    if (c === 'Push, then go on') {
      await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'EDGEmods: pushing to GitHub' }, () => repo.push());
      return true;
    }
    if (c === 'Open Source Control') {
      await vscode.commands.executeCommand('workbench.view.scm');
      return false;
    }
    return c === 'Go on without them';
  }

  /** The repository as EDGEmods sees it, once GitHub is connected and the App can reach it; asks the modder until then. */
  private async repoChoice(fullName: string): Promise<PublishRepo | undefined> {
    for (;;) {
      const status = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'EDGEmods: asking about your repositories' }, () => this.client.status());
      if (!status.github) {
        const c = await vscode.window.showInformationMessage(
          `${status.problem ? `${status.problem} ` : ''}Connect your GitHub account to EDGEmods first, once: EDGEmods' Add a mod page opens in your browser, with Connect GitHub.`,
          { modal: true }, 'Open Add a mod', 'I have connected it',
        );
        if (!c) return undefined;
        if (c === 'Open Add a mod') await vscode.env.openExternal(vscode.Uri.parse(status.connectUrl));
        continue;
      }
      const found = status.repos.find((r) => r.fullName.toLowerCase() === fullName.toLowerCase());
      if (found) return found;
      const c = await vscode.window.showInformationMessage(
        `Give the EDGEmods App access to ${fullName} on GitHub. It writes only to the repositories you choose.`,
        { modal: true }, ...(status.installUrl ? ['Open GitHub'] : []), 'I have given it access',
      );
      if (!c) return undefined;
      if (c === 'Open GitHub' && status.installUrl) await vscode.env.openExternal(vscode.Uri.parse(status.installUrl));
    }
  }

  private open(draft: DraftView, folder: string, repo: GitRepository | null, prefill?: Prefill): void {
    const known = this.panels.get(draft.id);
    if (known) return known.reveal(prefill);
    const panel = new PublishPanel(this.context, this.host, () => this.client, draft, folder, repo, () => this.panels.delete(draft.id), prefill);
    this.panels.set(draft.id, panel);
  }
}

/** The Publish tab for one draft. Its page draws from data (media/publish.js), with textContent only. */
class PublishPanel {
  private readonly panel: vscode.WebviewPanel;
  private readonly pageFile: string;
  private readonly subs: vscode.Disposable[] = [];
  /** Archives found in the mod's folder: the only paths the tab may ask to upload by name. */
  private archives: { path: string; name: string; size: number; where: string }[] = [];
  private prefilled = false;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly host: PublishHost,
    private readonly client: () => PublishClient,
    private draft: DraftView,
    private readonly folder: string,
    private readonly repo: GitRepository | null,
    private readonly gone: () => void,
    private prefill?: Prefill,
  ) {
    this.pageFile = join(context.globalStorageUri.fsPath, 'publish', draft.id.replace(/[^A-Za-z0-9_-]/g, '_'), 'page.md');
    this.panel = vscode.window.createWebviewPanel(Publisher.viewType, `Publish ${draft.data.name || draft.repo}`, vscode.ViewColumn.Active, webviewOptions(context.extensionUri));
    this.panel.iconPath = { light: vscode.Uri.joinPath(context.extensionUri, 'images', 'tab-light.svg'), dark: vscode.Uri.joinPath(context.extensionUri, 'images', 'tab-dark.svg') };
    const site = host.api().site;
    this.panel.webview.html = shell(this.panel.webview, context.extensionUri, site, {
      title: 'Publish', script: 'publish.js', bodyClass: 'pubtab',
      data: { repo: draft.repo },
      body: `<main class="wrap pub"><p class="busy dim" role="status" aria-live="polite"></p><div class="problem" hidden role="alert"></div><div class="form"></div><p class="foot dim">From <b>${esc(draft.repo)}</b> on GitHub. Each section saves on its own; nothing reaches GitHub but the files until you press Publish.</p></main>`,
    });
    this.subs.push(
      this.panel.webview.onDidReceiveMessage((m) => void this.received(m)),
      vscode.workspace.onDidSaveTextDocument((doc) => {
        if (doc.uri.fsPath === this.pageFile) void this.step('Saving the page', () => this.client().save(this.draft.id, 'page', { page: doc.getText(), source: 'editor' }));
      }),
    );
    this.panel.onDidDispose(() => {
      this.subs.forEach((s) => s.dispose());
      this.gone();
    });
  }

  /** Brings the tab forward; a new prefill (Publish... again from the project) is applied as on opening. */
  reveal(prefill?: Prefill): void {
    this.panel.reveal();
    if (prefill) {
      this.prefill = prefill;
      void this.applyPrefill();
    }
  }

  /**
   * The project's fields, once: saved as the details section (the site checks them as it does the form's), its card
   * when the draft has none, then a word on what was filled from where. The zip stays in the tab's list for the modder
   * to add with one click: nothing goes to GitHub unasked.
   */
  private async applyPrefill(): Promise<void> {
    const p = this.prefill;
    if (!p) return;
    this.prefill = { ...p, fields: {}, from: {}, card: undefined };
    const filled = Object.keys(p.fields);
    if (filled.length) await this.step('Filling in from the project', () => this.client().save(this.draft.id, 'details', detailsFields(this.draft.data, p.fields)));
    let card = false;
    if (p.card && !this.draft.data.card) {
      try {
        this.draft = await this.client().card(this.draft.id, p.card);
        card = true;
        await this.send();
      } catch (err) {
        this.host.log(`publish ${this.draft.repo}: the project's picture ${p.card} was not taken as the card: ${message(err)}`);
      }
    }
    const words = filled.map((k) => `${k === 'authorName' ? 'author' : k} (from ${p.from[k]})`);
    if (card) words.push('the card picture');
    if (words.length || p.zip) {
      void vscode.window.showInformationMessage(
        `Filled in from the project: ${words.length ? words.join(', ') : 'nothing new'}.${p.zip ? ` The pack is zipped as ${p.zip.name}: add it in the Files section.` : ''} Check everything before you publish.`,
      );
    }
  }

  private post(m: Record<string, unknown>): void {
    void this.panel.webview.postMessage(m);
  }

  private async send(): Promise<void> {
    let releaseFiles: unknown[] = [];
    try {
      releaseFiles = (await this.client().releaseFiles(this.draft.id)).files;
    } catch {
      // The repository's releases could not be read just now: the tab offers the folder's files only.
    }
    const zip = this.prefill?.zip;
    const found = (await findArchives(this.folder)).map(({ path, name, size }) => ({ path, name, size, where: vscode.workspace.asRelativePath(path) }));
    this.archives = [...(zip ? [{ ...zip, where: 'Zipped from the pack' }] : []), ...found.filter((a) => a.path !== zip?.path)];
    this.post({ type: 'draft', draft: this.draft, archives: this.archives.map(({ name, size, where }) => ({ name, size, where })), releaseFiles });
  }

  /** One step: busy line, the site's call, the draft drawn again; the site's words when it says no. */
  private async step(busy: string, fn: () => Promise<DraftView | void>): Promise<void> {
    this.post({ type: 'busy', text: `${busy}…` });
    try {
      const next = await fn();
      if (next) this.draft = next;
      this.panel.title = `Publish ${this.draft.data.name || this.draft.repo}`;
      await this.send();
      this.post({ type: 'busy', text: '' });
    } catch (err) {
      this.host.log(`publish ${this.draft.repo}: ${message(err)}`);
      this.post({ type: 'problem', text: message(err) });
      if (err instanceof ApiError && err.code === 'not-found') this.panel.dispose();
    }
  }

  private async received(m: unknown): Promise<void> {
    if (!m || typeof m !== 'object') return;
    const msg = m as Record<string, unknown>;
    const fields = (): Record<string, string> => Object.fromEntries(Object.entries((msg.fields as Record<string, unknown>) ?? {}).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k.slice(0, 40), (v as string).slice(0, 2000)]));
    switch (msg.type) {
      case 'ready':
        await this.send();
        if (!this.prefilled) {
          this.prefilled = true;
          await this.applyPrefill();
        }
        return;
      case 'details':
      case 'requirements':
      case 'files':
        return this.step('Saving', () => this.client().save(this.draft.id, msg.type as 'details', fields()));
      case 'pickCard': {
        const [file] = (await vscode.window.showOpenDialog({ title: 'The card picture: 2:1, at least 640 × 320', canSelectMany: false, defaultUri: vscode.Uri.file(this.folder), filters: { Pictures: ['png', 'jpg', 'jpeg', 'webp'] } })) ?? [];
        if (file) await this.step('Sending the card', () => this.client().card(this.draft.id, file.fsPath));
        return;
      }
      case 'addArchive': {
        const found = this.archives.find((a) => a.name === msg.name && a.where === msg.where);
        if (found) await this.upload(found.path);
        return;
      }
      case 'pickArchive': {
        const files = (await vscode.window.showOpenDialog({ title: 'The mod\'s zips, laid out like the game folder', canSelectMany: true, defaultUri: vscode.Uri.file(this.folder), filters: { Archives: ['zip', '7z'] } })) ?? [];
        for (const f of files) await this.upload(f.fsPath);
        return;
      }
      case 'copy':
        if (typeof msg.asset === 'number') await this.step('Copying the file from the release', () => this.client().copy(this.draft.id, msg.asset as number));
        return;
      case 'source':
        if (msg.source === 'readme') return this.step('Saving', () => this.client().save(this.draft.id, 'page', { page: this.draft.page, source: 'readme' }));
        await this.step('Saving', () => this.client().save(this.draft.id, 'page', { page: this.draft.page, source: 'editor' }));
        return this.openPage();
      case 'openPage':
        return this.openPage();
      case 'copyReadme':
        await this.step('Copying your README', () => this.client().copyReadme(this.draft.id));
        return this.writePage(true);
      case 'addPicture':
        return this.addPicture();
      case 'publish':
        return this.publish();
      case 'discard':
        return this.discard();
      case 'site':
        await vscode.env.openExternal(vscode.Uri.parse(this.host.api().page('/publish')));
        return;
    }
  }

  private async upload(path: string): Promise<void> {
    const name = path.split(/[\\/]/).pop() ?? path;
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `EDGEmods: sending ${name} to the draft release on GitHub` }, () => this.step(`Sending ${name}`, () => this.client().upload(this.draft.id, path)));
  }

  /** The page's file, kept by the extension; filled from the draft unless it is open with changes not saved. */
  private async writePage(force = false): Promise<void> {
    const open = vscode.workspace.textDocuments.find((d) => d.uri.fsPath === this.pageFile);
    if (open?.isDirty) {
      if (force) void vscode.window.showWarningMessage('The page has changes not saved, so the README was not copied over it. Save or close it first, then copy again.');
      return;
    }
    await mkdir(dirname(this.pageFile), { recursive: true });
    const current = await readFile(this.pageFile, 'utf8').catch(() => undefined);
    if (current === this.draft.page) return;
    if (open) {
      const edit = new vscode.WorkspaceEdit();
      edit.replace(open.uri, new vscode.Range(0, 0, open.lineCount, 0), this.draft.page);
      await vscode.workspace.applyEdit(edit);
      await open.save();
    } else {
      await writeFile(this.pageFile, this.draft.page, 'utf8');
    }
  }

  private async openPage(): Promise<void> {
    await this.writePage();
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(this.pageFile));
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preview: false });
    void vscode.window.showInformationMessage('Write the mod page here, in markdown. Saving sends it to your draft on EDGEmods. Add pictures from the Publish tab.');
  }

  private async addPicture(): Promise<void> {
    const [file] = (await vscode.window.showOpenDialog({ title: 'A picture for the page', canSelectMany: false, defaultUri: vscode.Uri.file(this.folder), filters: { Pictures: ['png', 'jpg', 'jpeg', 'webp'] } })) ?? [];
    if (!file) return;
    this.post({ type: 'busy', text: 'Sending the picture…' });
    let url: string;
    try {
      url = await this.client().image(this.draft.id, file.fsPath);
    } catch (err) {
      return void this.post({ type: 'problem', text: message(err) });
    }
    await this.writePage();
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(this.pageFile));
    const editor = await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preview: false });
    const alt = file.path.split('/').pop()!.replace(/\.[^.]*$/, '').replace(/[[\]]/g, '');
    const at = editor.selection.active;
    await editor.edit((e) => e.insert(at, `\n![${alt}](${url})\n`));
    await doc.save();
    this.post({ type: 'busy', text: '' });
  }

  private async publish(): Promise<void> {
    const open = vscode.workspace.textDocuments.find((d) => d.uri.fsPath === this.pageFile);
    if (open?.isDirty) await open.save();
    const d = this.draft.data;
    const c = await vscode.window.showWarningMessage(
      `Publish ${d.name} ${d.version} on EDGEmods?`,
      { modal: true, detail: `EDGEmods makes one commit in ${this.draft.repo} (edgemods.json, the card and the page), turns the draft release into v${d.version}, and lists the mod at once as "New: checking files". Downloads open when the release passes its check, malware scan included.` },
      'Publish',
    );
    if (c !== 'Publish') return;
    this.post({ type: 'busy', text: 'Publishing…' });
    let done: { id: string; url: string };
    try {
      done = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `EDGEmods: publishing ${d.name} ${d.version}` }, () => this.client().publish(this.draft.id));
    } catch (err) {
      this.host.log(`publish ${this.draft.repo}: ${message(err)}`);
      return void this.post({ type: 'problem', text: message(err) });
    }
    this.host.log(`published ${done.id} ${d.version} from ${this.draft.repo}`);
    this.panel.dispose();
    const buttons = ['Open its page', ...(this.repo ? ['Get the new commit'] : [])];
    const pick = await vscode.window.showInformationMessage(`Published ${d.name} ${d.version} on EDGEmods. It shows as "New: checking files" until its release passes the check. EDGEmods made a commit on GitHub: get it into this folder with a pull.`, ...buttons);
    if (pick === 'Open its page') await vscode.env.openExternal(vscode.Uri.parse(done.url));
    if (pick === 'Get the new commit') await this.repo?.pull().catch((err: unknown) => vscode.window.showErrorMessage(`The pull did not work: ${message(err)}`));
  }

  private async discard(): Promise<void> {
    const c = await vscode.window.showWarningMessage(`Discard the draft for ${this.draft.repo}?`, { modal: true, detail: 'The draft and its draft release on GitHub, with the files sent to it, are deleted. Your folder is not touched.' }, 'Discard');
    if (c !== 'Discard') return;
    try {
      await this.client().discard(this.draft.id);
    } catch (err) {
      return void this.post({ type: 'problem', text: message(err) });
    }
    this.panel.dispose();
    void vscode.window.showInformationMessage(`The draft for ${this.draft.repo} is discarded.`);
  }
}
