"use client";

import { useLayoutEffect, useRef } from "react";
import { useI18n } from "@/components/language-provider";
import { useMarketingGsap } from "@/components/marketing/use-marketing-gsap";
import "@/components/marketing/marketing-motion.css";

function useMarketingMotionBootstrap() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.add("js-motion");
    const syncMotion = () => {
      try {
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        root.classList.toggle("motion-reduced", reduced);
      } catch {
        /* ignore */
      }
    };
    syncMotion();
    let mq: MediaQueryList | undefined;
    try {
      mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      mq.addEventListener("change", syncMotion);
    } catch {
      /* ignore */
    }
    return () => {
      mq?.removeEventListener("change", syncMotion);
      root.classList.remove("js-motion", "motion-reduced");
    };
  }, []);
}

export function MarketingMotionRoot({ children }: { children: React.ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { locale, dir, switching } = useI18n();

  useMarketingMotionBootstrap();
  useMarketingGsap({ rootRef, locale, dir, switching });

  return (
    <div ref={rootRef} data-motion-root>
      {children}
    </div>
  );
}
