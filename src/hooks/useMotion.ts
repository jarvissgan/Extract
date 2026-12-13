import { useReducedMotion } from "@mantine/hooks";
import { useIsMobile } from "./useIsMobile";

// Motion that respects the system's "reduce motion" setting: things still animate, but
// fade in place instead of sliding or scaling.
export const useMotion = () => {
  const reduced = !!useReducedMotion();
  const isMobile = useIsMobile();
  return {
    reduced,
    // dialogs and sheets: slide up on phones, pop on desktop, fade with reduced motion
    sheet: { transition: reduced ? "fade" : isMobile ? "slide-up" : "pop", duration: reduced ? 150 : 220 } as const,
    drawer: (from: "right" | "bottom") =>
      ({ transition: reduced ? "fade" : from === "bottom" ? "slide-up" : "slide-left", duration: reduced ? 150 : 220 }) as const,
  };
};
