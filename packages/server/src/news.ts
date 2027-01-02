// News (the owner, 2027-01-02): stories EDGEmods' admins write in Admin › News, shown on the News page (/news, a card
// each), on each story's own page (/news/<slug>) and as the home page's "03 News" column (the five newest). A story
// is a draft until an admin publishes it; only published stories show, and a draft's page is for admins. The text is
// markdown, made safe by the indexer's renderMarkdown (no images from elsewhere: a story has one picture of its own,
// uploaded and checked here).

import type { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readImageInfo, type ImageFormat } from '@edgemodders/edgemods-format';
import { renderMarkdown } from '@edgemodders/edgemods-indexer';

export const NEWS_MIGRATION = `CREATE TABLE news (
     id INTEGER PRIMARY KEY,
     slug TEXT NOT NULL UNIQUE,           -- the story's address, /news/<slug>; kept when the title changes
     title TEXT NOT NULL,
     summary TEXT NOT NULL,               -- the card's and the home column's words
     body TEXT NOT NULL,                  -- markdown
     picture TEXT,                        -- png, jpeg or webp: the picture's format, its file in <data>/news/<id>.<format>
     status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
     published_at TEXT,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL,
     author_id TEXT NOT NULL,
     author_name TEXT NOT NULL
   );
   CREATE INDEX news_published ON news (status, published_at);`;

export const NEWS_LIMITS = { title: 120, summary: 300, body: 40_000, picture: 5 * 1024 * 1024 } as const;

export interface NewsItem {
  id: number;
  slug: string;
  title: string;
  summary: string;
  body: string;
  picture?: ImageFormat;
  status: 'draft' | 'published';
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
  authorName: string;
}

type Row = Record<string, any>;

const toItem = (r: Row): NewsItem => ({
  id: r.id, slug: r.slug, title: r.title, summary: r.summary, body: r.body, picture: r.picture ?? undefined, status: r.status,
  publishedAt: r.published_at ?? undefined, createdAt: r.created_at, updatedAt: r.updated_at, authorName: r.author_name,
});

/** A slug from a title: lower case words joined by hyphens, at most 60 characters. */
export function slugOf(title: string): string {
  const s = title.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  return s || 'story';
}

/** A story's fields as an admin's form sent them, checked; a string says what is wrong. */
export function parseStory(f: { title?: unknown; summary?: unknown; body?: unknown }): { title: string; summary: string; body: string } | string {
  const s = (v: unknown): string => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim() : '');
  const title = s(f.title).replace(/\s+/g, ' ');
  const summary = s(f.summary).replace(/\s+/g, ' ');
  const body = s(f.body);
  if (!title) return 'Give the story a title.';
  if ([...title].length > NEWS_LIMITS.title) return `The title is longer than ${NEWS_LIMITS.title} characters.`;
  if (!summary) return 'Write a summary: the card and the home page show it.';
  if ([...summary].length > NEWS_LIMITS.summary) return `The summary is longer than ${NEWS_LIMITS.summary} characters.`;
  if (body.length > NEWS_LIMITS.body) return `The story is longer than ${NEWS_LIMITS.body.toLocaleString('en')} characters.`;
  return { title, summary, body };
}

/** A story's text as safe HTML: the indexer's rules for strangers' markdown; images from elsewhere are left out. */
export function storyHtml(body: string): string {
  return renderMarkdown(body, { modId: 'news', repo: 'edgemodders/news', dir: '', files: new Set() }).html;
}

export class News {
  constructor(private readonly db: DatabaseSync, private readonly dataDir: string, private readonly now: () => Date = () => new Date()) {}

  private dir(): string {
    return join(this.dataDir, 'news');
  }

  /** The published stories, newest first. */
  published(limit = 50, offset = 0): NewsItem[] {
    return (this.db.prepare(`SELECT * FROM news WHERE status = 'published' ORDER BY published_at DESC, id DESC LIMIT ? OFFSET ?`).all(limit, offset) as Row[]).map(toItem);
  }

  countPublished(): number {
    return (this.db.prepare(`SELECT count(*) AS n FROM news WHERE status = 'published'`).get() as Row).n as number;
  }

