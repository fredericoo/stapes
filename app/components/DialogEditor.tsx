import type { MerchantDef } from "../lib/merchant";
import { DragDropProvider, useDroppable } from "@dnd-kit/react";
import { isSortable, useSortable } from "@dnd-kit/react/sortable";
import { useMemo, useState } from "react";
import {
  anchorNames,
  commandAt,
  DEFAULT_DIALOG,
  listAt,
  MAX_DIALOG_AMOUNT,
  MAX_DIALOG_CASH,
  validateDialog,
  withListAt,
  type CommandPath,
  type DialogChoice,
  type DialogCommand,
  type DialogCommandKind,
  type DialogCondition,
  type DialogDef,
  type DialogIf,
  type DialogTrade,
  SWITCH_TO,
  type SwitchTo,
  type TradeSide,
} from "../lib/dialog";
import { DEFAULT_RATED_BELOW } from "../lib/brainCatalog";
import { DIALOG_COMMAND_KINDS, DIALOG_COMMANDS, type CatalogDefaults } from "../lib/dialogCatalog";
import { resolveContainer, resolveItem } from "../lib/item";
import type { StatusDef } from "../lib/status";
import { MAX_LEVEL, MIN_LEVEL, type TileDef, type TilesetDef } from "../lib/types";
import { tilesByIdFromList } from "../lib/validation";
import { Button, Input, NumberInput, Segmented, Select, Textarea } from "../ui";
import { ConditionTreeEditor } from "./ConditionTreeEditor";
import { DialogTryOut } from "./DialogTryOut";
import { DragHandle } from "./DragHandle";
import { EditorIssues } from "./EditorIssues";

type Props = {
  dialog: DialogDef | undefined;
  merchant?: MerchantDef | null;
  tiles: TileDef[];
  tilesets: TilesetDef[];
  statusDefs: Record<string, StatusDef>;
  onChange: (next: DialogDef | undefined) => void;
};

const ROOT_ID = "root";

const INTO_PREFIX = "into:";

export function pathId(path: CommandPath): string {
  return path.length === 0 ? ROOT_ID : path.join(".");
}

export function parsePathId(id: string): number[] {
  if (id === ROOT_ID) return [];
  return id.split(".").map((part) => Number(part));
}

export function startsWith(path: CommandPath, prefix: CommandPath): boolean {
  if (prefix.length > path.length) return false;
  return prefix.every((index, i) => path[i] === index);
}

export function updateCommandAt(
  dialog: DialogDef,
  path: CommandPath,
  change: (command: DialogCommand) => DialogCommand,
): DialogDef {
  const listPath = path.slice(0, -1);
  const index = path[path.length - 1]!;
  const list = listAt(dialog, listPath);
  if (!list?.[index]) return dialog;
  return withListAt(
    dialog,
    listPath,
    list.map((c, i) => (i === index ? change(c) : c)),
  );
}

export function insertCommandAt(
  dialog: DialogDef,
  listPath: CommandPath,
  index: number,
  command: DialogCommand,
): DialogDef {
  const list = listAt(dialog, listPath);
  if (!list) return dialog;
  const at = Math.max(0, Math.min(list.length, index));
  return withListAt(dialog, listPath, [...list.slice(0, at), command, ...list.slice(at)]);
}

export function removeCommandAt(dialog: DialogDef, path: CommandPath): DialogDef {
  const listPath = path.slice(0, -1);
  const index = path[path.length - 1]!;
  const list = listAt(dialog, listPath);
  if (!list?.[index]) return dialog;
  return withListAt(
    dialog,
    listPath,
    list.filter((_, i) => i !== index),
  );
}

export function moveCommand(
  dialog: DialogDef,
  from: CommandPath,
  toList: CommandPath,
  index: number,
): DialogDef {
  const moving = commandAt(dialog, from);
  if (!moving || startsWith(toList, from)) return dialog;
  const without = removeCommandAt(dialog, from);
  return insertCommandAt(without, adjustedForRemoval(toList, from), index, moving);
}

function adjustedForRemoval(listPath: CommandPath, removed: CommandPath): number[] {
  const holder = removed.slice(0, -1);
  const removedIndex = removed[removed.length - 1]!;
  const out = [...listPath];
  const inSameList = holder.length < out.length && startsWith(out, holder);
  if (inSameList && out[holder.length]! > removedIndex) out[holder.length]! -= 1;
  return out;
}

