import { Injectable } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Readable } from 'node:stream';

export const MEDIA_STORAGE_PROVIDER = 'MEDIA_STORAGE_PROVIDER';

export interface MediaStorageProvider {
  save(storageKey: string, buffer: Buffer): Promise<void>;
  getStream(storageKey: string): Promise<Readable>;
  delete(storageKey: string): Promise<void>;
}

@Injectable()
export class LocalDiskStorageProvider implements MediaStorageProvider {
  private readonly baseDir: string;

  constructor() {
    this.baseDir = path.resolve(process.env.UPLOAD_DIR || 'uploads');
    fs.mkdirSync(this.baseDir, { recursive: true });
  }

  private resolveSafePath(storageKey: string): string {
    const safeName = path.basename(storageKey);
    const full = path.resolve(this.baseDir, safeName);
    if (!full.startsWith(this.baseDir)) {
      throw new Error('Invalid storage key');
    }
    return full;
  }

  async save(storageKey: string, buffer: Buffer): Promise<void> {
    const full = this.resolveSafePath(storageKey);
    await fs.promises.mkdir(path.dirname(full), { recursive: true });
    await fs.promises.writeFile(full, buffer);
  }

  async getStream(storageKey: string): Promise<Readable> {
    const full = this.resolveSafePath(storageKey);
    await fs.promises.access(full, fs.constants.R_OK);
    return fs.createReadStream(full);
  }

  async delete(storageKey: string): Promise<void> {
    const full = this.resolveSafePath(storageKey);
    await fs.promises.unlink(full).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'ENOENT') throw err;
    });
  }
}
