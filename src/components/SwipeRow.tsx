import { useRef, useState, type ReactNode, type PointerEvent } from "react";
import { Box, Group, Text } from "@mantine/core";
import { useMotion } from "../hooks/useMotion";

export interface SwipeAction {
  label: string;
  icon: ReactNode;
  color: string; // a Mantine color name, e.g. "red"
  onAction: () => void;
  // the row leaves (delete) rather than springing back (add again)
  removes?: boolean;
}

interface Props {
  children: ReactNode;
  // revealed by swiping right / left
  right?: SwipeAction;
  left?: SwipeAction;
  disabled?: boolean;
  onSwiped?: () => void;
}

const LOCK = 10; // px before deciding the drag is sideways or a scroll
const COMMIT = 0.38; // share of the row's width that triggers the action

// A list row that can be swiped sideways on touch screens: right for one action, left for
// another. Vertical drags still scroll the page. With reduced motion the row stays put and the
// action fades in over it instead of the row sliding away.
const SwipeRow = ({ children, right, left, disabled, onSwiped }: Props) => {
  const { reduced } = useMotion();
  const ref = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const axis = useRef<"x" | "y" | null>(null);
  const moved = useRef(false);
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [leaving, setLeaving] = useState<"left" | "right" | null>(null);

  const width = () => ref.current?.offsetWidth || 360;
  const reset = () => {
    start.current = null;
    axis.current = null;
    setDragging(false);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (disabled || e.pointerType === "mouse" || leaving) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    axis.current = null;
    moved.current = false;
  };
  const onPointerMove = (e: PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const x = e.clientX - s.x;
    const y = e.clientY - s.y;
    if (!axis.current) {
      if (Math.abs(x) < LOCK && Math.abs(y) < LOCK) return;
      axis.current = Math.abs(x) > Math.abs(y) ? "x" : "y";
      if (axis.current === "x") {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        setDragging(true);
      }
    }
    if (axis.current !== "x") return;
    moved.current = true;
    // only towards a side that has an action, with resistance past the commit point
    let next = x;
    if ((next > 0 && !right) || (next < 0 && !left)) next = 0;
    const max = width() * COMMIT;
    if (Math.abs(next) > max) next = Math.sign(next) * (max + (Math.abs(next) - max) * 0.35);
    setDx(next);
  };
  const onPointerUp = () => {
    if (!start.current) return;
    const committed = axis.current === "x" && Math.abs(dx) >= width() * COMMIT;
    const action = dx > 0 ? right : left;
    reset();
    if (committed && action) {
      onSwiped?.();
      if (action.removes) {
        setLeaving(dx > 0 ? "right" : "left");
        // let the row slide (or fade) out before it's removed
        window.setTimeout(action.onAction, reduced ? 160 : 200);
      } else {
        setDx(0);
        action.onAction();
      }
    } else {
      setDx(0);
    }
  };

  const side = leaving ?? (dx > 0 ? "right" : dx < 0 ? "left" : null);
  const action = side === "right" ? right : side === "left" ? left : undefined;
  const progress = leaving ? 1 : Math.min(1, Math.abs(dx) / (width() * COMMIT));
  const ready = progress >= 1;

  const contentStyle = reduced
    ? { opacity: leaving ? 0 : 1, transition: "opacity 160ms ease" }
    : {
        transform: `translateX(${leaving ? (leaving === "right" ? "100%" : "-100%") : `${dx}px`})`,
        transition: dragging ? "none" : "transform 200ms ease",
      };

  return (
    <Box
      ref={ref}
      pos="relative"
      // the card's own colour, so the row covers the action underneath in every appearance
      style={{ overflow: "hidden", touchAction: "pan-y pinch-zoom", background: "inherit" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        reset();
        setDx(0);
      }}
      // a swipe isn't a tap: don't open the transaction
      onClickCapture={(e) => {
        if (moved.current) {
          e.preventDefault();
          e.stopPropagation();
          moved.current = false;
        }
      }}
      data-swipe-row
    >
      {action && (
        <Box
          pos="absolute"
          inset={0}
          style={{
            // solid under the tint, so the row's own text never shows through it
            background: "inherit",
            // reduced motion: no sliding; once the swipe is clearly sideways the action
            // replaces the row in one short fade
            opacity: reduced ? (progress > 0.12 ? 1 : 0) : 1,
            transition: "opacity 120ms ease",
            zIndex: reduced ? 1 : 0,
            pointerEvents: "none",
          }}
          aria-hidden
        >
          <Group
            h="100%"
            px="lg"
            gap={8}
            justify={side === "right" ? "flex-start" : "flex-end"}
            bg={`var(--mantine-color-${action.color}-${ready ? "filled" : "light"})`}
            c={ready ? "white" : `var(--mantine-color-${action.color}-light-color)`}
            style={{ transition: "background-color 120ms ease, color 120ms ease" }}
          >
            {action.icon}
            <Text fw={700} size="sm" c="inherit">
              {ready ? `Release to ${action.label.toLowerCase()}` : action.label}
            </Text>
          </Group>
        </Box>
      )}
      <Box pos="relative" style={{ background: "inherit", ...contentStyle }}>
        {children}
      </Box>
    </Box>
  );
};

export default SwipeRow;
