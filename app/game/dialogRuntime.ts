import {
  anchorPath,
  clampAmount,
  commandAt,
  listAt,
  type CommandPath,
  type DialogCommand,
  type DialogDef,
  type DialogCondition,
  type DialogOpenTrade,
  type DialogTrade,
  type SwitchTo,
  type TradeTerms,
} from "../lib/dialog";
import { evaluateCondition, type ConditionNode } from "../lib/conditions";
import type { Deal, MerchantState } from "../lib/merchant";
import type { Coord } from "../lib/types";
import { NOBODY } from "./brainRuntime";
import { scaleTerms, type DealRefusal } from "./trade";

export type TalkAction =
  | { kind: "open"; ref: { x: number; y: number; z: number; stackIndex: number } }
  | { kind: "choose"; index: number }
  | { kind: "trade"; amount: number }
  | { kind: "deal"; deal: Deal }
  | { kind: "cancel" }
  | { kind: "close" };

export type TranscriptEntry = { who: "npc" | "note"; text: string };

/**
 * `transcript` holds the current stage only: what was said since the player's
 * last press. `exited` is set when the script ran an `exit`; the transcript is
 * then the NPC's parting lines, and the conversation is over.
 */
export type Conversation = {
  npcId: string;
  tileId: string;
  pc: number[];
  transcript: TranscriptEntry[];
  exited?: true;
  /** The NPC's cash and stock, set while the script waits on an `open_trade`. */
  merchant?: MerchantState;
};

export type DialogEffectDef =
  | ({ effect: "trade" } & TradeTerms)
  | { effect: "add_status"; statusId: string }
  | { effect: "remove_status"; statusId: string }
  | { effect: "tag"; tag: string }
  | { effect: "switch"; channel: string; to: SwitchTo }
  | { effect: "teleport"; to: Coord };

export type PartnerView = {
  name(): string | null;
  hasTag(tag: string): boolean;
  channelOn(channel: string): boolean;
  rating(): number;
  carrying(tileId: string): number;
  attempt(effects: readonly DialogEffectDef[]): boolean;
  /** Runs a deal with the NPC's merchant, or says why it did not go through. */
  deal(deal: Deal): DealRefusal | null;
};

export const MAX_STEPS_PER_PRESS = 200;

export const TRADE_REFUSED = "That trade did not go through.";

export function tradedNote(amount: number): string {
  return `Traded x${amount}.`;
}

export const DEALT = "Traded.";

export const REFUSAL_NOTES: Record<DealRefusal, string> = {
  empty: "Put something on either side first.",
  "not-carried": "You no longer have that.",
  "not-bought": "They don't buy that.",
  "not-empty": "Empty it before you sell it.",
  soulbound: "That is bound to you. It cannot be sold.",
  "out-of-stock": "They have no more of that.",
  "merchant-cash": "They don't have that much cash.",
  "your-cash": "You don't have that much cash.",
  "nothing-back": "Ask for something in return.",
  "not-worth-it": "They want more for that.",
  "no-room": "You have no room for that.",
};

export function openConversation(
  dialog: DialogDef,
  npc: { id: string; tileId: string },
  view: PartnerView,
): Conversation {
  return run(dialog, { npcId: npc.id, tileId: npc.tileId, pc: [0], transcript: [] }, view);
}

export function waitingOn(
  dialog: DialogDef,
  conversation: Conversation,
): Extract<DialogCommand, { kind: "choices" }> | DialogTrade | DialogOpenTrade | null {
  const command = commandAt(dialog, conversation.pc);
  if (command && isWait(command)) return command;
  return null;
}

function isWait(
  command: DialogCommand,
): command is Extract<DialogCommand, { kind: "choices" }> | DialogTrade | DialogOpenTrade {
  return (
    command.kind === "choices" || command.kind === "request_trade" || command.kind === "open_trade"
  );
}

export function chooseOption(
  dialog: DialogDef,
  conversation: Conversation,
  index: number,
  view: PartnerView,
): Conversation | null {
  const waiting = waitingOn(dialog, conversation);
  if (waiting?.kind !== "choices") return null;
  const option = waiting.options[index];
  if (!option) return null;
  return run(dialog, { ...conversation, pc: [...conversation.pc, index, 0], transcript: [] }, view);
}

export function acceptTrade(
  dialog: DialogDef,
  conversation: Conversation,
  requestedAmount: number,
  view: PartnerView,
): Conversation | null {
  const waiting = waitingOn(dialog, conversation);
  if (waiting?.kind !== "request_trade") return null;
  const amount = clampAmount(waiting, requestedAmount);
  const done = view.attempt([scaledTrade(waiting, amount)]);
  if (!done) {
    const kept = conversation.transcript.filter((entry) => entry.who === "npc");
    const note = { who: "note" as const, text: TRADE_REFUSED };
    return { ...conversation, transcript: [...kept, note] };
  }
  const note = { who: "note" as const, text: tradedNote(amount) };
  return run(dialog, { ...conversation, pc: [...conversation.pc, 0, 0], transcript: [note] }, view);
}

