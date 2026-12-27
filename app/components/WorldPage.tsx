import { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { AppShell, type Destination, MenuRow } from "./AppShell";
import { ChangelogButton } from "./ChangelogButton";
import { hasUnseenRelease, loadSeenVersion, saveSeenVersion } from "./changelogSeen";
import { InvisibleToggle } from "./InvisibleToggle";
import { DeathScreen } from "./DeathScreen";
import { FeedbackButton } from "./FeedbackButton";
import { FrameStatsReadout } from "./FrameStatsReadout";
import { GameViewport } from "./GameViewport";
import type { PileActions } from "./ContainerPanel";
import { InkDocument } from "./InkDocument";
import { LightingToggle } from "./LightingToggle";
import { LoadingScreen } from "./LoadingScreen";
import { LeaveWorldButton } from "./LeaveWorldButton";
import { MaintenanceScreen } from "./MaintenanceScreen";
import { OutdatedScreen } from "./OutdatedScreen";
import { loadPadSide, type PadSide, savePadSide } from "./padSide";
import { PadSideToggle } from "./PadSideToggle";
import { ReplacedScreen } from "./ReplacedScreen";
import { RestartNotice } from "./RestartNotice";
import { WorldFullScreen } from "./WorldFullScreen";
import { type Equipment, emptyEquipment } from "../game/equipment";
import type { DeathCost } from "../game/deathCost";
import type { Conversation, TalkAction } from "../game/dialogRuntime";
import type { MasteryXp } from "../lib/mastery";
import { bindCastKeys, bindKeyboard, HeldDirections } from "../game/heldDirections";
import { applyInteraction, type InteractionOption } from "../game/interactionOptions";
import { activeStatuses, COMBAT_STATUS_ID, statusesById } from "../lib/status";
import { useGameAssets } from "../lib/gameAssets";
import { LATEST_VERSION } from "./releaseNotes";
import { cameraTurn } from "../game/steering";
import { storedProjection } from "./worldProjection";
import { useCoarsePointer } from "../lib/useMediaQuery";
import type { ObjectRef } from "../game/affordances";
import type { OpenedContainer, SlotRef } from "../game/itemMoves";
import type { CraftingWindow } from "../game/craft";
import { beltSpell, type CastSlot, type SpellButton, spellPress } from "../game/casting";
import type { Octant, TileDef, TilesetDef } from "../lib/types";
import {
  CLOSE_MAINTENANCE,
  CLOSE_OUTDATED_CLIENT,
  CLOSE_REPLACED,
  CLOSE_SIGNED_OUT,
  CLOSE_WORLD_FULL,
  PROTOCOL_VERSION,
} from "../net/protocol";
import type { WorldLink } from "../net/link";
import type { ClientSocket } from "../net/socket";
import { NO_VITALS, type Vitals } from "../game/GameSession";
import { RemoteSession } from "../net/RemoteSession";
import type { FrameStats } from "../render/frameProfile";
import { GameRenderer } from "../render/GameRenderer";
import { TalkAnchorChannel } from "../render/talkBubble";
import { debugViewRequested } from "../render/debugView";
import { installStapes, StapesEventLog } from "./stapes";

const PIXEL_UI_CLASS = "pixel-ui";

const RECONNECT_BASE_MS = 500;
const RECONNECT_MAX_MS = 10_000;

const RESTART_RECONNECT_MS = 250;
const RESTART_RECONNECT_JITTER_MS = 750;

const WORLD_FULL_RETRY_MS = 20_000;
const WORLD_FULL_RETRY_JITTER_MS = 10_000;

const RELOADED_FOR_VERSION = "stapes:reloaded-for-version";

type Status =
  | "connecting"
  | "live"
  | "reconnecting"
  | "restarting"
  | "outdated"
  | "replaced"
  | "maintenance"
  | "full";

const RESTART_NOTICE_STATUSES: ReadonlySet<Status> = new Set(["live", "restarting"]);

export function WorldPage({
  link,
  tiles,
  tilesets,
  statuses,
  destinations,
  menuExtras,
  menuAttention = false,
  admin = false,
  lightingToggle = false,
  onLeave,
  onRefused,
}: {
  link: WorldLink;
  tiles: TileDef[];
  tilesets: TilesetDef[];
  statuses: unknown[];
  destinations?: Destination[];
  menuExtras?: React.ReactNode;
  menuAttention?: boolean;
  admin?: boolean;
  lightingToggle?: boolean;
  onLeave?: () => void;
  onRefused?: () => void;
}) {
  const statusDefs = useMemo(() => statusesById(statuses), [statuses]);
  const [seenVersion, setSeenVersion] = useState(loadSeenVersion);
  const changelogUnseen = hasUnseenRelease(seenVersion);
  const viewChangelog = () => {
    if (LATEST_VERSION === null) return;
    saveSeenVersion(LATEST_VERSION);
    setSeenVersion(LATEST_VERSION);
  };
  const assetsReady = useGameAssets(tilesets);
  const [painted, setPainted] = useState(false);
  const reloadedKey = `${RELOADED_FOR_VERSION}:${link.id}`;
  const [serverVersion, setServerVersion] = useState<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<GameRenderer | null>(null);
  const inputRef = useRef<HeldDirections | null>(null);
  const sessionRef = useRef<RemoteSession | null>(null);
  const pressDirection = useCallback((d: Octant) => inputRef.current?.press(d), []);
  const releaseDirection = useCallback((d: Octant) => inputRef.current?.release(d), []);
  const say = useCallback((text: string) => sessionRef.current?.say(text), []);
  const setPvp = useCallback((on: boolean) => {
    sessionRef.current?.setPvp(on);
  }, []);
  const act = useCallback((option: InteractionOption) => {
    const renderer = rendererRef.current;
    if (renderer) {
      renderer.pressListed(option.id);
      return;
    }
    applyInteraction(sessionRef.current, option, renderer);
  }, []);
  const talk = useCallback((action: TalkAction) => sessionRef.current?.talk(action), []);
  const craft = useCallback(
    (ref: ObjectRef, recipeIndex: number) => sessionRef.current?.craft(ref, recipeIndex),
    [],
  );
  const closeCrafting = useCallback(() => rendererRef.current?.setCrafting(null), []);
  const hoverInteraction = useCallback(
    (optionId: string | null) => rendererRef.current?.setListHover(optionId),
    [],
  );
  const noteTyping = useCallback((typing: boolean) => {
    if (typing) inputRef.current?.clear();
  }, []);
  const [status, setStatus] = useState<Status>("connecting");
  const [restartAtMs, setRestartAtMs] = useState<number | null>(null);
  const [dead, setDead] = useState(false);
  const [death, setDeath] = useState<DeathCost | null>(null);
  const [diedAway, setDiedAway] = useState(false);
  const [rebirthing, setRebirthing] = useState(false);
  const rebirth = useCallback(() => {
    if (sessionRef.current?.rebirth()) setRebirthing(true);
  }, []);
  const [stats, setStats] = useState<FrameStats | null>(null);
  const statsRef = useRef(stats);
  statsRef.current = stats;
  const paintedRef = useRef(painted);
  paintedRef.current = painted;
  const stapesLog = useMemo(() => new StapesEventLog(), []);
  const [players, setPlayers] = useState<number | null>(null);
  const [hidden, setHidden] = useState(false);
  const [interactions, setInteractions] = useState<InteractionOption[]>([]);
  const [equipment, setEquipment] = useState<Equipment>(emptyEquipment);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const talkAnchor = useMemo(() => new TalkAnchorChannel(), []);
  const [masteryXp, setMasteryXp] = useState<MasteryXp>({});
  const [vitals, setVitals] = useState<Vitals>(NO_VITALS);
  const [openedContainer, setOpenedContainer] = useState<OpenedContainer | null>(null);
  const [crafting, setCrafting] = useState<CraftingWindow | null>(null);
  const [spells, setSpells] = useState<SpellButton[]>([]);
  const [beltOpen, setBeltOpen] = useState(false);
  const openContainer = useCallback(
    (ref: ObjectRef | null) => rendererRef.current?.setOpenedContainer(ref),
    [],
  );
  const canMoveItem = useCallback(
    (from: SlotRef, to: SlotRef, count?: number) =>
      sessionRef.current?.canMoveItem(from, to, count) ?? false,
    [],
  );
  const moveItem = useCallback((from: SlotRef, to: SlotRef, count?: number) => {
    sessionRef.current?.moveItem(from, to, count);
  }, []);
  const piles = useMemo<PileActions>(
    () => ({
      canSplit: (slot, count) => sessionRef.current?.canSplitPile(slot, count) ?? false,
      split: (slot, count) => sessionRef.current?.splitPile(slot, count),
    }),
    [],
  );
  const consumeItem = useCallback((slot: SlotRef) => {
    sessionRef.current?.consume({ kind: "slot", slot });
  }, []);
  const cast = useCallback((slot: CastSlot) => {
    rendererRef.current?.cast(slot);
  }, []);
  const stopCast = useCallback(() => {
    sessionRef.current?.cancelCast();
  }, []);
  const dragOverWorld = useCallback(
    (drag: { from: SlotRef; tileId: string; x: number; y: number } | null) => {
      rendererRef.current?.setDropGhost(
        drag
          ? {
              from: drag.from,
              tileId: drag.tileId,
              clientX: drag.x,
              clientY: drag.y,
            }
          : null,
      );
    },
    [],
  );
  const dropOnWorld = useCallback(
    (from: SlotRef, point: { x: number; y: number }, count?: number) => {
      const cell = rendererRef.current?.dropCellAt(point.x, point.y);
      if (cell) sessionRef.current?.drop(from, cell, count);
      rendererRef.current?.setDropGhost(null);
    },
    [],
  );

  const [lightingEnabled, setLightingEnabled] = useState(true);
  const coarse = useCoarsePointer();
  const [padSide, setPadSide] = useState(loadPadSide);
  const choosePadSide = useCallback((side: PadSide) => {
    setPadSide(side);
    savePadSide(side);
  }, []);
  const spellsRef = useRef(spells);
  spellsRef.current = spells;
  const statusDefsRef = useRef(statusDefs);
  statusDefsRef.current = statusDefs;
  const lightingRef = useRef(lightingEnabled);
  lightingRef.current = lightingEnabled;
  const handlersRef = useRef({ onLeave, onRefused });
  handlersRef.current = { onLeave, onRefused };
  const stopRef = useRef<(() => void) | null>(null);
  const leave = useCallback(() => {
    stopRef.current?.();
    handlersRef.current.onLeave?.();
  }, []);

  useEffect(
    () =>
      installStapes({
        session: () => sessionRef.current,
        renderer: () => rendererRef.current,
        painted: () => paintedRef.current,
        frameStats: () => statsRef.current,
        log: stapesLog,
      }),
    [stapesLog],
  );

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add(PIXEL_UI_CLASS);
    return () => root.classList.remove(PIXEL_UI_CLASS);
  }, []);

  useEffect(() => {
    rendererRef.current?.setLightingEnabled(lightingEnabled);
  }, [lightingEnabled]);

  useEffect(() => {
    rendererRef.current?.setStatuses(statusDefs);
  }, [statusDefs]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let socket: ClientSocket | null = null;
    let session: RemoteSession | null = null;
    let renderer: GameRenderer | null = null;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let restarting = false;
    let refusedVersion: number | null = null;

    const projection = storedProjection();
    const input = new HeldDirections((i) => session?.setInput(i), cameraTurn(projection));
    inputRef.current = input;
    const unbindKeyboard = bindKeyboard(input);
    const unbindCast = bindCastKeys((index) => {
      const spell = beltSpell(spellsRef.current, index);
      if (!spell) return;
      if (spellPress(spell) === "stop") sessionRef.current?.cancelCast();
      else rendererRef.current?.cast(spell.slot);
    });

    const teardownRenderer = () => {
      rendererRef.current = null;
      renderer?.dispose();
      renderer = null;
      session?.dispose();
      session = null;
      sessionRef.current = null;
      setInteractions([]);
      setEquipment(emptyEquipment());
      setConversation(null);
      setSpells([]);
      setBeltOpen(false);
      setMasteryXp({});
      setVitals(NO_VITALS);
      setOpenedContainer(null);
      setCrafting(null);
      setPainted(false);
      setDead(false);
      setDeath(null);
      setDiedAway(false);
      setRebirthing(false);
    };

    const connect = () => {
      if (disposed) return;
      socket = link.open();

      const remote = new RemoteSession(socket, tiles, statusDefsRef.current);
      remote.setDropsGroundOutOfReach(true);
      restarting = false;
      refusedVersion = null;
      remote.setOnRestarting((inMs) => {
        restarting = true;
        if (inMs !== null) setRestartAtMs(Date.now() + inMs);
      });
      remote.setOnOutdated((version) => {
        refusedVersion = version;
        setServerVersion(version);
      });
      session = remote;
      sessionRef.current = remote;
      remote.setOnServerMessage(stapesLog.record);
      remote.setOnPlayers(setPlayers);
      remote.setOnHidden(setHidden);
      remote.setOnDead((isDead) => {
        setDead(isDead);
        setDeath(remote.deathCost());
        setDiedAway(remote.wasAwayForDeath());
        if (isDead) return;
        if (!rendererRef.current) {
          setRebirthing(false);
          return;
        }
        rendererRef.current.setOnNextFrame(() => {
          setRebirthing(false);
          setPainted(true);
        });
      });
      remote.setOnClockSet((minutes) => rendererRef.current?.setMinutesOfDay(minutes));
      remote.setOnWeatherSet((weather) => rendererRef.current?.setWeather(weather));
      remote.setOnWeatherAreasSet((areas) => rendererRef.current?.setWeatherAreas(areas));

      remote.setOnReady(() => {
        if (disposed || renderer) return;
        attempt = 0;
        setStatus("live");
        setRestartAtMs(null);
        renderer = new GameRenderer(canvas, remote, tilesets, tiles, labelRef.current);
        renderer.setStatuses(statusDefsRef.current);
        renderer.setLightingEnabled(lightingRef.current);
        renderer.setProjection(projection);
        renderer.setDebugView(debugViewRequested(window.location.search));
        renderer.setMinutesOfDay(remote.minutesOfDay());
        renderer.setWeather(remote.weather());
        renderer.setWeatherAreas(remote.weatherAreas());
        renderer.setOnStats(setStats);
        renderer.setOnInteractions(setInteractions);
        renderer.setOnEquipment(setEquipment);
        renderer.setOnConversation(setConversation);
        renderer.setOnTalkAnchor(talkAnchor.publish);
        renderer.setOnSpells(setSpells);
        renderer.setOnBeltOpen(setBeltOpen);
        renderer.setOnMasteries(setMasteryXp);
        renderer.setOnVitals(setVitals);
        renderer.setOnOpenedContainer(setOpenedContainer);
        renderer.setOnCrafting(setCrafting);
        renderer.setOnNextFrame(() => setPainted(true));
        renderer.setDirections(input);
        rendererRef.current = renderer;
        renderer.start();
        input.resend();
      });

      socket.addEventListener("close", (event) => {
        if (disposed) return;

        if (event.code === CLOSE_OUTDATED_CLIENT) {
          const serverBehind = refusedVersion !== null && refusedVersion < PROTOCOL_VERSION;
          if (serverBehind || sessionStorage.getItem(reloadedKey) === "1") {
            setStatus("outdated");
            return;
          }
          sessionStorage.setItem(reloadedKey, "1");
          window.location.reload();
          return;
        }
        sessionStorage.removeItem(reloadedKey);

        if (event.code === CLOSE_SIGNED_OUT) {
          teardownRenderer();
          setStats(null);
          setPlayers(null);
          handlersRef.current.onRefused?.();
          return;
        }

        if (event.code === CLOSE_REPLACED) {
          teardownRenderer();
          setStatus("replaced");
          setStats(null);
          setPlayers(null);
          return;
        }

        if (event.code === CLOSE_MAINTENANCE) {
          teardownRenderer();
          setStatus("maintenance");
          setStats(null);
          setPlayers(null);
          return;
        }

        if (event.code === CLOSE_WORLD_FULL) {
          teardownRenderer();
          setStatus("full");
          setStats(null);
          setPlayers(null);
          retryTimer = setTimeout(
            connect,
            WORLD_FULL_RETRY_MS + Math.random() * WORLD_FULL_RETRY_JITTER_MS,
          );
          return;
        }

        teardownRenderer();
        setStatus(restarting ? "restarting" : "reconnecting");
        setStats(null);
        setPlayers(null);

        const delay = restarting
          ? RESTART_RECONNECT_MS + Math.random() * RESTART_RECONNECT_JITTER_MS
          : Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** attempt);
        attempt += 1;
        retryTimer = setTimeout(connect, delay);
      });
    };

    const stop = () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      unbindCast();
      unbindKeyboard();
      inputRef.current = null;
      teardownRenderer();
      socket?.close();
      setStats(null);
      setPlayers(null);
    };
    stopRef.current = stop;

    connect();

    return () => {
      if (stopRef.current === stop) stopRef.current = null;
      stop();
    };
  }, [tiles, tilesets, link, assetsReady, stapesLog]);

  const statusChip = (
    <span
      className="border-2 border-paper/40 px-1.5 py-0.5 text-xs uppercase text-paper"
      role="status"
    >
      {status}
    </span>
  );

  const gameContext = () => {
    const self = sessionRef.current?.getSnapshot().self;
    return {
      protocolVersion: PROTOCOL_VERSION,
      status,
      position: self ? { x: self.x, y: self.y, z: self.z } : null,
      hp: vitals.hp,
      maxHp: vitals.maxHp,
      dead,
      players,
      fps: statsRef.current?.fps ?? null,
      lighting: lightingEnabled,
      padSide: coarse ? padSide : null,
    };
  };

  return (
    <>
      <div className="h-full" inert={dead || rebirthing} data-world-status={status}>
        <AppShell
          destinations={destinations}
          menuExtras={
            <>
              {players === null ? null : (
                <div role="status">
                  <MenuRow label="Players">
                    <span className="border-2 border-paper/40 px-1.5 py-0.5 text-xs tabular-nums text-paper">
                      {players}
                    </span>
                  </MenuRow>
                </div>
              )}
              {status === "live" ? <MenuRow label="Connection">{statusChip}</MenuRow> : null}
              <MenuRow label="Frame rate">
                <FrameStatsReadout stats={stats} />
              </MenuRow>
              {lightingToggle ? (
                <MenuRow label="Lighting">
                  <LightingToggle enabled={lightingEnabled} onChange={setLightingEnabled} />
                </MenuRow>
              ) : null}
              {coarse ? (
                <MenuRow label="Joystick">
                  <PadSideToggle side={padSide} onChange={choosePadSide} />
                </MenuRow>
              ) : null}
              {admin ? (
                <MenuRow label="Invisible">
                  <InvisibleToggle
                    hidden={hidden}
                    onChange={(next) => sessionRef.current?.setHidden(next)}
                  />
                </MenuRow>
              ) : null}
              {menuExtras}
              <div className="py-2">
                <ChangelogButton unseen={changelogUnseen} onView={viewChangelog} />
              </div>
              <div className="py-2">
                <FeedbackButton gameContext={gameContext} />
              </div>
              {onLeave ? (
                <div className="py-2">
                  <LeaveWorldButton
                    inCombat={vitals.statuses.some((status) => status.defId === COMBAT_STATUS_ID)}
                    onLeave={leave}
                  />
                </div>
              ) : null}
            </>
          }
          menuInPage
          menuAttention={menuAttention || changelogUnseen}
        >
          <InkDocument />
          <div className="relative h-full w-full">
            {assetsReady ? (
              <GameViewport
                canvasRef={canvasRef}
                labelRef={labelRef}
                onDirectionPress={pressDirection}
                onDirectionRelease={releaseDirection}
                onSay={say}
                onPvp={setPvp}
                onTypingChange={noteTyping}
                readouts={status === "live" ? null : statusChip}
                interactions={interactions}
                onInteract={act}
                onHoverInteraction={hoverInteraction}
                conversation={conversation}
                talkAnchor={talkAnchor}
                onTalk={talk}
                crafting={crafting}
                onCraft={craft}
                onCloseCrafting={closeCrafting}
                equipment={equipment}
                masteryXp={masteryXp}
                vitals={vitals}
                statuses={activeStatuses(vitals.statuses, statusDefs)}
                statusDefs={statusDefs}
                openedContainer={openedContainer}
                onOpenContainer={openContainer}
                canMoveItem={canMoveItem}
                onMoveItem={moveItem}
                piles={piles}
                onConsumeItem={consumeItem}
                onDragOverWorld={dragOverWorld}
                onDropOnWorld={dropOnWorld}
                spells={spells}
                beltOpen={beltOpen}
                onCast={cast}
                onStopCast={stopCast}
                tiles={tiles}
                tilesets={tilesets}
                padSide={padSide}
              />
            ) : null}
            {status === "outdated" ? (
              <OutdatedScreen serverVersion={serverVersion} />
            ) : status === "replaced" ? (
              <ReplacedScreen />
            ) : status === "maintenance" ? (
              <MaintenanceScreen />
            ) : status === "full" ? (
              <WorldFullScreen />
            ) : painted ? null : (
              <LoadingScreen />
            )}
          </div>
        </AppShell>
      </div>

      {restartAtMs !== null && RESTART_NOTICE_STATUSES.has(status) ? (
        <RestartNotice atMs={restartAtMs} />
      ) : null}

      {dead || rebirthing ? (
        <DeathScreen onRebirth={rebirth} pending={rebirthing} cost={death} away={diedAway} />
      ) : null}
    </>
  );
}