type EditorContext = {
  dialog: DialogDef;
  itemOptions: Array<{ value: string; label: string }>;
  giveOptions: Array<{ value: string; label: string }>;
  statusOptions: Array<{ value: string; label: string }>;
  defaults: CatalogDefaults;
  update: (path: CommandPath, change: (command: DialogCommand) => DialogCommand) => void;
  remove: (path: CommandPath) => void;
  append: (listPath: CommandPath, kind: DialogCommandKind) => void;
};

export function DialogEditor({
  dialog,
  merchant = null,
  tiles,
  tilesets,
  statusDefs,
  onChange,
}: Props) {
  const tilesById = useMemo(() => tilesByIdFromList(tiles), [tiles]);
  const giveOptions = useMemo(
    () =>
      tiles
        .filter((tile) => resolveItem(tile) != null)
        .map((tile) => ({ value: tile.id, label: tile.name }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [tiles],
  );
  const itemOptions = useMemo(
    () =>
      giveOptions.filter((option) => {
        const def = tilesById[option.value];
        return def != null && resolveContainer(def) == null;
      }),
    [giveOptions, tilesById],
  );
  const statusOptions = useMemo(
    () => Object.values(statusDefs).map((def) => ({ value: def.id, label: def.name })),
    [statusDefs],
  );

  if (!dialog) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-[11px] leading-snug text-muted">
          None. A dialog gives the body a <strong>Talk</strong> row, and makes the tile an Actor.
        </p>
        <Button onClick={() => onChange({ ...DEFAULT_DIALOG })}>Add dialog</Button>
      </div>
    );
  }

  const issues = validateDialog(dialog, { tilesById, statusIds: new Set(Object.keys(statusDefs)) });
  const ctx: EditorContext = {
    dialog,
    itemOptions,
    giveOptions,
    statusOptions,
    defaults: { tileId: itemOptions[0]?.value ?? "", statusId: statusOptions[0]?.value ?? "" },
    update: (path, change) => onChange(updateCommandAt(dialog, path, change)),
    remove: (path) => onChange(removeCommandAt(dialog, path)),
    append: (listPath, kind) =>
      onChange(
        insertCommandAt(
          dialog,
          listPath,
          Number.MAX_SAFE_INTEGER,
          DIALOG_COMMANDS[kind].make(ctx.defaults),
        ),
      ),
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(16rem,2fr)]">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase text-muted">Script</h3>
          <Button size="sm" variant="danger" onClick={() => onChange(undefined)}>
            Remove dialog
          </Button>
        </div>
        <EditorIssues issues={issues} />
        <DragDropProvider
          onDragEnd={(event) => {
            const next = dropped(dialog, event);
            if (next !== dialog) onChange(next);
          }}
        >
          <CommandList listPath={[]} commands={dialog.script} ctx={ctx} />
        </DragDropProvider>
      </div>

      <DialogTryOut
        dialog={dialog}
        merchant={merchant}
        tiles={tiles}
        tilesets={tilesets}
        statusDefs={statusDefs}
        className="lg:sticky lg:top-0 lg:self-start"
      />
    </div>
  );
}

type DragEndEvent = Parameters<
  NonNullable<React.ComponentProps<typeof DragDropProvider>["onDragEnd"]>
>[0];

function dropped(dialog: DialogDef, event: DragEndEvent): DialogDef {
  if (event.canceled) return dialog;
  const { source, target } = event.operation;
  if (!isSortable(source)) return dialog;
  const from = [...parsePathId(String(source.initialGroup ?? ROOT_ID)), source.initialIndex];

  const targetId = target && !isSortable(target) ? String(target.id) : null;
  if (targetId?.startsWith(INTO_PREFIX)) {
    const into = parsePathId(targetId.slice(INTO_PREFIX.length));
    return moveCommand(dialog, from, into, Number.MAX_SAFE_INTEGER);
  }

  const toList = parsePathId(String(source.group ?? ROOT_ID));
  if (pathId(toList) === pathId(from.slice(0, -1)) && source.index === source.initialIndex) {
    return dialog;
  }
  return moveCommand(dialog, from, toList, source.index);
}

