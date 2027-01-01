// The Project view (docs/design.md, "Three more ways onto EDGEmods", section 3; the owner, 2027-01-01): the REDcode
// project open now, in EDGEmods' side bar, so a modder need not hop back and forth to REDcode. Buttons: Pack (REDcode's
// pack()), Publish... (the Publish steps, filled in from the project), Open in REDcode. REDcode is reached only through
// its exported API (REDcode's docs/api.md); without it the view says so and EDGEmods works as before.

import * as vscode from 'vscode';
import { describeProject, publishRemote, PublishClient, readProject, type Api, type ProjectFacts, type RedcodeProject } from './core/index.js';

export const REDCODE_ID = 'edgemodders.redcode-cyberpunk';

/** The little of REDcode's API (version 1) this uses. */
export interface RedcodeApi {
  apiVersion: number;
  project(): RedcodeProject | undefined;
  onDidChangeProject: vscode.Event<RedcodeProject | undefined>;
  pack(options?: unknown): Promise<{ packedDir: string; archive?: string; archiveFiles?: string[]; warnings?: string[] }>;
  revealInProject?(file: string): Promise<boolean>;
}

/** REDcode's API, activating REDcode when it is installed; undefined without it or when it could not start. */
export async function redcodeApi(): Promise<RedcodeApi | undefined> {
  const ext = vscode.extensions.getExtension<RedcodeApi | undefined>(REDCODE_ID);
  if (!ext) return undefined;
  try {
    const api = ext.isActive ? ext.exports : await ext.activate();
    return api?.apiVersion === 1 ? api : undefined;
  } catch {
    return undefined;
  }
}

export interface ProjectHost {
  api(): Api;
  signedIn(): Promise<boolean>;
  log(line: string): void;
  publish(folder: vscode.Uri): Promise<void>;
}

interface Line {
  label: string;
  value: string;
  tooltip?: string;
  command?: vscode.Command;
  icon?: string;
}

export class ProjectView implements vscode.TreeDataProvider<Line>, vscode.Disposable {
  static readonly id = 'edgemods.project';
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private readonly subs: vscode.Disposable[] = [];
  private redcode: RedcodeApi | undefined;
  private facts: ProjectFacts | undefined;
  /** Where the project is on GitHub and EDGEmods; asked only when signed in, and again on Refresh. */
  private where: { github?: string; modId?: string; asked: boolean } = { asked: false };
  private reading: Promise<void> | undefined;

  constructor(private readonly host: ProjectHost) {}

  /** Connects to REDcode; called once the extension is up. */
  async start(): Promise<void> {
    this.redcode = await redcodeApi();
    await vscode.commands.executeCommand('setContext', 'edgemods.redcode', Boolean(this.redcode));
    if (this.redcode) this.subs.push(this.redcode.onDidChangeProject(() => void this.refresh(false)));
    this.subs.push(vscode.extensions.onDidChange(async () => {
      if (this.redcode) return;
      this.redcode = await redcodeApi();
      if (!this.redcode) return;
      await vscode.commands.executeCommand('setContext', 'edgemods.redcode', true);
      this.subs.push(this.redcode.onDidChangeProject(() => void this.refresh(false)));
      void this.refresh(false);
    }));
    await this.refresh(false);
  }

  project(): RedcodeProject | undefined {
    return this.redcode?.project();
  }

  /** The facts as the view shows them, read fresh (for mods_project). */
  async current(): Promise<{ facts?: ProjectFacts; github?: string; modId?: string; redcode: boolean }> {
    await this.refresh(false);
    return { facts: this.facts, github: this.where.github, modId: this.where.modId, redcode: Boolean(this.redcode) };
  }

