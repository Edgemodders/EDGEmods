// The EDGEmods extension (docs/design.md, "The EDGEmods extension"). R4a: signing in, the account in the status bar
// and VS Code's Accounts menu, choosing a username, and openLink for EDGEdeck's edgemods: links. R4b: the side panel
// (search and lists), a mod's page in an editor tab, likes, reports and manual downloads. R4c: installing a mod with
// its requirements through EDGEdeck (src/install.ts), from a mod's tab, a command, a link or the MCP server.
//
// Nothing here calls the network until the person asks for something that needs it: the status bar shows the
// account EDGEmods last named, from secret storage.

import { exec, execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { basename } from 'node:path';
import * as vscode from 'vscode';
import { BrowseView } from './browse.js';
import { Api, ApiError, EDGEDB_SCOPE, EDITOR_SCHEMES, PassKeeper, parseInstallPath, parseLink, Session, siteOf, SignedOutError, SIGN_IN_WAIT_MS, USERNAME_PATTERN, USERNAME_RULE, type Account, type InstallLink, type Me, type Method } from './core/index.js';
import { addLine, connect, findAssistants, SERVER, stateOf, titled, withCommands, type Assistant, type Run, type Runner } from './core/index.js';
import { Downloads } from './downloads.js';
import { Installer } from './install.js';
import { ModPanels } from './modPanel.js';
import { Publisher } from './publish.js';
import { startAssistants } from './assistants.js';
import { ProjectView } from './project.js';

const PROVIDER = 'edgemods';
const DEFAULT_SITE = 'https://edgemods.ai';

/** What activate() returns: EDGEdeck calls openLink with the whole edgemods: link (EDGEdeck 0.33.0 and newer). */
export interface EdgemodsApi {
  apiVersion: 1;
  openLink(url: string): Promise<void>;
}

let log: vscode.OutputChannel;

export function activate(context: vscode.ExtensionContext): EdgemodsApi {
  log = vscode.window.createOutputChannel('EDGEmods');
  const accounts = new Accounts(context);
  const host = {
    api: () => accounts.api,
    signedIn: () => accounts.session.signedIn(),
    signIn: () => accounts.signIn(),
    log: (line: string) => log.appendLine(line),
  };
  const downloads = new Downloads(context, host);
  const installer = new Installer(context, { ...host, showLog: () => log.show(true), changed: () => panels.refreshAll() }, downloads);
  const install = (link: InstallLink | undefined): Promise<void> => (link ? installer.install({ mod: link.mod, version: link.version }) : Promise.resolve());
  const panels: ModPanels = new ModPanels(context.extensionUri, {
    ...host,
    install: (url) => install(parseLink(url)),
    deckState: (id) => installer.state(id),
    download: (mod, version, file) => downloads.save(mod, version, file ? [file] : undefined),
    browse: (f) => browse.show(f),
  });
  const browse = new BrowseView(context.extensionUri, { ...host, openMod: (id) => panels.open(id) }, context.globalState);
  const publisher = new Publisher(context, host);
  // The Project view (src/project.ts): REDcode's open project, with Pack, Publish... and Open in REDcode.
  const projectView = new ProjectView({ ...host, publish: (folder) => publisher.publishFolder(folder) });
  void projectView.start();
  // Publishing through an assistant: the MCP server asks through the broker, the modder says yes here (assistants.ts).
  void startAssistants(context, host, projectView);
  context.subscriptions.push(
    accounts.onDidChangeAccount(() => {
      panels.refreshAll();
      browse.refresh();
    }),
    vscode.window.registerWebviewViewProvider(BrowseView.id, browse),
    vscode.window.registerWebviewPanelSerializer(ModPanels.viewType, panels),
    // Search and Filter in the Mods view (src/browse.ts). edgemods.findMod keeps its id; it is Search... now.
    vscode.commands.registerCommand('edgemods.findMod', () => searchCommand(browse)),
    // The same Search, drawn filled while a search is on, as Filter's funnel is (the owner's rule, 2026-12-28).
    vscode.commands.registerCommand('edgemods.findModChange', () => searchCommand(browse)),
    vscode.commands.registerCommand('edgemods.clearSearch', () => browse.clearSearch()),
    vscode.commands.registerCommand('edgemods.filter', () => filterCommand(browse)),
    vscode.commands.registerCommand('edgemods.filterChange', () => filterCommand(browse)),
    vscode.commands.registerCommand('edgemods.clearFilter', () => browse.clearFilter()),
    vscode.commands.registerCommand('edgemods.openMod', (id: unknown) => (typeof id === 'string' ? panels.open(id) : findMod(accounts, 'Open a mod on EDGEmods', (m) => panels.open(m)))),
    vscode.commands.registerCommand('edgemods.installMod', () => findMod(accounts, 'Install a mod from EDGEmods', (id) => installer.install({ mod: id }))),
    vscode.commands.registerCommand('edgemods.refresh', () => {
      browse.refresh();
      panels.refreshAll();
    }),
    ...registerMcp(context, () => accounts.api.site),
    vscode.commands.registerCommand('edgemods.mcpSetup', () => connectAssistant(context, accounts.api.site)),
    // Publishing from VS Code (src/publish.ts): the folder's mod, through the website's Add a mod steps.
    vscode.commands.registerCommand('edgemods.publish', (uri?: unknown) => publisher.publishFolder(uri)),
    projectView,
    vscode.window.registerTreeDataProvider(ProjectView.id, projectView),
    vscode.commands.registerCommand('edgemods.project.pack', () => projectView.pack()),
    vscode.commands.registerCommand('edgemods.project.publish', () => projectView.publish()),
    vscode.commands.registerCommand('edgemods.project.openInRedcode', () => projectView.openInRedcode()),
    vscode.commands.registerCommand('edgemods.project.refresh', () => projectView.refresh(true)),
    log,
    accounts,
    vscode.authentication.registerAuthenticationProvider(PROVIDER, 'EDGEmods', accounts, { supportsMultipleAccounts: false }),
    vscode.window.registerUriHandler({
      handleUri: (uri) => {
        // vscode://edgemodders.edgemods/install/<mod>/<version>, from the MCP server's mods_install: a request only.
        if (uri.path.startsWith('/install/')) {
          const link = parseInstallPath(uri.path);
          log.appendLine(`install link: ${link ? `${link.mod} ${link.version}` : 'not understood'}`);
          if (!link) void vscode.window.showErrorMessage('That EDGEmods install link is not one this version of the EDGEmods extension understands. Updating the extension may help.');
          else void panels.open(link.mod, 'files').then(() => install(link));
          return;
        }
        // vscode://edgemodders.edgemods/publish?folder=<path>, from mods_publish: a request only. A folder that is not
        // open in VS Code is not taken (the modder picks one); every step after asks the modder.
        if (uri.path === '/publish') {
          const asked = new URLSearchParams(uri.query).get('folder');
          const folder = asked ? vscode.Uri.file(asked) : undefined;
          const open = folder && vscode.workspace.getWorkspaceFolder(folder) ? folder : undefined;
          log.appendLine(`publish link: ${asked ? (open ? 'a folder open in VS Code' : 'a folder not open in VS Code, so the modder picks') : 'no folder'}`);
          void publisher.publishFolder(open);
          return;
        }
        void accounts.handleUri(uri);
      },
    }),
    vscode.commands.registerCommand('edgemods.signIn', () => accounts.signIn()),
    vscode.commands.registerCommand('edgemods.signOut', () => accounts.signOut()),
    vscode.commands.registerCommand('edgemods.chooseUsername', () => accounts.chooseUsername()),
    vscode.commands.registerCommand('edgemods.account', () => accounts.menu()),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('edgemods.site')) {
        void accounts.siteChanged().then(() => {
          browse.draw();
          panels.refreshAll();
        });
      }
    }),
    context.secrets.onDidChange((e) => {
      if (e.key === accounts.session.key) void accounts.refreshView();
    }),
  );
  void accounts.refreshView();
  return { apiVersion: 1, openLink: (url) => openLink(panels, install, url) };
}

