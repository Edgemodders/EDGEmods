// Publishing through an assistant (docs/design.md, "Publishing through an assistant"; the owner, 2027-01-01). The MCP
// server (src/mcp.ts) runs outside VS Code and asks this extension through the broker (core/broker.ts), which answers
// with the sign-in held here: the token never leaves VS Code. The modder says yes twice, in VS Code: to what is
// prepared and sent (every repository, and every file from this PC), and to the Publish itself, mod by mod listed.
// Nothing is published, pushed or committed without that second yes (the project's rule: publishing under someone's
// account needs their clear yes at the time).

import * as vscode from 'vscode';
import {
  ApiError, checkRepos, describeProject, detailsFields, draftSummary, type ProjectFacts, editFields, editQuestion, filesFields, localFiles, pictureFiles, placePictures, prepareQuestion, PublishClient, publishQuestion,
  requirementsFields, startBroker, type Api, type AssistRepo, type BrokerAnswer, type DraftView, type EditView, type PageEdit,
} from './core/index.js';

export interface AssistHost {
  api(): Api;
  signedIn(): Promise<boolean>;
  signIn(): Promise<unknown>;
  log(line: string): void;
}

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));
const ok = (json: unknown): BrokerAnswer => ({ status: 200, json });
const no = (status: number, error: string): BrokerAnswer => ({ status, json: { error } });

/** Signed in, or asked once; the assistant hears why not. */
async function signedIn(host: AssistHost): Promise<boolean> {
  if (await host.signedIn()) return true;
  const pick = await vscode.window.showInformationMessage('An assistant asks to publish on EDGEmods with your account. Sign in to EDGEmods first.', 'Sign In');
  if (pick) await host.signIn();
  return host.signedIn();
}

/** The Project view's facts (src/project.ts), for mods_project. */
export interface ProjectSource {
  current(): Promise<{ facts?: ProjectFacts; github?: string; modId?: string; redcode: boolean }>;
}

