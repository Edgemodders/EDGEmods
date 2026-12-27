// Which assistants this PC has, and whether each already reaches EDGEmods' MCP server: for "Connect an Assistant
// (MCP)...", one "Connect ..." row for each assistant found (the owner's yes, 2026-12-26, for every EDGE tool). Claude
// Code and Codex through their own commands; Claude Desktop, Gemini CLI, Cursor, Windsurf and OpenCode by an entry
// written into their own settings file, after a backup, every other entry kept (the owner's yes, 2026-12-27). Copied
// from EDGEfx's src/connect.ts at e7bebd5, the pattern (EDGEweb's ask), with SERVER, the name and one difference:
// EDGEmods' server takes arguments after its file (`--site <site>`, `--editor <scheme>`), so `args` is the whole list
// where EDGEfx has one file, in every command line, entry and OpenCode command list. EDGEchat's point: when an
// installed, enabled Claude Code plugin already carries the server, a registration of our own beside it runs every
// tool twice, so we say so and add none. No VS Code imports: the home folder and the way a command runs are given,
// so the tests use a scratch home and stand-in commands, never the owner's real settings.
import * as fs from 'node:fs';
import * as path from 'node:path';

/** Runs a command line in a shell (claude is often a .cmd on Windows), in `cwd` when given. */
export type Run = (line: string, cwd?: string) => Promise<{ ok: boolean; out: string }>;

export const SERVER = 'edgemods';

type CommandId = 'claude' | 'codex';
type FileId = 'desktop' | 'gemini' | 'cursor' | 'windsurf' | 'opencode';

export type Assistant = {
  id: CommandId | FileId;
  name: string;
  /** Its command answered on the PATH. Without it the row can only copy the command. An app by its file: true. */
  cli: boolean;
  /** How EDGEmods reaches it now. */
  connected: { user: boolean; here: boolean; plugin?: string };
  /** For an app connected by its settings file: that file. */
  config?: string;
};

/** What runs the server: Node 20 or later on the PATH, else VS Code's own binary as Node. */
export type Runner = { command: string; env: Record<string, string> };

/** The apps connected through their own settings file: where it is, its shape, and how the app takes a new entry. */
const FILE_APPS: { id: FileId; name: string; folder: (home: string) => string; file: string; next: string }[] = [
  { id: 'desktop', name: 'Claude Desktop', folder: (h) => path.join(h, 'AppData', 'Roaming', 'Claude'), file: 'claude_desktop_config.json', next: 'Quit Claude Desktop from its icon by the clock and start it again, then ask it to find a mod on EDGEmods, such as a HUD mod.' },
  { id: 'gemini', name: 'Gemini CLI', folder: (h) => path.join(h, '.gemini'), file: 'settings.json', next: 'Start a new Gemini CLI session and ask it to find a mod on EDGEmods, such as a HUD mod.' },
  { id: 'cursor', name: 'Cursor', folder: (h) => path.join(h, '.cursor'), file: 'mcp.json', next: "Cursor takes it at its next start, or in its settings' MCP list. Then ask its agent to find a mod on EDGEmods, such as a HUD mod." },
  { id: 'windsurf', name: 'Windsurf', folder: (h) => path.join(h, '.codeium', 'windsurf'), file: 'mcp_config.json', next: "Refresh the list in Windsurf's MCP settings, or start it again. Then ask it to find a mod on EDGEmods, such as a HUD mod." },
  { id: 'opencode', name: 'OpenCode', folder: (h) => path.join(h, '.config', 'opencode'), file: 'opencode.json', next: 'Start a new OpenCode session and ask it to find a mod on EDGEmods, such as a HUD mod.' },
];
const fileApp = (id: Assistant['id']) => FILE_APPS.find((f) => f.id === id);

const readJson = (file: string): any => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return undefined; } };
const samePath = (a: string, b: string) => a.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() === b.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

/** An installed and enabled Claude Code plugin that carries a server of this name, as `plugin:<plugin>:<server>`. */
export function pluginWith(home: string, server: string): string | undefined {
  const installed = readJson(path.join(home, '.claude', 'plugins', 'installed_plugins.json'))?.plugins ?? {};
  const enabled = readJson(path.join(home, '.claude', 'settings.json'))?.enabledPlugins ?? {};
  for (const [key, installs] of Object.entries<any[]>(installed)) {
    if (enabled[key] !== true) continue; // an entry there only turns on a plugin that is installed; both are needed
    for (const install of Array.isArray(installs) ? installs : []) {
      const dir = install?.installPath;
      if (typeof dir !== 'string') continue;
      const manifest = readJson(path.join(dir, '.claude-plugin', 'plugin.json'));
      let servers = manifest?.mcpServers;
      if (typeof servers === 'string') servers = readJson(path.resolve(dir, servers))?.mcpServers ?? readJson(path.resolve(dir, servers));
      servers ??= readJson(path.join(dir, '.mcp.json'))?.mcpServers ?? readJson(path.join(dir, '.mcp.json'));
      if (servers && typeof servers === 'object' && server in servers) return `plugin:${manifest?.name ?? key.split('@')[0]}:${server}`;
    }
  }
  return undefined;
}

