// The release check: one release of a mod on the EDGEmods registry, as a chain of steps, each passing or failing
// with reasons in plain words. The website shows a release only once it passed. The steps never run anything from
// the mod's repository: they read files as data, measure, parse and hash them.
//
// Since 2026-12-07 the registry lives in the website's database (docs/design.md, "Publishing on the website"): the
// mod, and the mods its requirements name, are looked up there through a RegistryLookup, never through anything the
// release says about itself.

import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  allRequirements,
  checkModFiles,
  checkRelease,
  formatBytes,
  ID_PATTERN,
  isModRequirement,
  isVersion,
  MANIFEST_FILE,
  parseManifest,
  releaseTag,
  type Issue,
  type Manifest,
  type ModFiles,
  type ModRequirement,
  type PlacedRequirement,
} from '@edgemodders/edgemods-format';
import { ArchiveError, listArchive, readSmallFiles, sha256 } from './archive.js';
import { rednodeContents, rednodeManifests, summarize, unsafePaths, withRednode, type ContentSummary } from './contents.js';
import { browserContents } from './place.js';
import { repoFromUrl, type RegisteredMod, type RegistryEntry, type RegistryLookup } from './entry.js';
import type { GitHub, Release, Repo } from './github.js';
import { ScannerUnavailable, type Scanner } from './scan.js';

export interface Blocklist {
  /** Whether EDGEmods' admins have blocked this GitHub account or repository. */
  check(query: { ownerId: number; login: string; repoId: number }): Promise<{ blocked: boolean }>;
}

export interface CheckContext {
  github: GitHub;
  /** The EDGEmods registry: the website's, or one made in memory for a check that only reports. */
  registry: RegistryLookup;
  scanner?: Scanner;
  /**
   * Leave the malware scan out, for a check recorded on a PC's own website only (the release-check command allows it
   * for a site on this machine). The report says the files were not scanned.
   */
  noScan?: boolean;
  blocklist?: Blocklist;
  /** Where downloads are put while they are checked. A fresh temporary folder by default. */
  workDir?: string;
  /** All of a mod's downloads together. 8 GiB by default. */
  maxDownloadBytes?: number;
}

/** The release check: one release of a mod on the registry. */
export interface ReleaseCheckOptions extends CheckContext {
  /** The mod's id on EDGEmods. */
  mod: string;
  /** The release's version; its tag is v<version>. */
  version: string;
}

export type StepStatus = 'pass' | 'fail' | 'skip';

export interface StepResult {
  id: string;
  title: string;
  status: StepStatus;
  issues: Issue[];
  /** Plain facts for the report, such as "Owner: octocat". */
  notes: string[];
}

export interface DownloadReport {
  name: string;
  size: number;
  sha256: string;
  contents: ContentSummary;
  scan?: { scanner: string; clean: boolean; findings: string[] };
}

export interface CheckResult {
  /** Every step passed: the release may show. */
  ok: boolean;
  /**
   * A step could not finish (GitHub, the website or the scanner failed, not the mod), so the result says nothing
   * about the mod. No such result is sent: the check runs again later.
   */
  incomplete?: true;
  steps: StepResult[];
  mod?: { id: string; name: string; version: string; owner: string; repo: string; repoId: number };
  downloads: DownloadReport[];
}

interface State {
  registered?: RegisteredMod;
  entry?: RegistryEntry;
  repo?: Repo;
  manifest?: Manifest;
  release?: Release;
  downloads: DownloadReport[];
  /** edgemods.json issues the metadata step reported, so the files step does not repeat them. */
  reported: Set<string>;
}

const issueKey = (i: Issue): string => `${i.path}\n${i.message}`;

