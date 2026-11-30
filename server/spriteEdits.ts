import type { Database } from "./db";

export const MAX_SPRITE_NOTE_LENGTH = 500;

export const SPRITE_EDIT_LIST_LIMIT = 200;

export type SpriteEditSummary = {
  id: number;
  file: string;
  at: number;
  author: string;
  note: string;
  sha256: string;
  width: number;
  height: number;
};

export type NewSpriteEdit = Omit<SpriteEditSummary, "id" | "sha256"> & {
  bytes: Uint8Array<ArrayBuffer>;
};

const SUMMARY_COLUMNS = "id, file, at, author, note, sha256, width, height";

/**
 * Every save is a new row and nothing is overwritten, so an edit made on a
 * phone can be fetched by its id long after later saves. The rows live in the
 * world's own database, which a deploy's seed never touches.
 */
export class SpriteEdits {
  constructor(private readonly db: Database) {}

  async add(edit: NewSpriteEdit): Promise<SpriteEditSummary> {
    const sha256 = await hexDigest(edit.bytes);
    const insert = await this.db.prepare(
      `INSERT INTO sprite_edit (file, at, author, note, sha256, width, height, bytes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    );
    const row = (await insert.get([
      edit.file,
      edit.at,
      edit.author,
      edit.note,
      sha256,
      edit.width,
      edit.height,
      edit.bytes,
    ])) as { id: number };
    const { bytes: _bytes, ...summary } = edit;
    return { ...summary, id: row.id, sha256 };
  }

  async list(file: string | undefined, limit: number): Promise<SpriteEditSummary[]> {
    const select = file
      ? await this.db.prepare(
          `SELECT ${SUMMARY_COLUMNS} FROM sprite_edit WHERE file = ? ORDER BY id DESC LIMIT ?`,
        )
      : await this.db.prepare(
          `SELECT ${SUMMARY_COLUMNS} FROM sprite_edit ORDER BY id DESC LIMIT ?`,
        );
    return (await select.all(file ? [file, limit] : [limit])) as SpriteEditSummary[];
  }

  async bytes(id: number): Promise<{ file: string; bytes: Uint8Array<ArrayBuffer> } | null> {
    const select = await this.db.prepare("SELECT file, bytes FROM sprite_edit WHERE id = ?");
    const row = (await select.get([id])) as { file: string; bytes: Uint8Array } | undefined;
    if (!row) return null;
    return { file: row.file, bytes: new Uint8Array(row.bytes) as Uint8Array<ArrayBuffer> };
  }
}

async function hexDigest(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
