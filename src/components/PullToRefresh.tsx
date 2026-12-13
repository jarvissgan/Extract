import { useEffect, useRef, useState } from "react";
import { Center, Paper, Text } from "@mantine/core";
import { IconRefresh } from "@tabler/icons-react";
import { useCurrentUser } from "../context/UserContext";
import { useMotion } from "../hooks/useMotion";
import { REFRESH_EVENT } from "../lib/events";

const TRIGGER = 64; // px of (damped) pull that refreshes

// Phones: pull down at the top of a page to reload its data. The indicator follows the finger
// and spins while loading; with reduced motion it fades in place and doesn't spin.
// Pages with their own data (Savings) listen for REFRESH_EVENT.
const PullToRefresh = () => {
  const { reduced } = useMotion();
  const { notifyTransactionsChanged, refreshUser } = useCurrentUser();
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const pullRef = useRef(0);

  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      const target = e.target as HTMLElement;
      start.current =
        window.scrollY <= 0 &&
        e.touches.length === 1 &&
        !target.closest(".mantine-Modal-root, .mantine-Drawer-root, .mantine-Popover-dropdown, [data-swipe-row]")
          ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
          : null;
    };
    const onMove = (e: TouchEvent) => {
      if (!start.current) return;
      const dx = e.touches[0].clientX - start.current.x;
      const dy = e.touches[0].clientY - start.current.y;
      // a sideways swipe (changing month or tab) isn't a pull
      if (pullRef.current === 0 && Math.abs(dx) > Math.abs(dy)) {
        if (Math.abs(dx) > 10) start.current = null;
        return;
      }
      if (window.scrollY > 0 || dy <= 0) {
        pullRef.current = 0;
        setPull(0);
        return;
      }
      // damped, so it feels like stretching
      pullRef.current = Math.min(dy * 0.45, TRIGGER * 1.6);
      setPull(pullRef.current);
    };
    const onEnd = async () => {
      if (!start.current) return;
      start.current = null;
      const pulled = pullRef.current;
      pullRef.current = 0;
      setPull(0);
      if (pulled < TRIGGER) return;
      setRefreshing(true);
      const started = Date.now();
      notifyTransactionsChanged();
      window.dispatchEvent(new Event(REFRESH_EVENT));
      try {
        await refreshUser();
      } finally {
        // long enough to see that something happened
        window.setTimeout(() => setRefreshing(false), Math.max(0, 600 - (Date.now() - started)));
      }
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [notifyTransactionsChanged, refreshUser]);

  const progress = refreshing ? 1 : Math.min(1, pull / TRIGGER);
  if (!refreshing && pull === 0) return null;

  const offset = refreshing ? TRIGGER * 0.6 : pull * 0.6;
  return (
    <Center
      pos="fixed"
      top="calc(var(--app-shell-header-offset, 60px) + 8px)"
      left={0}
      right={0}
      style={{
        zIndex: 150,
        pointerEvents: "none",
        transform: reduced ? undefined : `translateY(${offset - 24}px)`,
        opacity: reduced ? progress : Math.min(1, progress * 1.4),
        transition: pull === 0 ? "transform 200ms ease, opacity 200ms ease" : undefined,
      }}
      role="status"
      aria-live="polite"
    >
      <Paper withBorder radius="xl" px="sm" py={6} shadow="sm" style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <IconRefresh
          size={18}
          className={refreshing && !reduced ? "ptr-spin" : undefined}
          style={reduced || refreshing ? undefined : { transform: `rotate(${progress * 270}deg)` }}
          color={progress >= 1 ? "var(--mantine-primary-color-filled)" : undefined}
        />
        <Text size="xs" fw={600}>
          {refreshing ? "Refreshing…" : progress >= 1 ? "Release to refresh" : "Pull to refresh"}
        </Text>
      </Paper>
    </Center>
  );
};

export default PullToRefresh;