class Step {
  readonly issues: Issue[] = [];
  readonly notes: string[] = [];
  /** Failed for a reason outside the mod: see CheckResult.incomplete. */
  incomplete = false;
  constructor(readonly id: string, readonly title: string) {}
  fail(message: string, path = ''): void {
    this.issues.push({ level: 'error', path, message });
  }
  cannotFinish(message: string): void {
    this.incomplete = true;
    this.fail(message);
  }
  warn(message: string, path = ''): void {
    this.issues.push({ level: 'warning', path, message });
  }
  get failed(): boolean {
    return this.issues.some((i) => i.level === 'error');
  }
}

type StepFn = (s: Step, state: State, o: ReleaseCheckOptions) => Promise<void>;

const STEPS: [string, string, StepFn][] = [
  ['registry', 'On the EDGEmods registry', checkRegistered],
  ['repository', "The mod's repository", checkRegisteredRepository],
  ['metadata', 'edgemods.json at the release', checkTaggedMetadata],
  ['requirements', 'Requirements on EDGEmods', checkRequirementsStep],
  ['release', 'The release', checkReleaseStep],
  ['files', 'The mod page and images', checkFiles],
  ['downloads', 'The downloads: contents and malware scan', checkDownloads],
];

async function runSteps(state: State, options: ReleaseCheckOptions): Promise<{ steps: StepResult[]; incomplete: boolean }> {
  const steps: StepResult[] = [];
  let stopped = false;
  let incomplete = false;
  for (const [id, title, fn] of STEPS) {
    if (stopped) {
      steps.push({ id, title, status: 'skip', issues: [], notes: ['Skipped until the problems above are fixed.'] });
      continue;
    }
    const step = new Step(id, title);
    try {
      await fn(step, state, options);
    } catch (err) {
      step.cannotFinish(`The check could not finish: ${err instanceof Error ? err.message : String(err)}. It runs again later; if it happens again, an EDGEmods admin will look.`);
    }
    steps.push({ id, title, status: step.failed ? 'fail' : 'pass', issues: step.issues, notes: step.notes });
    if (step.incomplete) incomplete = true;
    if (step.failed) stopped = true;
  }
  return { steps, incomplete };
}

/**
 * Checks one release of a mod on the registry: its first when it is published, then each new one. The mod is found
 * through the registry only, never through anything the release says about itself. The result names the mod whenever
 * it was found, so a failing release can be recorded too: the website then keeps showing the release before it, or,
 * for a new mod, takes its page down and tells the modder why.
 */
export async function runReleaseCheck(options: ReleaseCheckOptions): Promise<CheckResult> {
  if (!ID_PATTERN.test(options.mod)) throw new Error(`"${options.mod}" is not a mod id.`);
  if (!isVersion(options.version)) throw new Error(`"${options.version}" is not a version such as 1.2.0.`);
  const state: State = { downloads: [], reported: new Set() };
  const { steps, incomplete } = await runSteps(state, options);
  const ok = steps.every((s) => s.status === 'pass');
  const { registered, entry, repo, manifest } = state;
  return {
    ok,
    ...(incomplete ? { incomplete: true as const } : {}),
    steps,
    downloads: state.downloads,
    ...(registered && entry
      ? { mod: { id: registered.id, name: manifest?.name ?? registered.id, version: options.version, owner: repo?.owner.login ?? registered.owner, repo: repo?.htmlUrl ?? entry.repo, repoId: entry.repoId } }
      : {}),
  };
}

async function checkRegistered(s: Step, state: State, o: ReleaseCheckOptions): Promise<void> {
  const [found] = await o.registry.find([o.mod]);
  if (!found) return s.fail(`"${o.mod}" is not on the EDGEmods registry.`);
  state.registered = found;
  state.entry = found.entry;
  s.notes.push(`Registered: ${found.entry.repo} (repository id ${found.entry.repoId}).`);
}

