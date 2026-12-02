import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import * as v from "valibot";
import { colourAt, decodePng, type Sheet } from "../app/lib/spriteSheet";

const TILESETS = path.resolve(import.meta.dirname, "..", "data", "tilesets");

const USAGE = `Pulls sprite edits saved in /admin/sprite into data/tilesets/.

  bun run sprite:pull --url <world> [--list]       list the saved edits, newest first
  bun run sprite:pull --url <world> --id <n>       write edit n over its sheet
  bun run sprite:pull --url <world> --file <png>   write the newest edit of that sheet
  bun run sprite:pull --url <world> --latest       write the newest edit of every sheet

--pr <n> stands for --url https://pr-<n>.<PREVIEW_DOMAIN>, read from the
environment or from \`gh variable get PREVIEW_DOMAIN\`.`;

const editSchema = v.object({
  id: v.number(),
  file: v.string(),
  at: v.number(),
  author: v.string(),
  note: v.string(),
  sha256: v.string(),
  width: v.number(),
  height: v.number(),
});

type Edit = v.InferOutput<typeof editSchema>;

const listSchema = v.object({ edits: v.array(editSchema) });

const { values } = parseArgs({
  options: {
    url: { type: "string" },
    pr: { type: "string" },
    id: { type: "string" },
    file: { type: "string" },
    latest: { type: "boolean", default: false },
    list: { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
});

if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

const origin = await worldOrigin();
const edits = await listEdits(origin);

if (values.id) {
  const edit = edits.find((e) => e.id === Number(values.id));
  if (!edit) fail(`${origin} has no sprite edit ${values.id}`);
  await pull(origin, edit);
} else if (values.file) {
  const edit = edits.find((e) => e.file === values.file);
  if (!edit) fail(`${origin} has no sprite edit of ${values.file}`);
  await pull(origin, edit);
} else if (values.latest) {
  const newest = new Map<string, Edit>();
  for (const edit of edits) if (!newest.has(edit.file)) newest.set(edit.file, edit);
  if (newest.size === 0) console.log(`${origin} has no sprite edits yet.`);
  for (const edit of newest.values()) await pull(origin, edit);
} else {
  printList(edits);
}

async function worldOrigin(): Promise<string> {
  if (values.url) return values.url.replace(/\/+$/, "");
  if (!values.pr) fail(USAGE);
  const domain = process.env.PREVIEW_DOMAIN ?? (await ghVariable("PREVIEW_DOMAIN"));
  if (!domain) fail("Set PREVIEW_DOMAIN, or pass --url with the preview's address.");
  return `https://pr-${values.pr}.${domain}`;
}

async function ghVariable(name: string): Promise<string | null> {
  try {
    const run = Bun.spawn(["gh", "variable", "get", name], { stdout: "pipe", stderr: "ignore" });
    const text = (await new Response(run.stdout).text()).trim();
    return (await run.exited) === 0 && text ? text : null;
  } catch {
    return null;
  }
}

async function listEdits(origin: string): Promise<Edit[]> {
  const query = values.file ? `?file=${encodeURIComponent(values.file)}` : "";
  const response = await fetch(`${origin}/api/sprite-edits${query}`);
  if (!response.ok) fail(`${origin} answered ${response.status} to listing sprite edits`);
  return v.parse(listSchema, await response.json()).edits;
}

function printList(edits: Edit[]): void {
  if (edits.length === 0) {
    console.log("No sprite edits saved yet.");
    return;
  }
  for (const edit of edits) {
    const when = new Date(edit.at).toISOString().replace("T", " ").slice(0, 16);
    const note = edit.note ? `  “${edit.note}”` : "";
    console.log(
      `#${edit.id}  ${edit.file}  ${edit.width}×${edit.height}  ${when}  ${edit.author}${note}`,
    );
  }
}

async function pull(origin: string, edit: Edit): Promise<void> {
  const response = await fetch(`${origin}/api/sprite-edits/${edit.id}`);
  if (!response.ok) fail(`${origin} answered ${response.status} to fetching edit ${edit.id}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const sha256 = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
  if (sha256 !== edit.sha256) fail(`Edit ${edit.id} arrived with different bytes than were saved`);

  const target = path.join(TILESETS, edit.file);
  const before = existsSync(target) ? await decodePng(await readFile(target)) : null;
  const after = await decodePng(bytes);
  await writeFile(target, bytes);

  const where = path.relative(process.cwd(), target);
  if (!before) {
    console.log(
      `#${edit.id} → ${where}: a new sheet, which needs an entry in data/tilesets.json before a tile can use it`,
    );
    return;
  }
  console.log(`#${edit.id} → ${where}: ${describeChange(before, after)}`);
}

function describeChange(before: Sheet, after: Sheet): string {
  let changed = 0;
  for (let y = 0; y < after.height; y++) {
    for (let x = 0; x < after.width; x++) {
      const was = x < before.width && y < before.height ? colourAt(before, x, y) : 0;
      if (colourAt(after, x, y) !== was) changed++;
    }
  }
  const grown =
    after.width !== before.width || after.height !== before.height
      ? `, grown from ${before.width}×${before.height} to ${after.width}×${after.height}`
      : "";
  return `${changed} pixel${changed === 1 ? "" : "s"} changed, ${after.mode}${grown}`;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
