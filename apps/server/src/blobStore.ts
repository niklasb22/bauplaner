import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { type Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { exists, fsyncDir, fsyncFile } from "./fsUtil.ts";

export const blobRelativePath = (hash: string): string => `blobs/sha256/${hash.slice(0, 2)}/${hash}`;

/** Dateien liegen unter ihrer Prüfsumme und werden nie überschrieben oder gelöscht. */
export class BlobStore {
  constructor(
    private readonly storeDir: string,
    private readonly tmpDir: string,
  ) {}

  path(hash: string): string {
    return path.join(this.storeDir, blobRelativePath(hash));
  }

  async put(source: Readable): Promise<{ hash: string; size: number }> {
    const tmp = path.join(this.tmpDir, `upload-${randomUUID()}`);
    const sha = createHash("sha256");
    let size = 0;
    const measure = new Transform({
      transform(chunk, _encoding, done) {
        sha.update(chunk);
        size += chunk.length;
        done(null, chunk);
      },
    });
    try {
      await pipeline(source, measure, fs.createWriteStream(tmp, { flags: "wx" }));
      await fsyncFile(tmp);
      const hash = sha.digest("hex");
      const target = this.path(hash);
      if (!exists(target)) {
        await fsp.mkdir(path.dirname(target), { recursive: true });
        await fsp.rename(tmp, target);
        await fsyncDir(path.dirname(target));
      }
      return { hash, size };
    } finally {
      await fsp.rm(tmp, { force: true });
    }
  }
}