/** The repository must still be the one that was published, and still belong to the account that owned it. */
async function checkRegisteredRepository(s: Step, state: State, o: ReleaseCheckOptions): Promise<void> {
  const { entry } = state as Required<Pick<State, 'entry'>>;
  const repo = await o.github.repo(repoFromUrl(entry.repo)!);
  if (!repo) return s.fail(`The repository ${entry.repo} was not found. It must exist and be public.`);
  state.repo = repo;
  s.notes.push(`Repository: ${repo.htmlUrl} (id ${repo.id}).`);
  if (repo.id !== entry.repoId) {
    s.fail(`${repo.fullName} is not the repository that was published (GitHub id ${entry.repoId}). It was deleted and made again, or renamed over.`);
  }
  if (repo.owner.id !== entry.ownerId) s.fail(`${repo.fullName} now belongs to ${repo.owner.login}, not to the account that published it.`);
  if (repo.private) s.fail(`${repo.fullName} is private. Mods on EDGEmods are public repositories.`);
  if (repo.disabled) s.fail(`GitHub has disabled ${repo.fullName}.`);
  if (o.blocklist) {
    const { blocked } = await o.blocklist.check({ ownerId: repo.owner.id, login: repo.owner.login, repoId: repo.id });
    if (blocked) s.fail('This account or repository cannot publish on EDGEmods. Contact the EDGEmods admins if you think this is a mistake.');
  } else {
    s.notes.push('Blocklist: not connected.');
  }
}

/** The release's own edgemods.json, at its tag, is what the release publishes. */
async function checkTaggedMetadata(s: Step, state: State, o: ReleaseCheckOptions): Promise<void> {
  const { repo, registered } = state as Required<Pick<State, 'repo' | 'registered'>>;
  const tag = releaseTag(o.version);
  const bytes = await o.github.file(repo.fullName, tag, MANIFEST_FILE);
  if (!bytes) return s.fail(`${repo.fullName} has no ${MANIFEST_FILE} at the tag ${tag}, or no tag ${tag}.`);
  const parsed = parseManifest(new TextDecoder().decode(bytes));
  for (const i of parsed.issues) {
    (i.level === 'error' ? s.fail : s.warn).call(s, i.message, i.path);
    state.reported.add(issueKey(i));
  }
  const m = parsed.manifest;
  if (!m) return;
  state.manifest = m;
  s.notes.push(`${m.name} ${m.version}, ${m.type}.`);
  if (m.id !== registered.id) s.fail(`At ${tag}, edgemods.json says the mod id is "${m.id}", not "${registered.id}".`, 'id');
  if (m.version !== o.version) s.fail(`At ${tag}, edgemods.json says the version is ${m.version}, not ${o.version}. Tag the commit that has the new version.`, 'version');
  if (m.author.github.toLowerCase() !== repo.owner.login.toLowerCase()) {
    s.fail(`At ${tag}, edgemods.json names "${m.author.github}" as the author's GitHub login, but the repository belongs to ${repo.owner.login}.`, 'author.github');
  }
}

/**
 * Each EDGEmods mod the release needs, for the whole mod or for one file, must be on EDGEmods and have the release
 * the modder picked, so installing can resolve the chain. Outside links are the modder's to keep right.
 */
async function checkRequirementsStep(s: Step, state: State, o: ReleaseCheckOptions): Promise<void> {
  const { manifest } = state as Required<Pick<State, 'manifest'>>;
  const placed = allRequirements(manifest);
  const links = placed.filter((p) => !isModRequirement(p.requirement)).length;
  const mods = placed.filter((p): p is PlacedRequirement & { requirement: ModRequirement } => isModRequirement(p.requirement));
  if (!mods.length) s.notes.push('No requirements on EDGEmods.');
  const known = mods.length ? new Map((await o.registry.find([...new Set(mods.map((m) => m.requirement.mod))])).map((r) => [r.id, r])) : new Map<string, RegisteredMod>();

  for (const { requirement: r, file } of mods) {
    const who = file ? `"${file}" needs` : 'The mod needs';
    const wanted = `${r.mod} ${r.exact ? `exactly ${r.version}` : `${r.version} or newer`}`;
    const at = known.get(r.mod);
    if (!at) {
      s.fail(`${who} "${r.mod}", but no mod with that id is on EDGEmods. Pick it from the search box in the publishing form, or link to it outside EDGEmods.`);
      continue;
    }
    const fullName = repoFromUrl(at.entry.repo);
    const tag = releaseTag(r.version);
    const release = fullName ? await o.github.releaseByTag(fullName, tag) : undefined;
    if (!release || release.draft) {
      s.fail(`${who} ${r.mod} ${r.version}, but ${r.mod} has no release ${r.version} (tag ${tag}). Pick one of its releases in the publishing form.`);
      continue;
    }
    s.notes.push(`${who} ${wanted}.`);
  }
  if (links) s.notes.push(`${links} link(s) outside EDGEmods, not checked.`);
}