export function deactivate(): void {}

// ---- the MCP server (dist/mcp.js): finding mods for assistants ----

/** mods_install asks this editor by its own link scheme (vscode, vscode-insiders, cursor, ...). */
function mcpArgs(context: vscode.ExtensionContext, site: string): string[] {
  const editor = EDITOR_SCHEMES.includes(vscode.env.uriScheme) ? ['--editor', vscode.env.uriScheme] : [];
  return [vscode.Uri.joinPath(context.extensionUri, 'dist', 'mcp.js').fsPath, '--site', site, ...editor];
}

/**
 * Registers the server with VS Code's own MCP support (1.101 and newer), so the agents VS Code hosts see the EDGEmods
 * tools with no setup; VS Code's own binary runs it as Node. Older VS Code: nothing. The same way as EDGEdeck.
 */
function registerMcp(context: vscode.ExtensionContext, site: () => string): vscode.Disposable[] {
  const lm = (vscode as unknown as { lm?: { registerMcpServerDefinitionProvider?: (id: string, p: unknown) => vscode.Disposable } }).lm;
  const Def = (vscode as unknown as { McpStdioServerDefinition?: new (label: string, command: string, args: string[], env: Record<string, string>, version?: string) => unknown }).McpStdioServerDefinition;
  if (!lm?.registerMcpServerDefinitionProvider || !Def) return [];
  const changed = new vscode.EventEmitter<void>();
  const version = String((context.extension.packageJSON as { version?: string }).version ?? '0.0.0');
  return [
    changed,
    lm.registerMcpServerDefinitionProvider('edgemods.mcp', {
      onDidChangeMcpServerDefinitions: changed.event,
      provideMcpServerDefinitions: () => [new Def('EDGEmods', process.execPath, mcpArgs(context, site()), { ELECTRON_RUN_AS_NODE: '1' }, version)],
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('edgemods.site')) changed.fire();
    }),
  ];
}