function CommandList({
  listPath,
  commands,
  ctx,
}: {
  listPath: CommandPath;
  commands: readonly DialogCommand[];
  ctx: EditorContext;
}) {
  return (
    <div className="flex flex-col gap-1">
      {commands.map((command, index) => (
        <CommandRow
          key={pathId([...listPath, index])}
          path={[...listPath, index]}
          command={command}
          ctx={ctx}
        />
      ))}
      <ListEnd listPath={listPath} ctx={ctx} />
    </div>
  );
}

function ListEnd({ listPath, ctx }: { listPath: CommandPath; ctx: EditorContext }) {
  const { ref, isDropTarget } = useDroppable({ id: `${INTO_PREFIX}${pathId(listPath)}` });
  const [kind, setKind] = useState<DialogCommandKind>("say");
  return (
    <div
      ref={ref}
      className={[
        "flex flex-wrap items-center gap-2 border-2 border-dashed px-2 py-1",
        isDropTarget ? "border-accent bg-accent/10" : "border-border/40",
      ].join(" ")}
    >
      <Select
        value={kind}
        onValueChange={(v) => v && setKind(v as DialogCommandKind)}
        options={DIALOG_COMMAND_KINDS.map((k) => ({ value: k, label: DIALOG_COMMANDS[k].label }))}
        className="min-w-[8rem]"
        ariaLabel="Command to add"
      />
      <Button
        size="sm"
        variant="secondary"
        className="shrink-0 whitespace-nowrap"
        onClick={() => ctx.append(listPath, kind)}
      >
        + add
      </Button>
      <span className="text-[11px] leading-snug text-muted">{DIALOG_COMMANDS[kind].hint}</span>
    </div>
  );
}

function CommandRow({
  path,
  command,
  ctx,
}: {
  path: CommandPath;
  command: DialogCommand;
  ctx: EditorContext;
}) {
  const index = path[path.length - 1]!;
  const { ref, handleRef, isDragging } = useSortable({
    id: pathId(path),
    index,
    group: pathId(path.slice(0, -1)),
  });
  const set = (next: DialogCommand) => ctx.update(path, () => next);

  return (
    <div
      ref={ref}
      className={[
        "flex flex-col gap-1 border-2 border-border bg-panel p-1.5",
        isDragging ? "opacity-60" : "",
      ].join(" ")}
    >
      <div className="flex items-center gap-1">
        <DragHandle handleRef={handleRef} label={`Move ${DIALOG_COMMANDS[command.kind].label}`} />
        <span className="border border-border bg-paper px-1 font-mono text-[11px] uppercase">
          {DIALOG_COMMANDS[command.kind].label}
        </span>
        <CommandFields command={command} ctx={ctx} onChange={set} />
        <Button
          size="sm"
          variant="danger"
          className="ml-auto"
          onClick={() => ctx.remove(path)}
          aria-label={`Remove ${DIALOG_COMMANDS[command.kind].label}`}
        >
          ✕
        </Button>
      </div>
      <CommandBlocks path={path} command={command} ctx={ctx} onChange={set} />
    </div>
  );
}

function CommandFields({
  command,
  ctx,
  onChange,
}: {
  command: DialogCommand;
  ctx: EditorContext;
  onChange: (next: DialogCommand) => void;
}) {
  if (command.kind === "say") {
    return (
      <Textarea
        rows={1}
        value={command.text}
        onChange={(e) => onChange({ ...command, text: e.target.value })}
        className="min-w-0 flex-1"
        aria-label="Line"
      />
    );
  }
  if (command.kind === "anchor") {
    return (
      <Input
        value={command.name}
        onChange={(e) => onChange({ ...command, name: e.target.value })}
        className="w-32 font-mono"
        placeholder="name"
        aria-label="Anchor name"
      />
    );
  }
  if (command.kind === "goto") return <GotoField command={command} ctx={ctx} onChange={onChange} />;
  if (command.kind === "tag") {
    return (
      <Input
        value={command.tag}
        onChange={(e) => onChange({ ...command, tag: e.target.value })}
        className="w-32 font-mono"
        placeholder="tag"
        aria-label="Tag"
      />
    );
  }
  if (command.kind === "switch") {
    return (
      <>
        <Input
          value={command.channel}
          onChange={(e) => onChange({ ...command, channel: e.target.value })}
          className="w-32 font-mono"
          placeholder="channel"
          aria-label="Channel"
        />
        <Segmented
          value={command.to}
          onChange={(to: SwitchTo) => onChange({ ...command, to })}
          options={SWITCH_TO.map((to) => ({ value: to, label: to }))}
          size="sm"
          ariaLabel="Switch to"
        />
      </>
    );
  }
  if (command.kind === "teleport") {
    const axis = (key: "x" | "y" | "z") => (value: number) =>
      onChange({ ...command, to: { ...command.to, [key]: value } });
    return (
      <span className="flex items-center gap-1 text-[10px] uppercase text-muted">
        {(["x", "y", "z"] as const).map((key) => (
          <label key={key} className="flex items-center gap-1">
            {key}
            <NumberInput
              step={1}
              {...(key === "z" ? { min: MIN_LEVEL, max: MAX_LEVEL } : {})}
              value={command.to[key]}
              onChange={axis(key)}
              className="w-16"
              aria-label={`Destination ${key}`}
            />
          </label>
        ))}
      </span>
    );
  }
  if (command.kind === "add_status" || command.kind === "remove_status") {
    return (
      <Select
        value={command.statusId || null}
        onValueChange={(v) => v && onChange({ ...command, statusId: v })}
        options={ctx.statusOptions}
        placeholder="Status…"
        className="min-w-[8rem]"
        ariaLabel="Status"
      />
    );
  }
  return null;
}