async function checkReleaseStep(s: Step, state: State, o: CheckContext): Promise<void> {
  const { repo, manifest } = state as Required<Pick<State, 'repo' | 'manifest'>>;
  const tag = releaseTag(manifest.version);
  const release = await o.github.releaseByTag(repo.fullName, tag);
  if (!release || release.draft) return s.fail(`There is no published release tagged "${tag}" on ${repo.fullName}. Publish one with the mod's files attached.`);
  state.release = release;
  s.notes.push(`Release ${release.tag}${release.prerelease ? ' (pre-release)' : ''}, ${release.assets.length} file(s).`);
  for (const i of checkRelease(manifest, { tag: release.tag, assets: release.assets })) (i.level === 'error' ? s.fail : s.warn).call(s, i.message, i.path);

  // The release's own edgemods.json is what gets published; it must describe this version.
  const atTag = await o.github.file(repo.fullName, tag, MANIFEST_FILE);
  if (!atTag) return s.fail(`The commit tagged ${tag} has no ${MANIFEST_FILE}.`);
  const parsed = parseManifest(new TextDecoder().decode(atTag));
  const tagged = parsed.manifest;
  if (!tagged) {
    for (const i of parsed.issues.filter((x) => x.level === 'error')) s.fail(`In the commit tagged ${tag}: ${i.message}`, i.path);
  } else if (tagged.version !== manifest.version || tagged.id !== manifest.id) {
    s.fail(`The commit tagged ${tag} has edgemods.json for ${tagged.id} ${tagged.version}, not ${manifest.id} ${manifest.version}. Tag the commit that has the new version.`);
  }
}

async function checkFiles(s: Step, state: State, o: CheckContext): Promise<void> {
  const { repo, release } = state as Required<Pick<State, 'repo' | 'release'>>;
  const result = await checkModFiles(githubFiles(o.github, repo.fullName, release.tag));
  for (const i of result.issues) {
    // edgemods.json was checked already; repeat only what is about the files themselves.
    if (state.reported.has(issueKey(i))) continue;
    if (i.path.startsWith('images') || i.path === 'page' || i.path === 'changelog' || i.path === '') (i.level === 'error' ? s.fail : s.warn).call(s, i.message, i.path);
  }
}