export async function startAssistants(context: vscode.ExtensionContext, host: AssistHost, projects?: ProjectSource): Promise<void> {
  const client = () => new PublishClient(host.api());

  /** The REDcode project open in this window, as the Project view shows it. Reads only; asks nothing. */
  async function project(): Promise<BrokerAnswer> {
    const c = await projects?.current();
    if (!c?.redcode) return ok({ project: null, why: 'REDcode is not installed or did not start in this VS Code window.' });
    if (!c.facts) return ok({ project: null, why: 'No project is open in REDcode in this VS Code window.' });
    const f = c.facts;
    return ok({
      project: {
        name: f.project.name, modName: f.project.modName, folder: f.project.dir, version: f.version ?? null,
        lastPack: f.pack ? { at: new Date(f.pack.at).toISOString(), files: f.pack.files, bytes: f.pack.bytes, archives: f.pack.archives } : null,
        looksLike: f.type, license: f.license ?? null, summary: f.readmeSummary ?? null, card: f.card ?? null,
        github: c.github ?? null, onEdgemods: c.modId ?? null,
        leftOutWhenPublished: f.leaveOut.map((r) => ({ path: r.line, why: r.why })),
      },
      lines: describeProject(f).map((l) => `${l.label}: ${l.value}`),
    });
  }
  // Drafts this window prepared for an assistant, so the Publish question names only those.
  const prepared = new Set<string>();

  async function status(): Promise<BrokerAnswer> {
    if (!(await signedIn(host))) return no(401, 'Not signed in to EDGEmods in VS Code: the modder did not sign in.');
    const s = await client().status();
    return ok({
      github: s.github?.login ?? null,
      connect: s.github ? undefined : `Connect GitHub on the website first: ${s.connectUrl}`,
      install: s.installUrl ? `To give the EDGEmods App more repositories: ${s.installUrl}` : undefined,
      repos: s.repos.map((r) => ({ repo: r.fullName, branch: r.defaultBranch, onEdgemods: r.modId ?? null, draft: r.draftId ?? null, canAdd: !r.why, why: r.why })),
      drafts: s.drafts,
      problem: s.problem,
    });
  }

  async function prepare(body: Record<string, unknown>): Promise<BrokerAnswer> {
    const repos = (Array.isArray(body.repos) ? body.repos : []) as AssistRepo[];
    try {
      checkRepos(repos);
    } catch (err) {
      return no(400, message(err));
    }
    let files;
    try {
      files = await localFiles(repos);
    } catch (err) {
      return no(400, message(err));
    }
    if (!(await signedIn(host))) return no(401, 'Not signed in to EDGEmods in VS Code: the modder did not sign in.');
    const s = await client().status();
    if (!s.github) return no(409, `GitHub is not connected to this EDGEmods account. The modder connects it once on the website: ${s.connectUrl}`);
    for (const r of repos) {
      const found = s.repos.find((x) => x.fullName.toLowerCase() === r.repo.toLowerCase());
      if (!found) return no(409, `The EDGEmods App cannot reach ${r.repo}. The modder gives it the repository on GitHub${s.installUrl ? `: ${s.installUrl}` : ''}.`);
      if (found.why) return no(409, `${r.repo}: ${found.why}`);
    }
    const q = prepareQuestion(repos, files);
    const yes = await vscode.window.showWarningMessage(q.title, { modal: true, detail: q.detail }, 'Prepare');
    if (yes !== 'Prepare') {
      host.log(`An assistant asked to prepare ${repos.map((r) => r.repo).join(', ')}: the modder said no`);
      return no(403, 'The modder said no in VS Code. Nothing was prepared.');
    }
    const out: unknown[] = [];
    for (const r of repos) {
      try {
        const c = client();
        let d: DraftView = await c.start(r.repo);
        d = await c.save(d.id, 'details', detailsFields(d.data, r.details));
        if (r.requirements) d = await c.save(d.id, 'requirements', requirementsFields(r.requirements));
        if (r.card) d = await c.card(d.id, r.card);
        for (const f of r.files ?? []) {
          if (f.path) d = await c.upload(d.id, f.path);
          else if (f.asset !== undefined) {
            const rel = (await c.releaseFiles(d.id)).files.find((x) => String(x.id) === String(f.asset) || x.name.toLowerCase() === String(f.asset).toLowerCase());
            if (!rel) throw new Error(`${r.repo} has no release file ${f.asset}.`);
            d = await c.copy(d.id, rel.id);
          }
        }
        if (r.files?.length && d.data.files.length) d = await c.save(d.id, 'files', filesFields(d.data.files, r.files));
        if (r.page?.readme) d = await c.copyReadme(d.id);
        else if (typeof r.page?.markdown === 'string') d = await c.save(d.id, 'page', { page: r.page.markdown, source: 'editor' });
        prepared.add(d.id);
        host.log(`An assistant prepared ${r.repo} (draft ${d.id}, ${d.ready ? 'ready' : `${d.issues.length} to fix`})`);
        out.push(draftSummary(d));
      } catch (err) {
        out.push({ repo: r.repo, error: err instanceof ApiError ? err.message : message(err) });
      }
    }
    return ok({ prepared: out });
  }

  async function publish(body: Record<string, unknown>): Promise<BrokerAnswer> {
    const ids = (Array.isArray(body.drafts) ? body.drafts : []).map(String);
    if (!ids.length) return no(400, 'Name the drafts to publish, from mods_publish_prepare.');
    const unknown = ids.filter((id) => !prepared.has(id));
    if (unknown.length) return no(400, `These drafts were not prepared by an assistant in this VS Code: ${unknown.join(', ')}. Prepare them first, or the modder publishes them from the Publish tab.`);
    if (!(await signedIn(host))) return no(401, 'Not signed in to EDGEmods in VS Code: the modder did not sign in.');
    const drafts = await Promise.all(ids.map((id) => client().draft(id)));
    const notReady = drafts.filter((d) => !d.ready);
    if (notReady.length) return ok({ published: [], notReady: notReady.map(draftSummary), said: 'Nothing was asked: these drafts have errors to fix first.' });
    const q = publishQuestion(drafts);
    const yes = await vscode.window.showWarningMessage(q.title, { modal: true, detail: q.detail }, 'Publish');
    if (yes !== 'Publish') {
      host.log(`An assistant asked to publish ${drafts.map((d) => d.repo).join(', ')}: the modder said no`);
      return no(403, 'The modder said no in VS Code. Nothing was published.');
    }
    const out: unknown[] = [];
    for (const d of drafts) {
      try {
        const done = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `EDGEmods: publishing ${d.data.name} ${d.data.version}` }, () => client().publish(d.id));
        prepared.delete(d.id);
        host.log(`Published ${d.repo} as ${done.id} (${done.url}), as an assistant asked and the modder said yes`);
        out.push({ repo: d.repo, mod: done.id, url: done.url });
      } catch (err) {
        out.push({ repo: d.repo, error: message(err) });
      }
    }
    const good = out.filter((x) => !(x as { error?: string }).error).length;
    if (good) void vscode.window.showInformationMessage(`EDGEmods: ${good === 1 ? 'the mod is' : `${good} mods are`} published, marked Checking files until the check passes.`);
    return ok({ published: out });
  }

  // ---- upkeep of a published mod: its page and face, one commit, no release (the owner, 2027-01-01) ----

  /** A published mod's page and details as they are, for the assistant to work from. Reading leaves no draft behind. */
  async function readPage(body: Record<string, unknown>): Promise<BrokerAnswer> {
    const mod = typeof body.mod === 'string' ? body.mod.trim().toLowerCase() : '';
    if (!mod) return no(400, 'Name the mod, by its id on EDGEmods.');
    if (!(await signedIn(host))) return no(401, 'Not signed in to EDGEmods in VS Code: the modder did not sign in.');
    const had = new Set((await client().status()).drafts.map((d) => d.id));
    const v = await client().startEdit<EditView>(mod);
    if (!had.has(v.id)) await client().discard(v.id).catch(() => undefined);
    return ok({ mod: v.mod, repo: v.repo, branch: v.branch, pagePath: v.pagePath, page: v.page, canEditDetails: v.canEditDetails, details: v.details, card: v.card });
  }

  /** An assistant's page edit: the modder sees what changes and says yes in VS Code, then one commit. */
  async function editPage(body: Record<string, unknown>): Promise<BrokerAnswer> {
    const e = body as unknown as PageEdit;
    const mod = typeof e.mod === 'string' ? e.mod.trim().toLowerCase() : '';
    if (!mod) return no(400, 'Name the mod, by its id on EDGEmods.');
    let pictures;
    try {
      pictures = await pictureFiles(Array.isArray(e.pictures) ? e.pictures.map(String) : []);
      if (e.card) await localFiles([{ repo: 'x/x', card: e.card }]);
    } catch (err) {
      return no(400, message(err));
    }
    if (!(await signedIn(host))) return no(401, 'Not signed in to EDGEmods in VS Code: the modder did not sign in.');
    const v = await client().startEdit<EditView>(mod);
    if (e.details && !v.canEditDetails) return no(409, `The edgemods.json on ${v.branch} has problems, so only the page can be edited. The modder fixes it on GitHub first.`);
    const q = editQuestion(v, { ...e, mod }, pictures);
    for (;;) {
      const yes = await vscode.window.showWarningMessage(q.title, { modal: true, detail: q.detail }, 'Save', 'Show the Page');
      if (yes === 'Show the Page') {
        await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({ language: 'markdown', content: typeof e.page === 'string' ? e.page : v.page }), { preview: true, viewColumn: vscode.ViewColumn.Beside });
        continue;
      }
      if (yes !== 'Save') {
        host.log(`An assistant asked to update the page of ${mod}: the modder said no`);
        return no(403, 'The modder said no in VS Code. Nothing was changed.');
      }
      break;
    }
    const c = client();
    if (e.card) await c.card(v.id, e.card);
    const uploaded: { name: string; url: string }[] = [];
    for (const p of pictures) uploaded.push({ name: p.name, url: await c.image(v.id, p.path) });
    const page = placePictures(typeof e.page === 'string' ? e.page : v.page, uploaded);
    const done = await c.saveEdit(v.id, editFields(v, e, page));
    host.log(`Updated the page of ${done.mod} (no release), as an assistant asked and the modder said yes`);
    void vscode.window.showInformationMessage(`EDGEmods: ${v.details.name || done.mod} is updated on EDGEmods. No new release.`);
    return ok(done);
  }

  try {
    const broker = await startBroker({
      tool: 'edgemods',
      log: host.log,
      handle: async (action, body) => {
        try {
          if (action === 'publish/status') return await status();
          if (action === 'publish/prepare') return await prepare(body);
          if (action === 'publish/confirm') return await publish(body);
          if (action === 'page/read') return await readPage(body);
          if (action === 'page/edit') return await editPage(body);
          if (action === 'project/read') return await project();
          return no(404, 'No such action.');
        } catch (err) {
          return no(err instanceof ApiError ? err.status || 502 : 500, message(err));
        }
      },
    });
    context.subscriptions.push({ dispose: broker.close });
  } catch (err) {
    host.log(`The assistants' broker did not start: ${message(err)}`);
  }
}