function GotoField({
  command,
  ctx,
  onChange,
}: {
  command: Extract<DialogCommand, { kind: "goto" }>;
  ctx: EditorContext;
  onChange: (next: DialogCommand) => void;
}) {
  const anchors = anchorNames(ctx.dialog);
  const options = anchors.includes(command.name) ? anchors : [command.name, ...anchors];
  return (
    <Select
      value={command.name}
      onValueChange={(v) => v && onChange({ ...command, name: v })}
      options={options.map((name) => ({ value: name, label: name }))}
      className="min-w-[8rem]"
      ariaLabel="Anchor to jump to"
    />
  );
}

function CommandBlocks({
  path,
  command,
  ctx,
  onChange,
}: {
  path: CommandPath;
  command: DialogCommand;
  ctx: EditorContext;
  onChange: (next: DialogCommand) => void;
}) {
  if (command.kind === "choices") {
    return <ChoicesBlocks path={path} command={command} ctx={ctx} onChange={onChange} />;
  }
  if (command.kind === "request_trade") {
    return <TradeBlocks path={path} trade={command} ctx={ctx} onChange={onChange} />;
  }
  if (command.kind === "open_trade") {
    return (
      <div className="flex flex-col gap-2 pl-6">
        <div className="flex flex-col gap-1 border-l-2 border-border/40 pl-2">
          <span className="text-[10px] font-bold uppercase text-muted">When traded</span>
          <CommandList listPath={[...path, 0]} commands={command.traded} ctx={ctx} />
        </div>
        <div className="flex flex-col gap-1 border-l-2 border-border/40 pl-2">
          <span className="text-[10px] font-bold uppercase text-muted">When closed</span>
          <CommandList listPath={[...path, 1]} commands={command.cancel} ctx={ctx} />
        </div>
      </div>
    );
  }
  if (command.kind === "if") {
    return <IfBlocks path={path} command={command} ctx={ctx} onChange={onChange} />;
  }
  return null;
}

const CONDITIONS: Record<DialogCondition["cond"], { label: string; make: () => DialogCondition }> =
  {
    tagged: { label: "the player has the tag", make: () => ({ cond: "tagged", tag: "" }) },
    switched: { label: "the channel is on", make: () => ({ cond: "switched", channel: "" }) },
    rated_below: {
      label: "the player is rated below",
      make: () => ({ cond: "rated_below", rating: DEFAULT_RATED_BELOW }),
    },
    carrying: {
      label: "the player carries",
      make: () => ({ cond: "carrying", tileId: "", count: 1 }),
    },
  };