async function checkDownloads(s: Step, state: State, o: CheckContext): Promise<void> {
  const { repo, release, manifest } = state as Required<Pick<State, 'repo' | 'release' | 'manifest'>>;
  if (!o.scanner && !o.noScan) return s.cannotFinish('The malware scanner is not available, so the downloads cannot be checked. An EDGEmods admin will look.');
  if (o.noScan) s.notes.push('Not scanned for malware: a check for a PC\'s own website only.');
  const max = o.maxDownloadBytes ?? 8 * 1024 ** 3;
  const assets = manifest.files.map((f) => release.assets.find((a) => a.name === f.name)!);
  const total = assets.reduce((n, a) => n + a.size, 0);
  if (total > max) return s.fail(`The downloads add up to ${formatBytes(total)}; EDGEmods checks up to ${formatBytes(max)} per mod.`);

  const work = o.workDir ?? (await mkdtemp(join(tmpdir(), 'edgemods-check-')));
  try {
    for (const asset of assets) {
      const file = join(work, `${asset.id}-${asset.name}`);
      await o.github.downloadAsset(repo.fullName, asset.id, file);
      try {
        const { size } = await stat(file);
        if (size !== asset.size) {
          s.fail(`"${asset.name}" downloaded as ${formatBytes(size)}, but GitHub lists it as ${formatBytes(asset.size)}.`);
          continue;
        }
        const hash = await sha256(file);
        let entries;
        try {
          entries = await listArchive(file, asset.name);
        } catch (err) {
          s.fail(err instanceof ArchiveError ? `"${asset.name}": ${err.message}` : `"${asset.name}" could not be read.`);
          continue;
        }
        if (entries.length === 0) s.fail(`"${asset.name}" is empty.`);
        for (const problem of unsafePaths(entries)) s.fail(`"${asset.name}": ${problem}`);
        const locked = entries.filter((e) => e.encrypted);
        if (locked.length) s.fail(`"${asset.name}" has ${locked.length} file(s) protected with a password, so EDGEmods cannot check them. Upload it without a password.`);

        const manifests = await readSmallFiles(file, asset.name, rednodeManifests(entries));
        const rednode = rednodeContents(entries, manifests);
        for (const problem of rednode?.problems ?? []) s.fail(`"${asset.name}": ${problem} REDnode would not load that package.`);
        const contents = withRednode(summarize(entries), entries, rednode);
        contents.browser = browserContents(asset.name, entries.map((e) => e.path));
        s.notes.push(contents.browser.deploys
          ? `${asset.name}: Browser Deck can install it${contents.browser.plugins ? `, leaving ${contents.browser.plugins} game plugin file(s) for the player to unzip` : ''}.`
          : `${asset.name}: needs EDGEdeck, as ${contents.browser.needs}.`);
        if (rednode?.packages.length) {
          s.notes.push(`${asset.name}: REDnode package(s) ${rednode.packages.map((k) => k.id).join(', ')}${rednode.only ? ', REDnode only, so it can install from the game' : ''}.`);
        }
        const report: DownloadReport = { name: asset.name, size: asset.size, sha256: hash, contents };
        if (o.scanner && !o.noScan) {
          try {
            const scan = await o.scanner.scan(file);
            report.scan = { scanner: o.scanner.name, ...scan };
            if (!scan.clean) s.fail(`${o.scanner.name} found ${scan.findings.join(', ')} in "${asset.name}". The mod cannot be published with it.`);
          } catch (err) {
            s.cannotFinish(err instanceof ScannerUnavailable ? `${err.message} "${asset.name}" was not scanned.` : `"${asset.name}" could not be scanned.`);
          }
        }
        state.downloads.push(report);
        s.notes.push(`${asset.name}: ${contents.files} file(s), ${formatBytes(contents.size)} unpacked, sha256 ${hash.slice(0, 12)}…`);
        if (contents.runsCode.length) {
          s.notes.push(`${asset.name} contains files that run code (${contents.runsCode.length}): the mod page will say so.`);
        }
      } finally {
        await rm(file, { force: true });
      }
    }
  } finally {
    if (!o.workDir) await rm(work, { recursive: true, force: true });
  }
  if (manifest.type === 'rednode' && state.downloads.length === assets.length && !state.downloads.some((d) => d.contents.rednode?.packages.length)) {
    s.fail('The mod\'s type is REDnode, but no download has a rednode-app.json. Pick another type, or add the REDnode package.', 'type');
  }
}

/** A repository at a ref, as a source for checkModFiles. */
export function githubFiles(github: GitHub, fullName: string, ref: string): ModFiles {
  return {
    list: () => github.tree(fullName, ref),
    async read(path) {
      const bytes = await github.file(fullName, ref, path);
      if (!bytes) throw new Error(`${path} could not be read from ${fullName}`);
      return bytes;
    },
  };
}

/** How many letters apart two ids are (edit distance), for warning about a new id very close to an existing one. */
export function idDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = temp;
    }
  }
  return row[b.length];
}
