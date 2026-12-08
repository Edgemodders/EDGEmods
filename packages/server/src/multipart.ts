// One uploaded file from a multipart form (Add a mod: the card, the page's pictures, the mod's zips), with busboy.
// Small files are kept in memory; big ones go to a temporary file the caller deletes. A file over the limit is
// refused before it is all read.

import { randomBytes } from 'node:crypto';
import { createWriteStream, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import busboy from 'busboy';
import type { Request } from 'express';

export interface Upload {
  /** The file's name as the browser sent it (no folders). */
  name: string;
  /** In memory, for `to: 'memory'`. */
  bytes?: Buffer;
  /** On disk, for `to: 'disk'`: the caller deletes it. */
  path?: string;
  size: number;
}

export class UploadError extends Error {}

export async function readUpload(req: Request, o: { field: string; max: number; to: 'memory' | 'disk'; dir?: string }): Promise<Upload> {
  const type = req.get('content-type') ?? '';
  if (!type.startsWith('multipart/form-data')) throw new UploadError('That was not a file upload.');
  let bb: busboy.Busboy;
  try {
    bb = busboy({ headers: req.headers, limits: { files: 1, fileSize: o.max, fields: 10, fieldSize: 1024 } });
  } catch {
    throw new UploadError('That was not a file upload.');
  }
  let found: Promise<Upload> | undefined;
  bb.on('file', (field, stream, info) => {
    if (field !== o.field || found) {
      stream.resume();
      return;
    }
    const name = (info.filename ?? '').split(/[\\/]/).pop() ?? '';
    found = (async () => {
      let size = 0;
      let over = false;
      stream.on('data', (chunk: Buffer) => (size += chunk.length));
      stream.on('limit', () => (over = true));
      if (o.to === 'memory') {
        const parts: Buffer[] = [];
        for await (const chunk of stream) parts.push(chunk as Buffer);
        if (over) throw new UploadError(`The file is larger than ${Math.round(o.max / 1024 / 1024)} MB.`);
        return { name, bytes: Buffer.concat(parts), size };
      }
      mkdirSync(o.dir!, { recursive: true });
      const path = join(o.dir!, `upload-${randomBytes(8).toString('hex')}`);
      try {
        await pipeline(stream, createWriteStream(path, { flags: 'wx' }));
      } catch (err) {
        rmSync(path, { force: true });
        throw err;
      }
      if (over) {
        rmSync(path, { force: true });
        throw new UploadError(`The file is larger than ${Math.round(o.max / 1024 / 1024)} MB.`);
      }
      return { name, path, size };
    })();
    found.catch(() => {});
  });
  const done = new Promise<void>((resolve, reject) => {
    bb.on('close', resolve);
    bb.on('error', reject);
  });
  req.pipe(bb);
  await done.catch(() => {
    throw new UploadError('The upload did not finish. Try again.');
  });
  if (!found) throw new UploadError('No file was chosen.');
  return found;
}
