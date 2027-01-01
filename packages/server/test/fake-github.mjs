// A stand-in for GitHub behind the EDGEmods GitHub App, for Add a mod's tests: the App's sign-in, installations,
// repository contents, git objects (blobs, trees, commits, refs), releases with uploads, and the release check's
// workflow dispatch. It answers fetch(url, init) like GitHub's REST API, only as far as EDGEmods uses it.
import { createHash, generateKeyPairSync } from 'node:crypto';

const sha = (s) => createHash('sha1').update(s).digest('hex');

export function fakeGitHub() {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  let next = 1000;
  const g = {
    config: { slug: 'edgemods-test', clientId: 'Iv1.test', clientSecret: 'app-secret', privateKey: pem },
    /** Codes the App's sign-in hands out: code -> GitHub user. */
    codes: new Map(),
    users: new Map(),
    /** Installations: id -> { account, repos: Set of repo ids }. */
    installations: new Map(),
    /** Repositories by full name. */
    repos: new Map(),
    dispatches: [],
    calls: [],
    fetch: undefined,
  };

  g.addUser = (id, login, name = login) => {
    const u = { id, login, name };
    g.users.set(id, u);
    return u;
  };

  /** A repository with files on its default branch; `admins` are the user ids who administer it. */
  g.addRepo = ({ id, owner, name, files = {}, admins = [], private: priv = false, archived = false, description = '', license = 'MIT', topics = [] }) => {
    const fullName = `${owner.login}/${name}`;
    const tree = new Map(Object.entries(files).map(([p, v]) => [p, Buffer.from(v)]));
    const root = sha(`${fullName}:root`);
    const r = {
      id, name, fullName, owner, private: priv, archived, description, license, topics, admins: new Set(admins),
      commits: new Map([[root, { tree, parent: undefined, message: 'first', author: undefined }]]),
      branches: new Map([['main', root]]), tags: new Map(), releases: [],
    };
    g.repos.set(fullName, r);
    return r;
  };

  g.install = (installId, account, repoIds) => g.installations.set(installId, { account, repos: new Set(repoIds) });

  const repoJson = (r, user) => ({
    id: r.id, name: r.name, full_name: r.fullName, owner: { id: r.owner.id, login: r.owner.login, type: r.owner.type ?? 'User' },
    private: r.private, archived: r.archived, disabled: false, fork: false, default_branch: 'main', description: r.description,
    license: r.license ? { spdx_id: r.license } : null, topics: r.topics, html_url: `https://github.com/${r.fullName}`,
    ...(user ? { permissions: { admin: r.admins.has(user.id), push: r.admins.has(user.id), pull: true } } : {}),
  });
  const resolve = (r, ref) => r.branches.get(ref) ?? r.tags.get(ref) ?? (r.commits.has(ref) ? ref : undefined);
  const releaseJson = (r, rel) => ({
    id: rel.id, tag_name: rel.tag, name: rel.name, body: rel.body, draft: rel.draft, prerelease: rel.prerelease, published_at: rel.publishedAt ?? null,
    assets: rel.assets.map((a) => ({ id: a.id, name: a.name, size: a.bytes.length, browser_download_url: `https://github.com/${r.fullName}/releases/download/${rel.tag}/${a.name}` })),
  });
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const none = () => new Response('{"message":"Not Found"}', { status: 404, headers: { 'content-type': 'application/json' } });

  g.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const method = (init.method ?? 'GET').toUpperCase();
    const auth = (init.headers?.Authorization ?? init.headers?.authorization ?? '').replace(/^Bearer /, '');
    const read = async () => {
      if (init.body === undefined) return Buffer.alloc(0);
      if (typeof init.body === 'string') return Buffer.from(init.body);
      if (init.body instanceof URLSearchParams) return Buffer.from(String(init.body));
      if (init.body instanceof Uint8Array) return Buffer.from(init.body);
      return Buffer.from(await new Response(init.body).arrayBuffer());
    };
    g.calls.push(`${method} ${url.host}${url.pathname}`);

    if (url.host === 'github.com' && url.pathname === '/login/oauth/access_token') {
      const p = new URLSearchParams((await read()).toString());
      const user = g.codes.get(p.get('code')) ?? (p.get('grant_type') === 'refresh_token' ? g.users.get(Number(p.get('refresh_token').split('-')[1])) : undefined);
      if (!user) return json({ error: 'bad_verification_code' });
      return json({ access_token: `user-${user.id}`, expires_in: 28800, refresh_token: `refresh-${user.id}`, refresh_token_expires_in: 15811200 });
    }
    const userOf = () => (auth.startsWith('user-') ? g.users.get(Number(auth.slice(5))) : undefined);
    const instOf = () => (auth.startsWith('inst-') ? Number(auth.split('-')[1]) : undefined);
    const path = url.pathname;
    let m;

    if (url.host === 'uploads.github.com' && (m = /^\/repos\/([^/]+\/[^/]+)\/releases\/(\d+)\/assets$/.exec(path))) {
      const r = g.repos.get(m[1]);
      const rel = r?.releases.find((x) => x.id === Number(m[2]));
      if (!rel || !instOf()) return none();
      const name = url.searchParams.get('name');
      if (rel.assets.some((a) => a.name === name)) return json({ message: 'already_exists' }, 422);
      const bytes = await read();
      const asset = { id: next++, name, bytes };
      rel.assets.push(asset);
      return json({ id: asset.id, name, size: bytes.length }, 201);
    }
    if (url.host !== 'api.github.com') return none();

    if (path === '/user') return userOf() ? json(userOf()) : json({}, 401);
    if (path === '/user/installations') {
      const u = userOf();
      if (!u) return json({}, 401);
      const mine = [...g.installations].filter(([, inst]) => [...inst.repos].some((id) => [...g.repos.values()].some((r) => r.id === id && (r.admins.has(u.id) || r.owner.id === u.id))));
      return json({ installations: mine.map(([id]) => ({ id })) });
    }
    if ((m = /^\/user\/installations\/(\d+)\/repositories$/.exec(path))) {
      const u = userOf();
      const inst = g.installations.get(Number(m[1]));
      if (!u || !inst) return none();
      const page = Number(url.searchParams.get('page') ?? 1);
      const repos = page > 1 ? [] : [...g.repos.values()].filter((r) => inst.repos.has(r.id));
      return json({ repositories: repos.map((r) => repoJson(r, u)) });
    }
    if ((m = /^\/app\/installations\/(\d+)\/access_tokens$/.exec(path)) && method === 'POST') {
      if (auth.split('.').length !== 3) return json({}, 401);
      return json({ token: `inst-${m[1]}-${next++}`, expires_at: new Date(Date.now() + 3600_000).toISOString() }, 201);
    }
    if ((m = /^\/repositories\/(\d+)$/.exec(path))) {
      const r = [...g.repos.values()].find((x) => x.id === Number(m[1]));
      return r ? json(repoJson(r)) : none();
    }
    if ((m = /^\/repos\/Edgemodders\/EDGEmods\/actions\/workflows\/release-check\.yml\/dispatches$/.exec(path)) && method === 'POST') {
      g.dispatches.push(JSON.parse((await read()).toString()));
      return new Response(null, { status: 204 });
    }
    if (!(m = /^\/repos\/([^/]+\/[^/]+)(\/.*)?$/.exec(path))) return none();
    const r = g.repos.get(decodeURIComponent(m[1]));
    if (!r) return none();
    const rest = m[2] ?? '';
    const asInstallation = instOf() !== undefined && [...g.installations].some(([id, inst]) => id === instOf() && inst.repos.has(r.id));

    if (rest === '') return json(repoJson(r));
    if (rest === '/installation') {
      const found = [...g.installations].find(([, inst]) => inst.repos.has(r.id));
      return found ? json({ id: found[0] }) : none();
    }
    if ((m = /^\/contents\/(.+)$/.exec(rest))) {
      const at = resolve(r, url.searchParams.get('ref') ?? 'main');
      const bytes = at && r.commits.get(at).tree.get(decodeURIComponent(m[1]));
      return bytes ? new Response(bytes, { status: 200 }) : none();
    }
    if ((m = /^\/commits\/(.+)$/.exec(rest)) && method === 'GET') {
      const at = resolve(r, decodeURIComponent(m[1]));
      return at ? json({ sha: at }) : none();
    }
    if ((m = /^\/git\/trees\/(.+)$/.exec(rest)) && method === 'GET') {
      const at = resolve(r, decodeURIComponent(m[1]));
      if (!at) return none();
      return json({ truncated: false, tree: [...r.commits.get(at).tree].map(([p, b]) => ({ path: p, type: 'blob', size: b.length })) });
    }
    if ((m = /^\/git\/ref\/(heads|tags)\/(.+)$/.exec(rest))) {
      const at = (m[1] === 'heads' ? r.branches : r.tags).get(decodeURIComponent(m[2]));
      return at ? json({ object: { sha: at } }) : none();
    }
    if ((m = /^\/git\/commits\/([0-9a-f]+)$/.exec(rest)) && method === 'GET') return r.commits.has(m[1]) ? json({ sha: m[1], tree: { sha: `tree-${m[1]}` } }) : none();
    if (!asInstallation && method !== 'GET') return json({ message: 'Resource not accessible by integration' }, 403);
    if (rest === '/git/blobs' && method === 'POST') {
      const body = JSON.parse((await read()).toString());
      const bytes = Buffer.from(body.content, 'base64');
      g.blobs = g.blobs ?? new Map();
      const s = sha(bytes);
      g.blobs.set(s, bytes);
      return json({ sha: s }, 201);
    }
    if (rest === '/git/trees' && method === 'POST') {
      const body = JSON.parse((await read()).toString());
      const base = r.commits.get(body.base_tree.replace(/^tree-/, ''));
      const tree = new Map(base.tree);
      for (const e of body.tree) {
        if (e.sha === null) tree.delete(e.path);
        else tree.set(e.path, g.blobs.get(e.sha));
      }
      const s = sha(`tree:${next++}`);
      g.trees = g.trees ?? new Map();
      g.trees.set(s, tree);
      return json({ sha: s }, 201);
    }
    if (rest === '/git/commits' && method === 'POST') {
      const body = JSON.parse((await read()).toString());
      const s = sha(`commit:${next++}`);
      r.commits.set(s, { tree: g.trees.get(body.tree), parent: body.parents[0], message: body.message, author: body.author });
      return json({ sha: s }, 201);
    }
    if ((m = /^\/git\/refs\/heads\/(.+)$/.exec(rest)) && method === 'PATCH') {
      const body = JSON.parse((await read()).toString());
      if (r.commits.get(body.sha).parent !== r.branches.get(m[1])) return json({ message: 'Update is not a fast forward' }, 422);
      r.branches.set(m[1], body.sha);
      return json({ object: { sha: body.sha } });
    }
    if (rest.startsWith('/releases')) {
      if ((m = /^\/releases\/tags\/(.+)$/.exec(rest))) {
        const rel = r.releases.find((x) => x.tag === decodeURIComponent(m[1]) && !x.draft);
        return rel ? json(releaseJson(r, rel)) : none();
      }
      if ((m = /^\/releases\/assets\/(\d+)$/.exec(rest))) {
        const all = r.releases.flatMap((x) => x.assets.map((a) => ({ a, rel: x })));
        const hit = all.find((x) => x.a.id === Number(m[1]));
        if (!hit || (hit.rel.draft && !asInstallation)) return none();
        if (method === 'DELETE') {
          hit.rel.assets = hit.rel.assets.filter((a) => a !== hit.a);
          return new Response(null, { status: 204 });
        }
        return new Response(hit.a.bytes, { status: 200, headers: { 'content-length': String(hit.a.bytes.length) } });
      }
      if (rest === '/releases' && method === 'POST') {
        const body = JSON.parse((await read()).toString());
        const rel = { id: next++, tag: body.tag_name, name: body.name, body: '', draft: Boolean(body.draft), prerelease: false, target: body.target_commitish, assets: [] };
        r.releases.unshift(rel);
        return json(releaseJson(r, rel), 201);
      }
      if (rest === '/releases') {
        const page = Number(url.searchParams.get('page') ?? 1);
        return json(page > 1 ? [] : r.releases.filter((x) => !x.draft || asInstallation).map((x) => releaseJson(r, x)));
      }
      if ((m = /^\/releases\/(\d+)$/.exec(rest))) {
        const rel = r.releases.find((x) => x.id === Number(m[1]));
        if (!rel || (rel.draft && !asInstallation)) return none();
        if (method === 'GET') return json(releaseJson(r, rel));
        if (method === 'DELETE') {
          r.releases = r.releases.filter((x) => x !== rel);
          return new Response(null, { status: 204 });
        }
        if (method === 'PATCH') {
          const body = JSON.parse((await read()).toString());
          if (body.tag_name !== undefined) rel.tag = body.tag_name;
          if (body.name !== undefined) rel.name = body.name;
          if (body.body !== undefined) rel.body = body.body;
          if (body.prerelease !== undefined) rel.prerelease = body.prerelease;
          if (body.target_commitish !== undefined) rel.target = body.target_commitish;
          if (body.draft === false && rel.draft) {
            rel.draft = false;
            rel.publishedAt = new Date().toISOString();
            r.tags.set(rel.tag, resolve(r, rel.target));
          }
          return json(releaseJson(r, rel));
        }
      }
    }
    return none();
  };

  /** The files on a repository's default branch now. */
  g.head = (fullName) => {
    const r = g.repos.get(fullName);
    return r.commits.get(r.branches.get('main'));
  };
  return g;
}