/** Node 20 or later on the PATH, for an assistant to run the server with; else VS Code's own binary as Node. */
function serverRunner(): Promise<Runner> {
  return new Promise((resolve) => {
    execFile('node', ['--version'], { windowsHide: true, timeout: 10000 }, (err, out) => {
      const major = Number(/^v(\d+)/.exec(String(out).trim())?.[1] ?? 0);
      resolve(!err && major >= 20 ? { command: 'node', env: {} } : { command: process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } });
    });
  });
}

/**
 * "EDGEmods: Connect an Assistant (MCP)...": a "Connect ..." row for each assistant found on the PC (Claude Code and
 * Codex through their own commands; Claude Desktop, Gemini CLI, Cursor, Windsurf and OpenCode by an entry in their own
 * settings file, after a backup), a "Copy the ..." row for each, then the rows for any MCP client, last. The pattern
 * every EDGE tool follows (the owner, 2026-12-26 and 2026-12-27; built in EDGEfx first, src/core/connect.ts is its
 * copy): a plugin that already carries the server is said, and nothing is added beside it. EDGEMODS_CONNECT_HOME
 * points it at a scratch home folder, for tests.
 */
async function connectAssistant(context: vscode.ExtensionContext, site: string): Promise<void> {
  const args = mcpArgs(context, site);
  const file = args[0];
  const home = process.env.EDGEMODS_CONNECT_HOME || homedir();
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const plain: Run = (line, cwd) =>
    new Promise((resolve) => exec(line, { windowsHide: true, timeout: 60000, ...(cwd ? { cwd } : {}) }, (err, stdout, stderr) => resolve({ ok: !err, out: `${stdout}${stderr}`.trim() })));
  const shell = await withCommands(home, plain);
  const [run, found] = await Promise.all([serverRunner(), findAssistants(home, shell, folder)]);
  const editorsNode = run.command === process.execPath;
  // What the editor's own registration gives, said only where it is true: VS Code's own chat reads it, and only with
  // AI features on (EDGEkit turns them off: chat.disableAIFeatures). Claude Code never reads it, in any editor.
  const editorMcp = !!(vscode as unknown as { lm?: { registerMcpServerDefinitionProvider?: unknown } }).lm?.registerMcpServerDefinitionProvider;
  const chatOn = editorMcp && vscode.workspace.getConfiguration('chat').get<boolean>('disableAIFeatures') !== true;
  const inEditor = chatOn ? "VS Code's own chat already sees EDGEmods' tools. For any other assistant, pick one below." : "Pick how to connect an assistant to EDGEmods' tools.";
  type Row = vscode.QuickPickItem & { act: 'connect' | 'copy' | 'json' | 'reveal'; who?: Assistant };
  const rows: Row[] = [
    ...found.map((a): Row => ({
      label: `$(plug) Connect ${a.name}`,
      description: stateOf(a),
      detail: a.connected.plugin && (a.connected.user || a.connected.here)
        ? 'Every tool runs twice. Pick it for the line that removes EDGEmods\' own entry, leaving the plugin\'s.'
        : a.connected.plugin
        ? `Nothing to do: the plugin brings EDGEmods' tools to ${a.name}. A second registration would run every tool twice.`
        : a.config
        ? `Writes EDGEmods' entry into ${a.config}, after keeping a copy of the file beside it. Every other entry stays.`
        : `Registers EDGEmods for every ${a.name} session, replacing an older registration. Then start a new ${a.name} session.`,
      act: 'connect', who: a,
    })),
    ...found.filter((a) => !a.connected.plugin).map((a): Row => a.config
      ? { label: `$(json) Copy the ${a.name} entry`, description: 'to add it yourself', detail: `The same entry, to paste into ${basename(a.config)}.`, act: 'copy', who: a }
      : { label: `$(terminal) Copy the ${a.name} command`, description: 'to run it yourself', detail: 'The same registration, as one line to paste in a terminal.', act: 'copy', who: a }),
    { label: '$(json) Copy a JSON entry', description: 'for other MCP clients', detail: 'The server entry for a client\'s MCP settings file.', act: 'json' },
    { label: '$(file) Reveal the server file', description: file, detail: `Any MCP client can run it with Node 20 or later: node mcp.js --site ${site}.`, act: 'reveal' },
  ];
  const picked = await vscode.window.showQuickPick(rows, { title: 'EDGEmods: Connect an Assistant (MCP)', placeHolder: inEditor });
  if (!picked) return;
  const node = editorsNode ? " It runs with VS Code's own Node, since Node 20 or later isn't on the PATH: connect again if VS Code moves." : '';
  // The server's file is inside the extension's own folder, which changes with each update.
  const moves = ' Connect again after the EDGEmods extension updates: its server moves with it.';

  if (picked.act === 'reveal') {
    await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(file));
    return;
  }
  if (picked.act === 'json') {
    await vscode.env.clipboard.writeText(JSON.stringify({ [SERVER]: { command: run.command, args, ...(Object.keys(run.env).length ? { env: run.env } : {}) } }, null, 2));
    void vscode.window.showInformationMessage(`Copied the JSON entry for EDGEmods' server.${node}${moves}`);
    return;
  }
  const a = picked.who!;
  const line = addLine(a.id, run, args);
  if (picked.act === 'copy') {
    await vscode.env.clipboard.writeText(line);
    void vscode.window.showInformationMessage(a.config ? `Copied. Add it to ${a.config}, then start ${a.name} again.${node}${moves}` : `Copied. Paste it in a terminal, then start a new ${a.name} session.${node}${moves}`);
    log.appendLine(`MCP: ${line}`);
    return;
  }

  log.appendLine(a.config ? `MCP: EDGEmods' entry for ${a.config}` : `MCP: ${line}`);
  const result = await connect(a, shell, run, args, folder);
  if (result.removed.length) log.appendLine(`MCP: removed EDGEmods' earlier registration with ${a.name} (${result.removed.join(', ')})`);
  log.appendLine(`MCP: ${result.said}`);
  if (result.ok) {
    void vscode.window.showInformationMessage(`${result.said}${node}${moves}`);
    return;
  }
  if (a.connected.plugin) {
    if (!result.copy) {
      void vscode.window.showInformationMessage(result.said);
      return;
    }
    // Connected twice: the modder's own entry is theirs to remove, so the line is only copied.
    if ((await vscode.window.showWarningMessage(titled(result.said), 'Copy the Remove Command')) === 'Copy the Remove Command') await vscode.env.clipboard.writeText(result.copy);
    return;
  }
  const copyIt = a.config ? 'Copy the Entry' : 'Copy the Command';
  const choice = await vscode.window.showWarningMessage(titled(result.said), copyIt, 'Show Log');
  if (choice === copyIt) await vscode.env.clipboard.writeText(result.copy ?? line);
  if (choice === 'Show Log') log.show();
}

