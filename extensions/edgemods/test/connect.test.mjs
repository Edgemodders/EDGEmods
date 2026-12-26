// Connect an Assistant (src/core/connect.ts, EDGEfx's pattern at 8b0103a): which assistants are found, how each
// reaches EDGEmods now, and what connecting runs. A scratch home folder and stand-in commands: never the owner's real
// settings or the real claude and codex. Copied from EDGEfx's test/connect.test.ts, with EDGEmods' server arguments.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { addLine, connect, findAssistants, pluginWith, stateOf } = require('../dist/core.js');

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'edgemods-connect-'));
const write = (file, body) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body)); };
/** Stand-in commands: the ones named answer, every line is noted. */
const commands = (answer, fail = []) => {
  const ran = [];
  const run = async (line, cwd) => {
    ran.push({ line, cwd });
    return { ok: answer.some((c) => line.startsWith(`${c} `)) && !fail.some((f) => f.test(line)), out: fail.some((f) => f.test(line)) ? 'refused\nmore' : 'ok' };
  };
  return { run, ran };
};
const NODE = { command: 'node', env: {} };
const FILE = 'C:\\Users\\x\\.vscode\\extensions\\edgemodders.edgemods-0.1.1\\dist\\mcp.js';
const ARGS = [FILE, '--site', 'https://edgemods.ai', '--editor', 'vscode'];
const TAIL = `"${FILE}" "--site" "https://edgemods.ai" "--editor" "vscode"`;

