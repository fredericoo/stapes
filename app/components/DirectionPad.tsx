import { useCallback, useEffect, useRef, useState } from "react";
import { DIR_DELTA, sidesOf } from "../game/movement";
import { OCTANTS, type Direction, type Octant } from "../lib/types";

const MIN_TOUCH_TARGET_PX = 44;

export const PAD_SIZE_PX = MIN_TOUCH_TARGET_PX * 3;

const ARROW_RADIUS_RATIO = 0.72;

const KNOB_TRAVEL_RATIO = 0.22;

const KNOB_SIZE_RATIO = 0.34;

const DEAD_ZONE_PX = 8;

const OCTANT_RADIANS = (Math.PI * 2) / OCTANTS.length;

export function directionAt(
  dx: number,
  dy: number,
  deadZonePx: number = DEAD_ZONE_PX,
): Octant | null {
  if (Math.hypot(dx, dy) < deadZonePx) return null;
  const eighths = Math.round(Math.atan2(dx, -dy) / OCTANT_RADIANS);
  return OCTANTS[(eighths + OCTANTS.length) % OCTANTS.length]!;
}

const ARROWS: {
  direction: Direction;
  label: string;
  glyph: string;
  dx: number;
  dy: number;
}[] = [
  { direction: "n", label: "Walk north", glyph: "▲", dx: 0, dy: -1 },
  { direction: "e", label: "Walk east", glyph: "▶", dx: 1, dy: 0 },
  { direction: "s", label: "Walk south", glyph: "▼", dx: 0, dy: 1 },
  { direction: "w", label: "Walk west", glyph: "◀", dx: -1, dy: 0 },
];

function placeOnDisc(dx: number, dy: number, radiusRatio: number) {
  return {
    left: `${50 + dx * radiusRatio * 50}%`,
    top: `${50 + dy * radiusRatio * 50}%`,
  };
}

/** Where the knob sits: the same distance out whichever way it points. */
function knobAt(direction: Octant | null) {
  if (!direction) return { dx: 0, dy: 0 };
  const { dx, dy } = DIR_DELTA[direction];
  const length = Math.hypot(dx, dy);
  return { dx: dx / length, dy: dy / length };
}

/** A diagonal lights the two arrows it lies between. */
function lights(active: Octant | null, arrow: Direction): boolean {
  if (!active) return false;
  return active === arrow || (sidesOf(active)?.includes(arrow) ?? false);
}

export function DirectionPad({
  onPress,
  onRelease,
}: {
  onPress: (direction: Octant) => void;
  onRelease: (direction: Octant) => void;
}) {
  const padRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Octant | null>(null);
  const activeRef = useRef<Octant | null>(null);
  const pointerRef = useRef<number | null>(null);

  const steerTo = useCallback(
    (next: Octant | null) => {
      const previous = activeRef.current;
      if (previous === next) return;
      if (previous) onRelease(previous);
      if (next) onPress(next);
      activeRef.current = next;
      setActive(next);
    },
    [onPress, onRelease],
  );

  const knob = knobAt(active);

  const steerToPoint = (element: HTMLElement, clientX: number, clientY: number) => {
    const rect = element.getBoundingClientRect();
    steerTo(
      directionAt(
        clientX - (rect.left + rect.width / 2),
        clientY - (rect.top + rect.height / 2),
        DEAD_ZONE_PX,
      ),
    );
  };

  useEffect(() => {
    const pad = padRef.current;
    if (!pad) return;

    /**
     * iOS turns a double-tap-and-hold on a control into its own gesture that
     * magnifies the page, and `touch-action` does not stop it — only
     * cancelling the touch's default action does. This must be a native,
     * non-passive listener, since React registers touch listeners passively
     * and `preventDefault` would do nothing there.
     */
    const cancelNativeGesture = (event: TouchEvent) => event.preventDefault();
    pad.addEventListener("touchstart", cancelNativeGesture, { passive: false });
    pad.addEventListener("touchmove", cancelNativeGesture, { passive: false });
    return () => {
      pad.removeEventListener("touchstart", cancelNativeGesture);
      pad.removeEventListener("touchmove", cancelNativeGesture);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (activeRef.current) onRelease(activeRef.current);
    };
  }, [onRelease]);

  return (
    <div
      ref={padRef}
      className="relative shrink-0 touch-none select-none"
      style={{
        width: PAD_SIZE_PX,
        height: PAD_SIZE_PX,
        WebkitTouchCallout: "none",
        WebkitUserSelect: "none",
        WebkitTapHighlightColor: "transparent",
      }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        if (pointerRef.current !== null) return;
        pointerRef.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        steerToPoint(e.currentTarget, e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerRef.current !== e.pointerId) return;
        steerToPoint(e.currentTarget, e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerRef.current !== e.pointerId) return;
        pointerRef.current = null;
        steerTo(null);
      }}
      onPointerCancel={(e) => {
        if (pointerRef.current !== e.pointerId) return;
        pointerRef.current = null;
        steerTo(null);
      }}
    >
      <div className="pad-disc absolute inset-0 border-2 border-paper/40 bg-ink" />

      <div
        aria-hidden="true"
        className={[
          "pad-knob pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 border-2",
          active ? "border-paper bg-paper" : "border-paper/40 bg-paper/10",
        ].join(" ")}
        style={{
          width: `${KNOB_SIZE_RATIO * 100}%`,
          height: `${KNOB_SIZE_RATIO * 100}%`,
          ...placeOnDisc(knob.dx, knob.dy, KNOB_TRAVEL_RATIO),
        }}
      />

      {ARROWS.map(({ direction, label, glyph, dx, dy }) => (
        <button
          key={direction}
          type="button"
          aria-label={label}
          aria-pressed={lights(active, direction)}
          className={[
            "pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center text-lg leading-none",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            lights(active, direction) ? "text-paper" : "text-paper/50",
          ].join(" ")}
          style={placeOnDisc(dx, dy, ARROW_RADIUS_RATIO)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            if (e.repeat) return;
            steerTo(direction);
          }}
          onKeyUp={(e) => {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            steerTo(null);
          }}
          onBlur={() => {
            if (activeRef.current === direction) steerTo(null);
          }}
        >
          <span aria-hidden="true">{glyph}</span>
        </button>
      ))}
    </div>
  );
}