  /** Every story, drafts first, then newest published: for Admin › News. */
  all(): NewsItem[] {
    return (this.db.prepare(`SELECT * FROM news ORDER BY status = 'published', coalesce(published_at, updated_at) DESC, id DESC`).all() as Row[]).map(toItem);
  }

  bySlug(slug: string): NewsItem | undefined {
    const r = this.db.prepare('SELECT * FROM news WHERE slug = ?').get(slug) as Row | undefined;
    return r ? toItem(r) : undefined;
  }

  byId(id: number): NewsItem | undefined {
    const r = this.db.prepare('SELECT * FROM news WHERE id = ?').get(id) as Row | undefined;
    return r ? toItem(r) : undefined;
  }

  private freeSlug(title: string, id?: number): string {
    const base = slugOf(title);
    for (let n = 1; ; n++) {
      const slug = n === 1 ? base : `${base}-${n}`;
      const taken = this.db.prepare('SELECT id FROM news WHERE slug = ?').get(slug) as Row | undefined;
      if (!taken || taken.id === id) return slug;
    }
  }

  /** A new draft; answers it. */
  create(f: { title: string; summary: string; body: string }, author: { id: string; name: string }): NewsItem {
    const at = this.now().toISOString();
    const r = this.db.prepare(`INSERT INTO news (slug, title, summary, body, status, created_at, updated_at, author_id, author_name)
      VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?)`).run(this.freeSlug(f.title), f.title, f.summary, f.body, at, at, author.id, author.name);
    return this.byId(Number(r.lastInsertRowid))!;
  }

  /** New words for a story. Its address stays as it was, so links to it keep working. */
  update(id: number, f: { title: string; summary: string; body: string }): NewsItem | undefined {
    this.db.prepare('UPDATE news SET title = ?, summary = ?, body = ?, updated_at = ? WHERE id = ?').run(f.title, f.summary, f.body, this.now().toISOString(), id);
    return this.byId(id);
  }

  /** Published now (the first time), or back to a draft. */
  setStatus(id: number, status: 'draft' | 'published'): NewsItem | undefined {
    const at = this.now().toISOString();
    if (status === 'published') this.db.prepare(`UPDATE news SET status = 'published', published_at = coalesce(published_at, ?), updated_at = ? WHERE id = ?`).run(at, at, id);
    else this.db.prepare(`UPDATE news SET status = 'draft', updated_at = ? WHERE id = ?`).run(at, id);
    return this.byId(id);
  }

  remove(id: number): boolean {
    const item = this.byId(id);
    if (!item) return false;
    if (item.picture) rmSync(join(this.dir(), `${id}.${item.picture}`), { force: true });
    this.db.prepare('DELETE FROM news WHERE id = ?').run(id);
    return true;
  }

  /** The story's picture: a PNG, JPEG or WebP of at most 5 MB, checked by its bytes. A string says what is wrong. */
  setPicture(id: number, bytes: Buffer): string | undefined {
    const item = this.byId(id);
    if (!item) return 'There is no such story.';
    if (bytes.length > NEWS_LIMITS.picture) return 'The picture is larger than 5 MB.';
    const info = readImageInfo(bytes);
    if (!info) return 'That is not a PNG, JPEG or WebP picture.';
    mkdirSync(this.dir(), { recursive: true });
    if (item.picture) rmSync(join(this.dir(), `${id}.${item.picture}`), { force: true });
    writeFileSync(join(this.dir(), `${id}.${info.format}`), bytes);
    this.db.prepare('UPDATE news SET picture = ?, updated_at = ? WHERE id = ?').run(info.format, this.now().toISOString(), id);
    return undefined;
  }

  removePicture(id: number): void {
    const item = this.byId(id);
    if (!item?.picture) return;
    rmSync(join(this.dir(), `${id}.${item.picture}`), { force: true });
    this.db.prepare('UPDATE news SET picture = NULL, updated_at = ? WHERE id = ?').run(this.now().toISOString(), id);
  }

  /** The picture's bytes and type, for /news/<slug>/picture. */
  picture(item: NewsItem): { bytes: Buffer; type: string } | undefined {
    if (!item.picture) return undefined;
    const file = join(this.dir(), `${item.id}.${item.picture}`);
    if (!existsSync(file)) return undefined;
    return { bytes: readFileSync(file), type: `image/${item.picture}` };
  }
}