/** EDGEdeck hands over an edgemods: link (the website's Mod manager button): the mod's tab, then the install. */
async function openLink(panels: ModPanels, install: (link: InstallLink) => Promise<void>, url: string): Promise<void> {
  const link = parseLink(url);
  log.appendLine(`link: ${link ? `${link.action} ${link.mod} ${link.version}` : 'not understood'}`);
  if (!link) {
    void vscode.window.showErrorMessage('That EDGEmods link is not one this version of the EDGEmods extension understands. Updating the extension may help.');
    return;
  }
  await panels.open(link.mod, 'files');
  await install(link);
}

/** Search...: asks for words; the hits land in the Mods view and stay until Clear the Search. */
async function searchCommand(browse: BrowseView): Promise<void> {
  const q = await vscode.window.showInputBox({
    title: 'Search EDGEmods',
    prompt: 'Loose words from a mod\'s name, description, tags or author. The hits show in the Mods view. Empty clears the Search.',
    placeHolder: 'Words to search for',
    value: browse.searchText,
  });
  if (q === undefined) return;
  if (q.trim()) await browse.setSearch(q);
  else await browse.clearSearch();
}

/** The one Filter... box, while it is open. */
let filterBox: vscode.InputBox | undefined;

/**
 * Filter...: narrows the Mods view as you type, and what was typed stays on however the box closes (Enter, Escape,
 * or another box opening over it): the Filter stays until Clear the Filter or an empty box. Only one box at a time;
 * a Filter changed meanwhile in the panel or by Clear the Filter becomes the box's text.
 */
