const DRAFT_PREFIX = "stapes:sprite-draft:";

export type Draft = { at: number; png: Uint8Array<ArrayBuffer> };

/**
 * A phone browser drops a tab it has put in the background, so the sheet being
 * drawn is kept in this browser as it changes and offered back on the next
 * visit, until it is saved or thrown away.
 */
export function writeDraft(file: string, png: Uint8Array): void {
  let text = "";
  for (const byte of png) text += String.fromCharCode(byte);
  try {
    window.localStorage.setItem(
      DRAFT_PREFIX + file,
      JSON.stringify({ at: Date.now(), png: btoa(text) }),
    );
  } catch {
    return;
  }
}

export function readDraft(file: string): Draft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_PREFIX + file);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: unknown; png?: unknown };
    if (typeof parsed.at !== "number" || typeof parsed.png !== "string") return null;
    const text = atob(parsed.png);
    const png = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) png[i] = text.charCodeAt(i);
    return { at: parsed.at, png };
  } catch {
    return null;
  }
}

export function clearDraft(file: string): void {
  try {
    window.localStorage.removeItem(DRAFT_PREFIX + file);
  } catch {
    return;
  }
}