/** Where each assistant's installers put its command: the native installer, then npm's. */
export const spotsOf = (home: string): Record<CommandId, string[]> => ({
  claude: [path.join(home, '.local', 'bin', 'claude.exe'), path.join(home, 'AppData', 'Roaming', 'npm', 'claude.cmd')],
  codex: [path.join(home, '.local', 'bin', 'codex.exe'), path.join(home, 'AppData', 'Roaming', 'npm', 'codex.cmd')],
});

/**
 * The way commands run, with `claude` and `codex` found where their installers put them when the PATH does not have
 * them, so more modders get a Connect that works instead of a line to copy (REDcode's 7e14725, EDGEmat's 50c7b03).
 */
export async function withCommands(home: string, run: Run): Promise<Run> {
  const found: [string, string][] = [];
  for (const [id, spots] of Object.entries(spotsOf(home))) {
    if ((await run(`${id} --version`)).ok) continue;
    const spot = spots.find((p) => fs.existsSync(p));
    if (spot) found.push([id, spot]);
  }
  if (!found.length) return run;
  return (line, cwd) => run(found.reduce((l, [id, spot]) => l.replace(new RegExp(`^${id}(?= )`), () => `"${spot}"`), line), cwd);
}

/** A message with the tool's name in front, once: "EDGEmods: EDGEmods is connected" reads badly (EDGEmat's 50c7b03). */
export const titled = (said: string): string => (said.startsWith('EDGEmods') ? said : `EDGEmods: ${said}`);