async function filterCommand(browse: BrowseView): Promise<void> {
  if (filterBox) {
    filterBox.show();
    return;
  }
  await vscode.commands.executeCommand(`${BrowseView.id}.focus`);
  const box = vscode.window.createInputBox();
  filterBox = box;
  box.title = 'Filter the Mods view';
  box.placeholder = 'Words in a mod\'s name';
  box.prompt = 'Every word must match, in any order, in a mod\'s name or id. It narrows what the view shows; it never adds mods. Empty clears the Filter.';
  box.value = browse.filterText;
  // Clicking into the narrowed list must not close the box.
  box.ignoreFocusOut = true;
  let typing = false;
  const follow = browse.onDidChangeFilter(({ text }) => {
    if (typing || box.value === text) return;
    box.value = text;
  });
  box.onDidChangeValue((v) => {
    // Already the view's Filter (an echo of the line above, if VS Code sends one): nothing to do.
    if (v === browse.filterText) return;
    typing = true;
    try {
      browse.setFilter(v);
    } finally {
      typing = false;
    }
  });
  box.onDidAccept(() => box.hide());
  box.onDidHide(() => {
    follow.dispose();
    if (filterBox === box) filterBox = undefined;
    box.dispose();
  });
  box.show();
}

/** Open a mod..., and Install a mod: a picker that searches as you type; picking one opens its tab, or installs it. */
async function findMod(accounts: Accounts, title: string, picked: (id: string) => unknown): Promise<void> {
  const pick = vscode.window.createQuickPick<vscode.QuickPickItem & { id?: string }>();
  pick.title = title;
  pick.placeholder = 'Type words from its name, description, tags or author';
  pick.matchOnDescription = true;
  pick.matchOnDetail = true;
  let asked = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const search = (q: string): void => {
    const ask = ++asked;
    pick.busy = true;
    accounts.api.search({ q, sort: q.trim() ? 'relevance' : 'updated' }).then((r) => {
      if (ask !== asked) return;
      pick.items = r.cards.length
        ? r.cards.map((c) => ({ label: c.name, description: `by ${c.author} · v${c.version}`, detail: c.summary, id: c.id, alwaysShow: true }))
        : [{ label: q.trim() ? 'No mods match those words' : 'No mods on EDGEmods yet', alwaysShow: true }];
    }, (err) => {
      if (ask === asked) pick.items = [{ label: `$(warning) ${err instanceof Error ? err.message : err}`, alwaysShow: true }];
    }).finally(() => {
      if (ask === asked) pick.busy = false;
    });
  };
  pick.onDidChangeValue((q) => {
    clearTimeout(timer);
    timer = setTimeout(() => search(q), 250);
  });
  pick.onDidAccept(() => {
    const id = pick.selectedItems[0]?.id;
    if (!id) return;
    pick.hide();
    void picked(id);
  });
  pick.onDidHide(() => {
    clearTimeout(timer);
    pick.dispose();
  });
  pick.show();
  search('');
}

