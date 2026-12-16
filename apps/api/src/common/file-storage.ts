import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { del, get as getBlob, put as putBlob } from '@vercel/blob';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { env } from '../config/env.js';

/** What an upload interceptor hands over (multer's in-memory file). */
export interface UploadedFileData {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/** Documents people may attach: images and PDFs, recognised by their first bytes, not by their name. */
const SIGNATURES: { type: string; bytes: number[] }[] = [
  { type: 'application/pdf', bytes: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  { type: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47] },
  { type: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  { type: 'image/webp', bytes: [0x52, 0x49, 0x46, 0x46] }, // RIFF…WEBP, checked below
];

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** The real type of a document, or a 400 when it isn't an accepted image or PDF. */
export function documentType(file: UploadedFileData | undefined): string {
  if (!file || file.size === 0) throw new BadRequestException({ message: 'Choose a file', errorCode: 'no_file' });
  const head = file.buffer.subarray(0, 12);
  const match = SIGNATURES.find(
    ({ type, bytes }) =>
      bytes.every((byte, i) => head[i] === byte) &&
      (type !== 'image/webp' || head.subarray(8, 12).toString('latin1') === 'WEBP'),
  );
  if (!match) {
    throw new BadRequestException({ message: 'Only images (JPG, PNG, WebP) and PDF files', errorCode: 'file_type' });
  }
  return match.type;
}

/**
 * Keeps uploaded files under opaque keys (`<companyId>/<uuid>`). With BLOB_READ_WRITE_TOKEN set (on
 * Vercel), files go to a **private** Vercel Blob store: no public URL, read only through the API, which
 * checks who may see them. Otherwise they go to local disk under STORAGE_DIR (development).
 */
@Injectable()
export class FileStorage {
  private readonly root = resolve(env().STORAGE_DIR);
  private readonly blobToken = env().BLOB_READ_WRITE_TOKEN;

  async put(companyId: string, data: Buffer): Promise<string> {
    const key = `${companyId}/${randomUUID()}`;
    if (this.blobToken) {
      await putBlob(key, data, { access: 'private', addRandomSuffix: false, token: this.blobToken });
      return key;
    }
    const path = this.pathOf(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
    return key;
  }

  async get(key: string): Promise<Buffer> {
    if (this.blobToken) {
      const result = await getBlob(key, { access: 'private', token: this.blobToken });
      if (!result || result.statusCode !== 200) throw new NotFoundException('File not found');
      return Buffer.from(await new Response(result.stream).arrayBuffer());
    }
    return readFile(this.pathOf(key));
  }

  async remove(key: string): Promise<void> {
    if (this.blobToken) {
      await del(key, { token: this.blobToken });
      return;
    }
    await rm(this.pathOf(key), { force: true });
  }

  private pathOf(key: string) {
    // Keys are made here, but a bad one must never reach outside the root.
    const path = resolve(join(this.root, key));
    if (!path.startsWith(this.root + '/')) throw new Error('Invalid storage key');
    return path;
  }
}