/** The assistants found on this PC: by their command, or by their settings folder when the command is not on the PATH. */
export async function findAssistants(home: string, run: Run, folder?: string): Promise<Assistant[]> {
  const found: Assistant[] = [];
  const [claudeCli, codexCli] = await Promise.all([run('claude --version'), run('codex --version')]);
  if (claudeCli.ok || fs.existsSync(path.join(home, '.claude.json')) || fs.existsSync(path.join(home, '.claude'))) {
    const config = readJson(path.join(home, '.claude.json')) ?? {};
    const project = folder ? Object.entries<any>(config.projects ?? {}).find(([p]) => samePath(p, folder))?.[1] : undefined;
    found.push({
      id: 'claude', name: 'Claude Code', cli: claudeCli.ok,
      connected: { user: !!config.mcpServers?.[SERVER], here: !!project?.mcpServers?.[SERVER], plugin: pluginWith(home, SERVER) },
    });
  }
  if (codexCli.ok || fs.existsSync(path.join(home, '.codex'))) {
    let toml = '';
    try { toml = fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8'); } catch { /* none yet */ }
    found.push({ id: 'codex', name: 'Codex', cli: codexCli.ok, connected: { user: new RegExp(`^\\s*\\[mcp_servers\\.("?)${SERVER}\\1\\]`, 'm').test(toml), here: false } });
  }
  // The apps, by their settings folder alone: their commands open windows, so none is run.
  for (const app of FILE_APPS) {
    const dir = app.folder(home);
    if (!fs.existsSync(dir)) continue;
    const jsonc = path.join(dir, app.file.replace(/\.json$/, '.jsonc'));
    const config = app.id === 'opencode' && !fs.existsSync(path.join(dir, app.file)) && fs.existsSync(jsonc) ? jsonc : path.join(dir, app.file);
    found.push({ id: app.id, name: app.name, cli: true, config, connected: { user: !!readJson(config)?.[keyOf(app.id)]?.[SERVER], here: false } });
  }
  return found;
}

/** Where the servers are in an app's settings file. */
const keyOf = (id: Assistant['id']) => (id === 'opencode' ? 'mcp' : 'mcpServers');

/** EDGEmods' entry in an app's settings file: OpenCode's has the command as a list, the others the shape Claude Desktop set. `args`: the server file, then its own arguments. */
export function entryFor(id: Assistant['id'], runner: Runner, args: string[]): Record<string, unknown> {
  const env = Object.keys(runner.env).length ? runner.env : undefined;
  if (id === 'opencode') return { type: 'local', command: [runner.command, ...args], enabled: true, ...(env ? { environment: env } : {}) };
  return { command: runner.command, args, ...(env ? { env } : {}) };
}

/** The entry as text, to paste into the app's settings file by hand. */
export const entryText = (id: Assistant['id'], runner: Runner, args: string[]): string =>
  JSON.stringify({ [keyOf(id)]: { [SERVER]: entryFor(id, runner, args) } }, null, 2);

/** What a row says of how EDGEmods reaches the assistant now. */
export function stateOf(a: Assistant): string {
  if (a.connected.plugin && (a.connected.user || a.connected.here)) return `connected twice: by the EDGE plugin (${a.connected.plugin}) and by an entry of its own${a.connected.user ? '' : ' in this folder'}`;
  if (a.connected.plugin) return `connected by the EDGE plugin (${a.connected.plugin})`;
  if (a.connected.user) return 'connected';
  if (a.connected.here) return 'connected in this folder only';
  return a.cli ? '' : `its ${a.id} command is not on the PATH`;
}

const quote = (s: string) => `"${s}"`;

/** The one line that registers the server with an assistant, for every session of it; for an app, its entry as text. */
export function addLine(id: Assistant['id'], runner: Runner, args: string[]): string {
  if (fileApp(id)) return entryText(id, runner, args);
  const env = Object.entries(runner.env);
  if (id === 'claude') return ['claude mcp add --scope user', SERVER, ...env.map(([k, v]) => `-e ${k}=${v}`), '--', quote(runner.command), ...args.map(quote)].join(' ');
  return ['codex mcp add', SERVER, ...env.map(([k, v]) => `--env ${k}=${v}`), '--', quote(runner.command), ...args.map(quote)].join(' ');
}

/**
 * Writes EDGEmods' entry into an app's settings file: read whole, a copy kept beside it first, every other entry kept,
 * written through a temporary file. A file that is not plain JSON (comments, trailing commas) is left as it is, with
 * the entry to copy. `stamp` names the backup.
 */
function writeEntry(a: Assistant, entry: Record<string, unknown>, copy: string, stamp: string): Outcome {
  const config = a.config!;
  const temp = `${config}.edgemods-${process.pid}.tmp`;
  let backup: string | undefined;
  try {
    return writeEntryIn(a, entry, copy, stamp, temp, (b) => { backup = b; });
  } catch (e) {
    // Read-only, held by the app or a virus scanner (EPERM, EBUSY), or a folder in its place: the file stays as it was.
    fs.rmSync(temp, { force: true });
    if (backup) fs.rmSync(backup, { force: true });
    const why = e instanceof Error ? e.message.replace(/^[A-Z]+: /, '') : String(e);
    return { ok: false, line: copy, removed: [], copy, said: `${config} was not changed: ${why}. If ${a.name} is open, close it and try again, or copy EDGEmods' entry and add it there yourself.` };
  }
}

function writeEntryIn(a: Assistant, entry: Record<string, unknown>, copy: string, stamp: string, temp: string, keptAt: (backup: string) => void): Outcome {
  const config = a.config!;
  const app = fileApp(a.id)!;
  let json: Record<string, any> = {};
  if (fs.existsSync(config)) {
    const text = fs.readFileSync(config, 'utf8');
    try { json = text.trim() ? JSON.parse(text) : {}; } catch { json = undefined as never; }
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      return { ok: false, line: copy, removed: [], copy, said: `${config} is not plain JSON (it may have comments in it), so EDGEmods left it as it is. Copy EDGEmods' entry and add it there yourself.` };
    }
  }
  const key = keyOf(a.id);
  if (json[key] !== undefined && (typeof json[key] !== 'object' || Array.isArray(json[key]))) {
    return { ok: false, line: copy, removed: [], copy, said: `${config} has "${key}" in a shape EDGEmods does not know, so it was left as it is. Copy EDGEmods' entry and add it there yourself.` };
  }
  const had = !!json[key]?.[SERVER];
  let backup: string | undefined;
  if (fs.existsSync(config)) { backup = `${config}.${stamp}.edgemods-backup`; fs.copyFileSync(config, backup); keptAt(backup); }
  json[key] = { ...(json[key] ?? {}), [SERVER]: entry };
  fs.mkdirSync(path.dirname(config), { recursive: true });
  fs.writeFileSync(temp, `${JSON.stringify(json, null, 2)}\n`);
  fs.renameSync(temp, config);
  return {
    ok: true, line: copy, removed: had ? ['its earlier entry, replaced'] : [],
    said: `EDGEmods is connected to ${a.name}: its entry is in ${config}${backup ? `, and the file as it was is kept beside it (${path.basename(backup)})` : ''}. ${app.next}`,
  };
}