/** The person's EDGEmods sign-in: VS Code's Accounts menu, the status bar and the commands. */
class Accounts implements vscode.AuthenticationProvider, vscode.Disposable {
  session: Session;
  api: Api;
  /** EDGEdb's pass, lent through VS Code's sessions with the scope `edgedb` (core/edgedb.ts). */
  private passes!: PassKeeper;
  /** The EDGEdb session last handed out, so a sign-out can say it is gone. */
  private lent?: vscode.AuthenticationSession;
  private readonly changed = new vscode.EventEmitter<vscode.AuthenticationProviderAuthenticationSessionsChangeEvent>();
  readonly onDidChangeSessions = this.changed.event;
  /** Someone signed in or out, or picked a new username: pages and lists show something else now. */
  readonly onDidChangeAccount = this.changed.event;
  private readonly status = vscode.window.createStatusBarItem('edgemods.account', vscode.StatusBarAlignment.Left, 50);
  private shown?: vscode.AuthenticationSession;
  /** A free username EDGEmods offered, until one is picked. */
  private suggestion?: string;

  constructor(private readonly context: vscode.ExtensionContext) {
    this.status.name = 'EDGEmods account';
    this.status.command = 'edgemods.account';
    ({ session: this.session, api: this.api, passes: this.passes } = this.connect());
  }

  dispose(): void {
    this.session.cancel();
    this.status.dispose();
    this.changed.dispose();
  }

  // ---- the site ----

  private connect(): { session: Session; api: Api; passes: PassKeeper } {
    const setting = vscode.workspace.getConfiguration('edgemods').get<string>('site', DEFAULT_SITE);
    const site = siteOf(setting);
    if (!site) void vscode.window.showWarningMessage(`The edgemods.site setting (${setting}) is not an https address, or http on this PC, so EDGEmods uses ${DEFAULT_SITE}.`);
    const session = new Session(site ?? DEFAULT_SITE, this.context.secrets);
    const api = new Api(session.site, fetch, (fresh) => this.token(fresh));
    return { session, api, passes: new PassKeeper(() => api.edgedbPass()) };
  }

  async siteChanged(): Promise<void> {
    this.session.cancel();
    ({ session: this.session, api: this.api, passes: this.passes } = this.connect());
    await this.refreshView();
  }

  /** An access token for the API; a refused refresh token means signed out, which the view then shows. */
  private async token(fresh: boolean): Promise<string | undefined> {
    try {
      return await this.session.accessToken({ fresh });
    } catch (err) {
      if (err instanceof SignedOutError) {
        await this.refreshView();
        void vscode.window.showWarningMessage('Your EDGEmods sign-in has ended. Sign in again.', 'Sign in').then((c) => c && this.signIn());
        return undefined;
      }
      throw err;
    }
  }

  // ---- signing in ----