export function acceptDeal(
  dialog: DialogDef,
  conversation: Conversation,
  deal: Deal,
  view: PartnerView,
): Conversation | null {
  const waiting = waitingOn(dialog, conversation);
  if (waiting?.kind !== "open_trade") return null;
  const refusal = view.deal(deal);
  if (refusal) {
    const kept = conversation.transcript.filter((entry) => entry.who === "npc");
    const note = { who: "note" as const, text: REFUSAL_NOTES[refusal] };
    return { ...conversation, transcript: [...kept, note] };
  }
  const note = { who: "note" as const, text: DEALT };
  return run(dialog, { ...conversation, pc: [...conversation.pc, 0, 0], transcript: [note] }, view);
}

/** Answers every press but open and close, which need the NPC rather than the script. */
export function respond(
  dialog: DialogDef,
  conversation: Conversation,
  action: Exclude<TalkAction, { kind: "open" | "close" }>,
  view: PartnerView,
): Conversation | null {
  if (action.kind === "cancel") return cancelTrade(dialog, conversation, view);
  if (action.kind === "trade") return acceptTrade(dialog, conversation, action.amount, view);
  if (action.kind === "deal") return acceptDeal(dialog, conversation, action.deal, view);
  return chooseOption(dialog, conversation, action.index, view);
}

export function scaledTrade(trade: DialogTrade, amount: number): DialogEffectDef {
  return { effect: "trade", ...scaleTerms(trade, amount) };
}

export function cancelTrade(
  dialog: DialogDef,
  conversation: Conversation,
  view: PartnerView,
): Conversation | null {
  const waiting = waitingOn(dialog, conversation);
  if (waiting?.kind !== "request_trade" && waiting?.kind !== "open_trade") return null;
  return run(dialog, { ...conversation, pc: [...conversation.pc, 1, 0], transcript: [] }, view);
}

function run(dialog: DialogDef, at: Conversation, view: PartnerView): Conversation {
  let pc = at.pc;
  const transcript = [...at.transcript];
  for (let steps = 0; steps < MAX_STEPS_PER_PRESS; steps++) {
    const command = commandAt(dialog, pc);
    if (!command) {
      const parent = afterBlock(dialog, pc);
      if (!parent) return { ...at, pc, transcript };
      pc = parent;
      continue;
    }
    if (isWait(command)) return { ...at, pc, transcript };
    if (command.kind === "exit") {
      const parting = transcript.filter((entry) => entry.who === "npc");
      return { ...at, pc, transcript: parting, exited: true };
    }
    if (command.kind === "if") {
      pc = [...pc, holds(command.when, view) ? 0 : 1, 0];
      continue;
    }
    if (command.kind === "goto") {
      const target = anchorPath(dialog, command.name);
      pc = advance(target ?? pc);
      continue;
    }
    if (command.kind === "say") {
      transcript.push({ who: "npc", text: fillPartner(command.text, view) });
    } else if (command.kind !== "anchor") {
      view.attempt([effectOf(command)]);
    }
    pc = advance(pc);
  }
  return { ...at, pc, transcript };
}

function afterBlock(dialog: DialogDef, pc: CommandPath): number[] | null {
  if (pc.length < 3) return null;
  const holder = pc.slice(0, -2);
  return listAt(dialog, holder.slice(0, -1)) ? advance(holder) : null;
}

function advance(pc: CommandPath): number[] {
  const next = [...pc];
  next[next.length - 1]! += 1;
  return next;
}

function holds(when: ConditionNode<DialogCondition>, view: PartnerView): boolean {
  return evaluateCondition(when, (leaf) => {
    if (leaf.cond === "tagged") return view.hasTag(leaf.tag);
    if (leaf.cond === "rated_below") return view.rating() < leaf.rating;
    if (leaf.cond === "carrying") return view.carrying(leaf.tileId) >= leaf.count;
    return view.channelOn(leaf.channel);
  });
}

function effectOf(
  command: Extract<
    DialogCommand,
    { kind: "add_status" | "remove_status" | "tag" | "switch" | "teleport" }
  >,
): DialogEffectDef {
  if (command.kind === "teleport") return { effect: "teleport", to: command.to };
  if (command.kind === "tag") return { effect: "tag", tag: command.tag };
  if (command.kind === "switch") {
    return { effect: "switch", channel: command.channel, to: command.to };
  }
  if (command.kind === "add_status") return { effect: "add_status", statusId: command.statusId };
  return { effect: "remove_status", statusId: command.statusId };
}

const PARTNER_PLACEHOLDER = /\{partner\}/g;

export function fillPartner(line: string, view: PartnerView): string {
  if (!line.includes("{")) return line;
  return line.replace(PARTNER_PLACEHOLDER, view.name() ?? NOBODY);
}