function ConditionFields({
  leaf,
  items,
  onChange,
}: {
  leaf: DialogCondition;
  items: Array<{ value: string; label: string }>;
  onChange: (next: DialogCondition) => void;
}) {
  return (
    <>
      <Select
        value={leaf.cond}
        onValueChange={(cond) =>
          cond && cond !== leaf.cond && onChange(CONDITIONS[cond as DialogCondition["cond"]].make())
        }
        options={Object.entries(CONDITIONS).map(([value, { label }]) => ({ value, label }))}
        className="min-w-[8rem]"
        ariaLabel="Condition"
      />
      {leaf.cond === "tagged" ? (
        <Input
          value={leaf.tag}
          onChange={(e) => onChange({ ...leaf, tag: e.target.value })}
          className="w-32 font-mono"
          placeholder="tag"
          aria-label="Tag"
        />
      ) : null}
      {leaf.cond === "switched" ? (
        <Input
          value={leaf.channel}
          onChange={(e) => onChange({ ...leaf, channel: e.target.value })}
          className="w-32 font-mono"
          placeholder="channel"
          aria-label="Channel"
        />
      ) : null}
      {leaf.cond === "rated_below" ? (
        <NumberInput
          min={0}
          step={1}
          value={leaf.rating}
          onChange={(rating) => onChange({ ...leaf, rating })}
          className="w-16"
          aria-label="Rating"
        />
      ) : null}
      {leaf.cond === "carrying" ? (
        <>
          <NumberInput
            min={1}
            max={MAX_DIALOG_AMOUNT}
            step={1}
            value={leaf.count}
            onChange={(count) => onChange({ ...leaf, count })}
            className="w-16"
            aria-label="Count"
          />
          <Select
            value={leaf.tileId || null}
            onValueChange={(tileId) => tileId && onChange({ ...leaf, tileId })}
            options={items}
            placeholder="Tile…"
            className="min-w-[9rem]"
            ariaLabel="Tile"
          />
        </>
      ) : null}
    </>
  );
}

function IfBlocks({
  path,
  command,
  ctx,
  onChange,
}: {
  path: CommandPath;
  command: DialogIf;
  ctx: EditorContext;
  onChange: (next: DialogCommand) => void;
}) {
  return (
    <div className="flex flex-col gap-2 pl-6">
      <div className="flex flex-col gap-1">
        <span className="text-[10px] font-bold uppercase text-muted">When</span>
        <ConditionTreeEditor<DialogCondition>
          root={command.when}
          onChange={(when) => onChange({ ...command, when })}
          leaf={{
            render: (leaf, set) => (
              <ConditionFields leaf={leaf} items={ctx.itemOptions} onChange={set} />
            ),
            fresh: () => ({ cond: "tagged", tag: "" }),
          }}
        />
      </div>
      <div className="flex flex-col gap-1 border-l-2 border-border/40 pl-2">
        <span className="text-[10px] font-bold uppercase text-muted">Then</span>
        <CommandList listPath={[...path, 0]} commands={command.then} ctx={ctx} />
      </div>
      <div className="flex flex-col gap-1 border-l-2 border-border/40 pl-2">
        <span className="text-[10px] font-bold uppercase text-muted">Otherwise</span>
        <CommandList listPath={[...path, 1]} commands={command.else} ctx={ctx} />
      </div>
    </div>
  );
}

function ChoicesBlocks({
  path,
  command,
  ctx,
  onChange,
}: {
  path: CommandPath;
  command: Extract<DialogCommand, { kind: "choices" }>;
  ctx: EditorContext;
  onChange: (next: DialogCommand) => void;
}) {
  const setOptions = (options: DialogChoice[]) => onChange({ ...command, options });
  return (
    <div className="flex flex-col gap-2 pl-6">
      {command.options.map((option, i) => (
        <div key={i} className="flex flex-col gap-1 border-l-2 border-border/40 pl-2">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase text-muted">Button</span>
            <Input
              value={option.label}
              onChange={(e) =>
                setOptions(
                  command.options.map((o, j) => (j === i ? { ...o, label: e.target.value } : o)),
                )
              }
              className="w-40 font-bold"
              aria-label="Button label"
            />
            <Button
              size="sm"
              variant="danger"
              onClick={() => setOptions(command.options.filter((_, j) => j !== i))}
              aria-label={`Remove button "${option.label}"`}
            >
              ✕
            </Button>
          </div>
          <CommandList listPath={[...path, i]} commands={option.then} ctx={ctx} />
        </div>
      ))}
      <Button
        size="sm"
        variant="secondary"
        className="self-start whitespace-nowrap"
        onClick={() => setOptions([...command.options, { label: "New button", then: [] }])}
      >
        + button
      </Button>
    </div>
  );
}