/** `copy`: a line for the modder to copy and run, when the right step is theirs to take. */
export type Outcome = { ok: boolean; said: string; line: string; removed: string[]; copy?: string };

/**
 * The lines that take away an assistant's own entries for the server, beside a plugin that carries it: never run by
 * EDGEmods, since some keep their own on purpose (a newer server than the plugin's, while developing it).
 */
export function removeLines(a: Assistant): string[] {
  if (a.id !== 'claude') return a.connected.user ? [`codex mcp remove ${SERVER}`] : [];
  return [...(a.connected.user ? [`claude mcp remove --scope user ${SERVER}`] : []), ...(a.connected.here ? [`claude mcp remove --scope local ${SERVER}`] : [])];
}

/**
 * Connects one assistant: takes away EDGEmods' earlier registrations (Claude Code's in this folder too), then adds it
 * for every session; for an app, writes its entry into the app's settings file. Adds nothing when a plugin already
 * carries the server, and refuses a server path with an unexpanded %VARIABLE%, which the assistant could not run.
 */
export async function connect(a: Assistant, run: Run, runner: Runner, args: string[], folder?: string, stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14)): Promise<Outcome> {
  const line = addLine(a.id, runner, args);
  const unexpanded = args.some((x) => /%[^%\s]+%/.test(x)) || /%[^%\s]+%/.test(runner.command);
  if (a.config) {
    if (unexpanded) return { ok: false, line, removed: [], copy: line, said: `The server's path has an unexpanded variable in it (${args[0]}), which ${a.name} could not run. Copy the entry and put the real path in.` };
    return writeEntry(a, entryFor(a.id, runner, args), line, stamp);
  }
  if (a.connected.plugin) {
    const extra = removeLines(a);
    if (!extra.length) return { ok: false, line, removed: [], said: `The EDGE plugin already connects EDGEmods to ${a.name} (${a.connected.plugin}). A registration of EDGEmods' own beside it would run every tool twice, so none was added.` };
    return {
      // One line each, joined by a line break: Windows PowerShell 5.1 refuses && (EDGEweb's run).
      ok: false, line, removed: [], copy: extra.join('\n'),
      said: `EDGEmods is connected to ${a.name} twice: by the EDGE plugin (${a.connected.plugin}) and by an entry of its own${a.connected.user ? '' : ' in this folder'}, so every tool runs twice. Nothing was changed. To keep only the plugin's, run ${extra.length > 1 ? 'these two lines' : 'this'}: ${extra.join(', then ')}${a.connected.here ? ' (the local one in this folder)' : ''}. Keep your own only if you mean to, such as a newer server than the plugin's.`,
    };
  }
  if (unexpanded) return { ok: false, line, removed: [], said: `The server's path has an unexpanded variable in it (${args[0]}), which ${a.name} could not run. Copy the command and put the real path in.` };
  if (!a.cli) return { ok: false, line, removed: [], said: `${a.name}'s ${a.id} command isn't on the PATH${a.id === 'claude' ? " (Claude Code's VS Code extension keeps its own)" : ''}. Copy the command and run it where ${a.name} works.` };
  const removed: string[] = [];
  if (a.id === 'claude') {
    if (a.connected.user && (await run(`claude mcp remove --scope user ${SERVER}`)).ok) removed.push('for every session');
    if (a.connected.here && folder && (await run(`claude mcp remove --scope local ${SERVER}`, folder)).ok) removed.push('in this folder');
  } else if (a.connected.user && (await run(`codex mcp remove ${SERVER}`)).ok) removed.push('for every session');
  const added = await run(line);
  if (added.ok) return { ok: true, line, removed, said: `EDGEmods is connected to ${a.name}. Start a new ${a.name} session and ask it to find a mod on EDGEmods, such as a HUD mod.` };
  const first = (added.out.split(/\r?\n/).find(Boolean) ?? 'no answer').replace(/[.!?]?$/, '.');
  return {
    ok: false, line, removed,
    said: `${a.name} didn't take the server: ${first}${removed.length ? ` EDGEmods' earlier registration (${removed.join(', ')}) was removed before, so ${a.name} has none now: copy the command and run it where ${a.name} works.` : ''}`,
  };
}
