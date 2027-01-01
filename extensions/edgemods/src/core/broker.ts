// The broker (docs/design.md, "Publishing through an assistant"): an assistant's MCP server runs outside VS Code, so
// it cannot use the extension's sign-in. The extension answers it instead, on this PC only: a small HTTP server on
// 127.0.0.1 with a secret token, new at each start, written with its port to a file in the user's own folder. The MCP
// server reads the file and asks; the extension does the work with the sign-in it holds, and asks the player in VS
// Code before anything is published. Copied from EDGEdb's extension/src/core/broker.ts (2027-01-01), the same code
// with EDGEMODS_BROKER_DIR for tests. No VS Code imports here.

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

/** Where a tool's broker file is: %APPDATA%\Edgemodders\<tool>\broker.json, or ~/.config/Edgemodders/... */
export function brokerFile(tool: string, env: NodeJS.ProcessEnv = process.env): string {
  const root = env.EDGEMODS_BROKER_DIR || env.APPDATA || join(homedir(), '.config');
  return join(root, 'Edgemodders', tool, 'broker.json');
}

export interface BrokerInfo {
  port: number;
  token: string;
  pid: number;
  startedAt: string;
}

/** What an action answers: an HTTP status and a JSON body. */
export type BrokerAnswer = { status: number; json: unknown };
export type BrokerHandler = (action: string, body: Record<string, unknown>) => Promise<BrokerAnswer>;

const MAX_BODY = 64 * 1024;

/**
 * Starts the broker: answers POST /<action> with the token, from 127.0.0.1 only, and keeps its file written (another
 * VS Code window may have written its own; the last one started answers). close() stops it and removes the file if
 * it is still this one's.
 */
export async function startBroker(o: { tool: string; handle: BrokerHandler; log?: (line: string) => void; env?: NodeJS.ProcessEnv }): Promise<{ info: BrokerInfo; file: string; close: () => void }> {
  const token = randomBytes(32).toString('hex');
  const file = brokerFile(o.tool, o.env);
  const good = Buffer.from(`Bearer ${token}`);
  const server = http.createServer((req, res) => {
    const reply = (status: number, json: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(json));
    };
    // Only this PC's programs, by the address and Host they use; never a web page (it would send an Origin).
    const host = String(req.headers.host ?? '');
    if (req.socket.remoteAddress !== '127.0.0.1' || !/^127\.0\.0\.1:\d+$/.test(host) || req.headers.origin) return reply(403, { error: 'Not from here.' });
    const auth = Buffer.from(String(req.headers.authorization ?? ''));
    if (auth.length !== good.length || !timingSafeEqual(auth, good)) return reply(401, { error: 'Wrong token.' });
    const action = (req.url ?? '').replace(/^\/+/, '').split('?')[0];
    if (req.method !== 'POST' || !/^[a-z][a-z0-9/_-]{0,60}$/.test(action)) return reply(404, { error: 'No such action.' });
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) req.destroy();
      else chunks.push(c);
    });
    req.on('end', () => {
      let body: Record<string, unknown> = {};
      try {
        const parsed = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
      } catch {
        return reply(400, { error: 'Not JSON.' });
      }
      o.handle(action, body).then((a) => reply(a.status, a.json), (err) => reply(500, { error: err instanceof Error ? err.message : String(err) }));
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const info: BrokerInfo = { port: (server.address() as { port: number }).port, token, pid: process.pid, startedAt: new Date().toISOString() };
  const write = () => {
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    // The user's own folder: other users cannot read it. mode 0600 where the system has modes.
    writeFileSync(tmp, JSON.stringify(info), { mode: 0o600 });
    renameSync(tmp, file);
  };
  const ours = () => {
    try {
      return (JSON.parse(readFileSync(file, 'utf8')) as BrokerInfo).token === token;
    } catch {
      return false;
    }
  };
  write();
  o.log?.(`Assistants' broker on 127.0.0.1:${info.port} (${file})`);
  // Another window wrote its own, then closed and took the file away: write ours again.
  const keep = setInterval(() => {
    try {
      readFileSync(file);
    } catch {
      try { write(); } catch { /* the folder went away; next time */ }
    }
  }, 30_000);
  keep.unref();
  server.unref();
  return {
    info,
    file,
    close: () => {
      clearInterval(keep);
      server.close();
      if (ours()) rmSync(file, { force: true });
    },
  };
}

export class BrokerError extends Error {}

/**
 * Asks the extension's broker, for the MCP server: reads the file, posts the action with the token. Without VS Code
 * running the extension, says so in words.
 */
export async function askBroker<T>(tool: string, action: string, body: Record<string, unknown>, o: { env?: NodeJS.ProcessEnv; timeoutMs?: number; name?: string } = {}): Promise<T> {
  const name = o.name ?? tool;
  const open = `Open VS Code with the ${name} extension: the assistant asks ${name} through it, with your EDGEmods sign-in.`;
  let info: BrokerInfo;
  try {
    info = JSON.parse(readFileSync(brokerFile(tool, o.env), 'utf8')) as BrokerInfo;
  } catch {
    throw new BrokerError(open);
  }
  let res: Response;
  try {
    res = await fetch(`http://127.0.0.1:${info.port}/${action}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${info.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(o.timeoutMs ?? 120_000),
    });
  } catch {
    throw new BrokerError(`VS Code did not answer. ${open}`);
  }
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new BrokerError((json as { error?: string }).error ?? `VS Code answered HTTP ${res.status}.`);
  return json;
}