  /** Reads the project again; `ask` asks EDGEmods where it is (only when signed in). */
  refresh(ask = true): Promise<void> {
    this.reading = (async () => {
      const p = this.project();
      await vscode.commands.executeCommand('setContext', 'edgemods.hasProject', Boolean(p));
      if (!p) {
        this.facts = undefined;
        this.where = { asked: false };
        return this.changed.fire();
      }
      const before = this.facts?.project.dir;
      try {
        this.facts = await readProject(p);
      } catch (err) {
        this.host.log(`project: ${err instanceof Error ? err.message : String(err)}`);
        this.facts = undefined;
      }
      if (before !== p.dir) this.where = { asked: false };
      this.where.github = await githubOf(p.dir);
      if ((ask || !this.where.asked) && this.where.github && (await this.host.signedIn())) {
        try {
          const status = await new PublishClient(this.host.api()).status();
          const repo = status.repos.find((r) => r.fullName.toLowerCase() === this.where.github!.toLowerCase());
          this.where.modId = repo?.modId;
          this.where.asked = true;
        } catch (err) {
          this.host.log(`project: could not ask EDGEmods about ${this.where.github}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      this.changed.fire();
    })();
    return this.reading;
  }

  getTreeItem(line: Line): vscode.TreeItem {
    const item = new vscode.TreeItem(line.label, vscode.TreeItemCollapsibleState.None);
    item.description = line.value;
    item.tooltip = line.tooltip ?? `${line.label}: ${line.value}`;
    if (line.command) item.command = line.command;
    if (line.icon) item.iconPath = new vscode.ThemeIcon(line.icon);
    return item;
  }

  getChildren(line?: Line): Line[] {
    if (line || !this.facts) return [];
    const f = this.facts;
    const lines: Line[] = describeProject(f).map((l) => ({ ...l }));
    const icons: Record<string, string> = { Project: 'project', 'Mod name': 'tag', Version: 'versions', Folder: 'folder', 'Last pack': 'package', Archives: 'file-zip', 'Looks like': 'symbol-misc' };
    for (const l of lines) l.icon = icons[l.label];
    const folder = lines.find((l) => l.label === 'Folder');
    if (folder) folder.command = { title: 'Reveal', command: 'revealFileInOS', arguments: [vscode.Uri.file(f.project.file)] };
    lines.push({
      label: 'On GitHub',
      value: this.where.github ?? 'Not yet',
      icon: 'github',
      ...(this.where.github ? { command: { title: 'Open', command: 'vscode.open', arguments: [vscode.Uri.parse(`https://github.com/${this.where.github}`)] } } : {}),
    });
    const site = this.host.api();
    lines.push({
      label: 'On EDGEmods',
      value: this.where.modId ? `As ${this.where.modId}` : this.where.asked ? 'Not yet' : this.where.github ? 'Sign in to see' : 'Not yet',
      icon: 'globe',
      ...(this.where.modId ? { command: { title: 'Open', command: 'edgemods.openMod', arguments: [this.where.modId] } } : {}),
      tooltip: this.where.modId ? `${site.page(`/mods/${encodeURIComponent(this.where.modId)}`)}` : 'Publish... puts it on EDGEmods',
    });
    if (f.leaveOut.length) {
      lines.push({ label: 'Left out when published', value: f.leaveOut.map((r) => r.line).join(', '), icon: 'eye-closed', tooltip: f.leaveOut.map((r) => `${r.line}: ${r.why}`).join('\n') });
    }
    return lines;
  }

  /** Pack: REDcode's own Pack, with its progress. */
  async pack(): Promise<boolean> {
    if (!this.redcode || !this.project()) return false;
    const name = this.project()!.name;
    const before = this.facts?.pack?.at;
    try {
      const r = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Packing ${name}` }, () => this.redcode!.pack());
      if (r.warnings?.length) void vscode.window.showWarningMessage(`Packed, with ${r.warnings.length === 1 ? 'a warning' : `${r.warnings.length} warnings`}: ${r.warnings.join(' ')}`);
      await this.refresh(false);
      // REDcode says nothing in the window when there was nothing to pack, only in its log (EDGEweb's run of test 15).
      if (!this.facts?.pack || this.facts.pack.at === before) {
        void vscode.window.showWarningMessage(`Nothing was packed: ${name} has no files in source/archive or source/resources yet. Add files in REDcode's Project view, then Pack again.`, 'Open in REDcode').then((c) => (c ? this.openInRedcode() : undefined));
        return false;
      }
      return true;
    } catch (err) {
      void vscode.window.showErrorMessage(`The pack did not work: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  async publish(): Promise<void> {
    const p = this.project();
    if (!p) return void vscode.window.showInformationMessage('Open a project in REDcode first.');
    await this.host.publish(vscode.Uri.file(p.dir));
    await this.refresh(true);
  }

  /**
   * REDcode's Project view with the project picked. Its tree holds the project's source folders, not the .cpmodproj
   * (revealInProject answered false for that file in EDGEweb's run of test 15, 2027-01-01), so the archive folder is
   * revealed, then the resources and raw folders; else the view is only focused.
   */
  async openInRedcode(): Promise<void> {
    const p = this.project();
    if (p && typeof this.redcode?.revealInProject === 'function') {
      for (const target of [p.archive, p.resources, p.raw]) {
        if (target && (await this.redcode.revealInProject(target).catch(() => false))) return;
      }
    }
    await vscode.commands.executeCommand('redcode.project.focus');
  }

  dispose(): void {
    this.subs.forEach((s) => s.dispose());
    this.changed.dispose();
  }
}

/** The GitHub repository the folder's git remote points at (origin first), read through VS Code's Git. */
async function githubOf(dir: string): Promise<string | undefined> {
  try {
    const ext = vscode.extensions.getExtension<{ getAPI(v: 1): { getRepository(uri: vscode.Uri): { state: { remotes: { name: string; fetchUrl?: string; pushUrl?: string }[] } } | null } }>('vscode.git');
    if (!ext) return undefined;
    const git = (ext.isActive ? ext.exports : await ext.activate()).getAPI(1);
    return publishRemote(git.getRepository(vscode.Uri.file(dir))?.state.remotes ?? []);
  } catch {
    return undefined;
  }
}