test('nothing found on a clean PC; each assistant by its command or by its settings folder', async () => {
  const home = scratch();
  try {
    assert.deepEqual(await findAssistants(home, commands([]).run), []);
    fs.mkdirSync(path.join(home, '.codex'));
    const one = await findAssistants(home, commands([]).run);
    assert.deepEqual(one.map((a) => [a.id, a.cli]), [['codex', false]]);
    assert.match(stateOf(one[0]), /codex command is not on the PATH/);
    const both = await findAssistants(home, commands(['claude', 'codex']).run);
    assert.deepEqual(both.map((a) => [a.id, a.cli]), [['claude', true], ['codex', true]]);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test('how each reaches EDGEmods: for every session, in this folder only, or through a plugin', async () => {
  const home = scratch();
  try {
    write(path.join(home, '.claude.json'), { mcpServers: { edgemods: {} }, projects: { 'E:/Mods/Proj': { mcpServers: { edgemods: {} } } } });
    write(path.join(home, '.codex', 'config.toml'), '[mcp_servers.pencil]\ncommand = "x"\n\n[mcp_servers.edgemods]\ncommand = "node"\n');
    const [claude, codex] = await findAssistants(home, commands(['claude', 'codex']).run, 'e:\\mods\\proj\\');
    assert.deepEqual(claude.connected, { user: true, here: true, plugin: undefined });
    assert.equal(stateOf(claude), 'connected');
    assert.deepEqual(codex.connected, { user: true, here: false });

    // A plugin counts only when it is installed, enabled, and carries a server of this name.
    const dir = path.join(home, '.claude', 'plugins', 'cache', 'edgemodders', 'edge', '0.3.0');
    write(path.join(home, '.claude', 'plugins', 'installed_plugins.json'), { version: 2, plugins: { 'edge@edgemodders': [{ scope: 'user', installPath: dir }] } });
    write(path.join(dir, '.claude-plugin', 'plugin.json'), { name: 'edge', mcpServers: { rednode: {}, redcode: {} } });
    write(path.join(home, '.claude', 'settings.json'), { enabledPlugins: { 'edge@edgemodders': true } });
    assert.equal(pluginWith(home, 'edgemods'), undefined, 'installed and enabled, but without edgemods (as the EDGE plugin is today)');
    write(path.join(dir, '.claude-plugin', 'plugin.json'), { name: 'edge', mcpServers: { rednode: {}, edgemods: {} } });
    assert.equal(pluginWith(home, 'edgemods'), 'plugin:edge:edgemods');
    write(path.join(home, '.claude', 'settings.json'), { enabledPlugins: { 'edge@edgemodders': false } });
    assert.equal(pluginWith(home, 'edgemods'), undefined, 'not enabled');
    write(path.join(home, '.claude', 'settings.json'), { enabledPlugins: { 'edge@edgemodders': true } });
    write(path.join(dir, '.claude-plugin', 'plugin.json'), { name: 'edge', mcpServers: './.mcp.json' });
    write(path.join(dir, '.mcp.json'), { mcpServers: { edgemods: {} } });
    assert.equal(pluginWith(home, 'edgemods'), 'plugin:edge:edgemods', 'servers in a file the manifest names');
    const [withPlugin] = await findAssistants(home, commands(['claude']).run);
    assert.match(stateOf(withPlugin), /connected twice: by the EDGE plugin \(plugin:edge:edgemods\) and by an entry of its own/, 'its own entry is in .claude.json too');
    write(path.join(home, '.claude.json'), {});
    const [pluginOnly] = await findAssistants(home, commands(['claude']).run);
    assert.equal(stateOf(pluginOnly), 'connected by the EDGE plugin (plugin:edge:edgemods)');
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test("connecting runs each assistant's own command, with the server's arguments, after taking the earlier registrations away", async () => {
  assert.equal(addLine('claude', { command: 'C:\\Code\\Code.exe', env: { ELECTRON_RUN_AS_NODE: '1' } }, ARGS), `claude mcp add --scope user edgemods -e ELECTRON_RUN_AS_NODE=1 -- "C:\\Code\\Code.exe" ${TAIL}`);
  assert.equal(addLine('codex', NODE, ARGS), `codex mcp add edgemods -- "node" ${TAIL}`);

  const claude = { id: 'claude', name: 'Claude Code', cli: true, connected: { user: true, here: true } };
  const c = commands(['claude']);
  const done = await connect(claude, c.run, NODE, ARGS, 'E:\\Mods\\Proj');
  assert.ok(done.ok);
  assert.match(done.said, /find a mod on EDGEmods/);
  assert.deepEqual(c.ran, [
    { line: 'claude mcp remove --scope user edgemods', cwd: undefined },
    { line: 'claude mcp remove --scope local edgemods', cwd: 'E:\\Mods\\Proj' },
    { line: `claude mcp add --scope user edgemods -- "node" ${TAIL}`, cwd: undefined },
  ]);
  assert.deepEqual(done.removed, ['for every session', 'in this folder']);

  const codex = { id: 'codex', name: 'Codex', cli: true, connected: { user: false, here: false } };
  const x = commands(['codex']);
  assert.ok((await connect(codex, x.run, NODE, ARGS)).ok);
  assert.deepEqual(x.ran.map((r) => r.line), [`codex mcp add edgemods -- "node" ${TAIL}`], 'nothing to remove first');
});

test('connecting refuses, and says why: a plugin has it, a %VARIABLE% path, no command, or the add failed after a remove', async () => {
  const c = commands(['claude']);
  const plugin = await connect({ id: 'claude', name: 'Claude Code', cli: true, connected: { user: false, here: false, plugin: 'plugin:edge:edgemods' } }, c.run, NODE, ARGS);
  assert.ok(!plugin.ok && /already connects EDGEmods to Claude Code \(plugin:edge:edgemods\)/.test(plugin.said) && /run every tool twice/.test(plugin.said));
  // Connected twice, by the plugin and by an entry of its own: said, and the remove line only offered to copy.
  const twice = { id: 'claude', name: 'Claude Code', cli: true, connected: { user: true, here: false, plugin: 'plugin:edge:edgemods' } };
  assert.match(stateOf(twice), /^connected twice: by the EDGE plugin \(plugin:edge:edgemods\) and by an entry of its own$/);
  const both = await connect(twice, c.run, NODE, ARGS);
  assert.ok(!both.ok && /runs twice/.test(both.said) && /Nothing was changed/.test(both.said));
  assert.equal(both.copy, 'claude mcp remove --scope user edgemods');
  const hereToo = { ...twice, connected: { user: false, here: true, plugin: 'plugin:edge:edgemods' } };
  assert.match(stateOf(hereToo), /and by an entry of its own in this folder$/);
  const local = await connect(hereToo, c.run, NODE, ARGS, 'E:\\Mods\\Proj');
  assert.equal(local.copy, 'claude mcp remove --scope local edgemods');
  assert.match(local.said, /\(the local one in this folder\)/);
  const bothScopes = await connect({ ...twice, connected: { user: true, here: true, plugin: 'plugin:edge:edgemods' } }, c.run, NODE, ARGS, 'E:\\Mods\\Proj');
  assert.equal(bothScopes.copy, 'claude mcp remove --scope user edgemods\nclaude mcp remove --scope local edgemods', 'two lines, no &&: PowerShell 5.1 refuses it');
  const percent = await connect({ id: 'codex', name: 'Codex', cli: true, connected: { user: false, here: false } }, c.run, NODE, ['%LOCALAPPDATA%\\x\\mcp.js', '--site', 'https://edgemods.ai']);
  assert.ok(!percent.ok && /unexpanded variable/.test(percent.said));
  const none = await connect({ id: 'claude', name: 'Claude Code', cli: false, connected: { user: false, here: false } }, c.run, NODE, ARGS);
  assert.ok(!none.ok && /isn't on the PATH \(Claude Code's VS Code extension keeps its own\)/.test(none.said));
  assert.deepEqual(c.ran, [], 'nothing was run for any of these');

  const f = commands(['codex'], [/^codex mcp add/]);
  const failed = await connect({ id: 'codex', name: 'Codex', cli: true, connected: { user: true, here: false } }, f.run, NODE, ARGS);
  assert.ok(!failed.ok);
  assert.match(failed.said, /Codex didn't take the server: refused\. EDGEmods' earlier registration \(for every session\) was removed before, so Codex has none now/);
});