function TradeBlocks({
  path,
  trade,
  ctx,
  onChange,
}: {
  path: CommandPath;
  trade: DialogTrade;
  ctx: EditorContext;
  onChange: (next: DialogCommand) => void;
}) {
  const number = (key: "min" | "max" | "default") => (value: number) => {
    onChange({ ...trade, [key]: value });
  };
  return (
    <div className="flex flex-col gap-2 pl-6">
      <TradeSides
        label="Takes"
        sides={trade.take}
        cash={trade.takeCash}
        options={ctx.itemOptions}
        ctx={ctx}
        onChange={(take) => onChange({ ...trade, take })}
        onCashChange={(takeCash) => onChange({ ...trade, takeCash })}
      />
      <TradeSides
        label="Gives"
        sides={trade.give}
        cash={trade.giveCash}
        options={ctx.giveOptions}
        ctx={ctx}
        onChange={(give) => onChange({ ...trade, give })}
        onCashChange={(giveCash) => onChange({ ...trade, giveCash })}
      />
      <div className="flex flex-wrap items-center gap-2 text-[10px] uppercase text-muted">
        <span>how many: from</span>
        <NumberInput
          min={1}
          max={MAX_DIALOG_AMOUNT}
          step={1}
          value={trade.min}
          onChange={number("min")}
          className="w-16"
          aria-label="Least"
        />
        <span>to</span>
        <NumberInput
          min={1}
          max={MAX_DIALOG_AMOUNT}
          step={1}
          value={trade.max}
          onChange={number("max")}
          className="w-16"
          aria-label="Most"
        />
        <span>starting at</span>
        <NumberInput
          min={1}
          max={MAX_DIALOG_AMOUNT}
          step={1}
          value={trade.default ?? trade.min}
          onChange={number("default")}
          className="w-16"
          aria-label="Starting quantity"
        />
      </div>
      <div className="flex flex-col gap-1 border-l-2 border-border/40 pl-2">
        <span className="text-[10px] font-bold uppercase text-muted">When traded</span>
        <CommandList listPath={[...path, 0]} commands={trade.traded} ctx={ctx} />
      </div>
      <div className="flex flex-col gap-1 border-l-2 border-border/40 pl-2">
        <span className="text-[10px] font-bold uppercase text-muted">When cancelled</span>
        <CommandList listPath={[...path, 1]} commands={trade.cancel} ctx={ctx} />
      </div>
    </div>
  );
}

function TradeSides({
  label,
  sides,
  cash,
  options,
  ctx,
  onChange,
  onCashChange,
}: {
  label: string;
  sides: readonly TradeSide[];
  cash: number | undefined;
  options: Array<{ value: string; label: string }>;
  ctx: EditorContext;
  onChange: (next: TradeSide[]) => void;
  onCashChange: (next: number | undefined) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-10 text-[10px] font-bold uppercase text-muted">{label}</span>
      <span className="flex items-center gap-1">
        <NumberInput
          min={0}
          max={MAX_DIALOG_CASH}
          step={1}
          value={cash ?? 0}
          onChange={(value) => onCashChange(value > 0 ? value : undefined)}
          className="w-20"
          aria-label={`Cash ${label.toLowerCase()}`}
        />
        <span className="text-[10px] uppercase text-muted">cash</span>
      </span>
      {sides.map((side, i) => (
        <span key={i} className="flex items-center gap-1">
          <NumberInput
            min={1}
            max={MAX_DIALOG_AMOUNT}
            step={1}
            value={side.count}
            onChange={(count) => onChange(sides.map((s, j) => (j === i ? { ...s, count } : s)))}
            className="w-16"
            aria-label="Count"
          />
          <Select
            value={side.tileId || null}
            onValueChange={(v) =>
              v && onChange(sides.map((s, j) => (j === i ? { ...s, tileId: v } : s)))
            }
            options={options}
            placeholder="Tile…"
            className="min-w-[9rem]"
            ariaLabel="Tile"
          />
          <Button
            size="sm"
            variant="danger"
            onClick={() => onChange(sides.filter((_, j) => j !== i))}
            aria-label={`Remove ${label.toLowerCase()} entry`}
          >
            ✕
          </Button>
        </span>
      ))}
      <Button
        size="sm"
        variant="secondary"
        onClick={() => onChange([...sides, { tileId: ctx.defaults.tileId, count: 1 }])}
      >
        +
      </Button>
    </div>
  );
}
