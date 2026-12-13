import { useEffect, useRef, type TouchEvent } from "react";

const MIN_DISTANCE = 70; // px sideways
const MAX_TIME = 700; // ms: a flick, not a slow drag

// Sideways flicks across a page, e.g. to change month or tab. Spread the result on the page's
// container. Ignores swipes that start on a swipeable row, a form field, a chart or anything
// marked data-no-page-swipe, and anything outside the container (dialogs, drawers).
export const usePageSwipe = ({ onNext, onPrev }: { onNext?: () => void; onPrev?: () => void }) => {
  const handlers = useRef({ onNext, onPrev });
  useEffect(() => {
    handlers.current = { onNext, onPrev };
  });

  const onTouchStart = (e: TouchEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (
      e.touches.length !== 1 ||
      !e.currentTarget.contains(target) ||
      target.closest("[data-swipe-row], [data-no-page-swipe], input, textarea, select, .recharts-wrapper, .mantine-Slider-root")
    )
      return;
    const s = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
    // listened for on the window: the element touched can be replaced mid-swipe (data
    // loading), and its touchend would then never reach the page
    const end = (ev: globalThis.TouchEvent) => {
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", cancel);
      const touch = ev.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - s.x;
      const dy = touch.clientY - s.y;
      if (Date.now() - s.t > MAX_TIME || Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.8) return;
      if (dx < 0) handlers.current.onNext?.();
      else handlers.current.onPrev?.();
    };
    const cancel = () => {
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", cancel);
    };
    window.addEventListener("touchend", end);
    window.addEventListener("touchcancel", cancel);
  };

  return { onTouchStart };
};

// "next" when moving to a later month or tab, for the direction of the slide-in
export const slideClass = (direction: "next" | "prev" | null) =>
  direction === "next" ? "enter-from-right" : direction === "prev" ? "enter-from-left" : undefined;