  async signIn(): Promise<Account | undefined> {
    const method = await pickMethod();
    if (!method) return undefined;
    // Auth0 sends the browser to the site's landing page, which says what happened and hands the sign-in to this
    // editor's link handler (vscode://edgemodders.edgemods/auth); the state names the editor.
    const editor = vscode.env.uriScheme;
    if (!EDITOR_SCHEMES.includes(editor)) {
      void vscode.window.showErrorMessage(`EDGEmods: signing in from this editor (${editor}) is not supported yet. Sign in from VS Code.`);
      return undefined;
    }
    const redirectUri = `${this.session.site}/auth/vscode`;
    try {
      const { url, done } = await this.session.begin(redirectUri, method, editor);
      const opened = await vscode.env.openExternal(vscode.Uri.parse(url, true));
      if (!opened) throw new Error('VS Code could not open your browser.');
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'EDGEmods: finish signing in in your browser…', cancellable: true },
        (_p, cancel) => new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => this.session.cancel('The sign-in took too long. Try again.'), SIGN_IN_WAIT_MS);
          cancel.onCancellationRequested(() => this.session.cancel());
          done.then(resolve, reject).finally(() => clearTimeout(timer));
        }),
      );
    } catch (err) {
      const text = message(err);
      log.appendLine(`sign-in: ${text}`);
      if (text !== 'The sign-in was cancelled.') void vscode.window.showErrorMessage(`EDGEmods: ${text}`);
      return undefined;
    }
    const account = await this.loadAccount();
    if (account && !account.username) await this.chooseUsername();
    else if (account?.username) void vscode.window.showInformationMessage(`Signed in to EDGEmods as ${account.username}.`);
    return this.session.account();
  }

  /** The sign-in link from the site's landing page: vscode://edgemodders.edgemods/auth?code=…&state=… */
  async handleUri(uri: vscode.Uri): Promise<void> {
    if (uri.path !== '/auth') {
      log.appendLine(`link to ${uri.path}: not one this extension handles`);
      return;
    }
    const known = await this.session.complete(new URLSearchParams(uri.query));
    log.appendLine(`sign-in link: ${known ? 'for this window' : 'not for this window'}`);
    if (!known) void vscode.window.showWarningMessage('That EDGEmods sign-in link is old or from another window. Start the sign-in again from this window.');
  }

  /** Asks EDGEmods who this is, and keeps the answer for the status bar. */
  private async loadAccount(): Promise<Account | undefined> {
    let me: Me;
    try {
      me = await this.api.me();
    } catch (err) {
      log.appendLine(`account: ${message(err)}`);
      void vscode.window.showErrorMessage(`EDGEmods: ${message(err)}`);
      return undefined;
    }
    if (!me.signedIn) {
      // Only after a sign-in that just worked, or a token the site no longer takes: say so rather than nothing.
      log.appendLine('account: the site did not take the sign-in');
      if (await this.session.signedIn()) void vscode.window.showErrorMessage('EDGEmods: the site did not take your sign-in. Sign out and sign in again.');
      return undefined;
    }
    log.appendLine(`account: signed in with ${me.via ?? 'an account'}${me.username ? ` as ${me.username}` : ', no username yet'}`);
    const account: Account = { id: me.id ?? me.name ?? 'you', username: me.username ?? undefined, name: me.name ?? 'You', via: me.via };
    await this.session.setAccount(account);
    this.suggestion = me.suggestion;
    await this.refreshView();
    return account;
  }

  async chooseUsername(): Promise<void> {
    if (!(await this.session.signedIn())) {
      const c = await vscode.window.showInformationMessage('Sign in to EDGEmods first.', 'Sign in');
      if (c) await this.signIn();
      return;
    }
    const current = (await this.session.account())?.username;
    let value = current ?? this.suggestion ?? '';
    let problem: string | undefined;
    for (;;) {
      const wanted = await vscode.window.showInputBox({
        title: current ? 'Change your EDGEmods username' : 'Choose your EDGEmods username',
        prompt: problem ?? `Other people see your username, never your name or email. ${current ? 'A username can change once in 60 days.' : 'You can change it later, once in 60 days.'}`,
        value,
        validateInput: (v) => (USERNAME_PATTERN.test(v.trim()) ? undefined : USERNAME_RULE),
        ignoreFocusOut: true,
      });
      if (wanted === undefined || wanted.trim() === current) return;
      value = wanted.trim();
      try {
        const { username } = await this.api.setUsername(value);
        await this.loadAccount();
        void vscode.window.showInformationMessage(`Your EDGEmods username is ${username}.`);
        return;
      } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 400) {
          void vscode.window.showErrorMessage(`EDGEmods: ${message(err)}`);
          return;
        }
        problem = err.message;
      }
    }
  }

  async signOut(): Promise<void> {
    const before = this.shown;
    await this.session.signOut();
    await this.refreshView();
    if (before) void vscode.window.showInformationMessage('Signed out of EDGEmods.');
  }

  /** The status bar's menu. */
  async menu(): Promise<void> {
    const account = await this.session.account();
    if (!account) {
      await this.signIn();
      return;
    }
    const items: (vscode.QuickPickItem & { run: () => unknown })[] = [
      { label: '$(globe) Open my account on the website', run: () => vscode.env.openExternal(vscode.Uri.parse(this.api.page('/me'))) },
      { label: account.username ? '$(edit) Change my username' : '$(edit) Choose my username', run: () => this.chooseUsername() },
      { label: '$(sign-out) Sign out', run: () => this.signOut() },
    ];
    const pick = await vscode.window.showQuickPick(items, { title: `EDGEmods: ${account.username ?? account.name}${account.via ? `, signed in with ${account.via}` : ''}` });
    await pick?.run();
  }

  // ---- what VS Code shows ----

  async refreshView(): Promise<void> {
    const account = await this.session.account();
    const signedIn = await this.session.signedIn();
    if (signedIn && account) {
      this.status.text = `$(account) ${account.username ?? 'EDGEmods: choose a username'}`;
      this.status.tooltip = `EDGEmods: signed in${account.via ? ` with ${account.via}` : ''} on ${this.session.site}`;
    } else {
      this.status.text = '$(sign-in) EDGEmods';
      this.status.tooltip = `Sign in to EDGEmods (${this.session.site})`;
    }
    this.status.show();
    const now = signedIn && account ? this.authSession(account) : undefined;
    const before = this.shown;
    this.shown = now;
    // Signed out, or someone else: EDGEdb's pass was the old person's.
    const gone = before?.id !== now?.id && this.lent ? [this.lent] : [];
    if (before?.id !== now?.id) {
      this.passes.clear();
      this.lent = undefined;
    }
    if (before?.id !== now?.id || before?.account.label !== now?.account.label) {
      this.changed.fire({ added: now && !before ? [now] : [], removed: [...(before && !now ? [before] : []), ...gone], changed: now && before ? [now] : [] });
    }
  }

  private authSession(account: Account): vscode.AuthenticationSession {
    // Other extensions get no EDGEmods token through VS Code: the token is fetched fresh by this extension only.
    // EDGEdb alone gets a pass of its own (edgedbSession).
    return { id: `${this.session.site}#${account.id}`, accessToken: '', account: { id: account.id, label: account.username ?? account.name }, scopes: [] };
  }

  /**
   * For the scope `edgedb`: an EDGEdb-only pass from the site, good for at least 5 more minutes. VS Code has asked
   * the player whether that extension may use their EDGEmods sign-in before it gets here.
   */
  private async edgedbSession(account: Account): Promise<vscode.AuthenticationSession> {
    try {
      const { pass } = await this.passes.get(account.id);
      const session: vscode.AuthenticationSession = {
        id: `${this.session.site}#${account.id}#${EDGEDB_SCOPE}`, accessToken: pass, account: { id: account.id, label: account.username ?? account.name }, scopes: [EDGEDB_SCOPE],
      };
      this.lent = session;
      return session;
    } catch (err) {
      log.appendLine(`EDGEdb pass: ${message(err)}`);
      throw new Error(`EDGEmods: ${message(err)}`);
    }
  }

  // ---- vscode.AuthenticationProvider (VS Code's Accounts menu, and EDGEdb's sign-in) ----

  async getSessions(scopes?: readonly string[]): Promise<vscode.AuthenticationSession[]> {
    const account = await this.session.account();
    if (!account || !(await this.session.signedIn())) return [];
    return scopes?.includes(EDGEDB_SCOPE) ? [await this.edgedbSession(account)] : [this.authSession(account)];
  }

  async createSession(scopes: readonly string[]): Promise<vscode.AuthenticationSession> {
    const signedIn = await this.session.signedIn();
    const account = (signedIn && (await this.session.account())) || (await this.signIn());
    if (!account) throw new Error('Not signed in to EDGEmods.');
    return scopes.includes(EDGEDB_SCOPE) ? this.edgedbSession(account) : this.authSession(account);
  }

  async removeSession(): Promise<void> {
    await this.signOut();
  }
}

async function pickMethod(): Promise<Method | undefined> {
  const items: (vscode.QuickPickItem & { method: Method })[] = [
    { label: '$(github) GitHub', description: 'Modders: needed to publish', method: 'github' },
    { label: '$(account) Google', method: 'google' },
    { label: '$(mail) Email and password', method: 'email' },
  ];
  const pick = await vscode.window.showQuickPick(items, {
    title: 'Sign in to EDGEmods',
    placeHolder: 'The same account as on the website: pick how you signed in there',
  });
  return pick?.method;
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
