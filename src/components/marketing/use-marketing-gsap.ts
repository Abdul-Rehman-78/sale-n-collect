"use client";

import { useEffect, useLayoutEffect, type RefObject } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { AppLocale } from "@/lib/i18n/locale";

gsap.registerPlugin(ScrollTrigger);

function prefersReducedMotion(): boolean {
  if (typeof document === "undefined") return true;
  const html = document.documentElement;
  if (html.classList.contains("motion-reduced")) return true;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

type UseMarketingGsapOptions = {
  rootRef: RefObject<HTMLDivElement | null>;
  locale: AppLocale;
  dir: "ltr" | "rtl";
  switching: boolean;
};

export function useMarketingGsap({
  rootRef,
  locale,
  dir,
  switching,
}: UseMarketingGsapOptions) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root?.isConnected) return;
    if (prefersReducedMotion()) return;

    const ctx = gsap.context(() => {
      const headlines = gsap.utils.toArray<HTMLElement>(
        '[data-animate="hero-headline"]',
      );
      const intro = root.querySelector<HTMLElement>(
        '[data-animate="hero-intro"]',
      );
      const dashboard = root.querySelector<HTMLElement>(
        '[data-animate="hero-dashboard"]',
      );

      const revealEase = "power2.out";
      const tl = gsap.timeline({ defaults: { ease: revealEase } });

      if (headlines.length > 0) {
        tl.fromTo(
          headlines,
          { y: "100%", opacity: 0 },
          { y: 0, opacity: 1, duration: 0.65, stagger: 0.07 },
        );
      }

      const afterHero = [intro, dashboard].filter(
        (el): el is HTMLElement => el != null,
      );
      if (afterHero.length > 0) {
        tl.fromTo(
          afterHero,
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: 0.5, stagger: 0.07 },
          headlines.length > 0 ? ">-0.12" : 0,
        );
      }

      ScrollTrigger.batch('[data-animate="rise"]', {
        start: "top 86%",
        once: true,
        onEnter: (batch) => {
          gsap.fromTo(
            batch,
            { opacity: 0, y: 16 },
            {
              opacity: 1,
              y: 0,
              duration: 0.5,
              stagger: 0.07,
              ease: revealEase,
              onComplete: () => {
                batch.forEach((el) => el.classList.add("motion-revealed"));
              },
            },
          );
        },
      });

      root.querySelectorAll<HTMLElement>('[data-animate="stagger"]').forEach(
        (group) => {
          const children = Array.from(group.children) as HTMLElement[];
          if (children.length === 0) return;

          ScrollTrigger.create({
            trigger: group,
            start: "top 86%",
            once: true,
            onEnter: () => {
              gsap.fromTo(
                children,
                { opacity: 0, y: 16 },
                {
                  opacity: 1,
                  y: 0,
                  duration: 0.5,
                  stagger: 0.055,
                  ease: revealEase,
                },
              );
            },
          });
        },
      );
    }, root);

    return () => {
      ctx.revert();
    };
  }, [rootRef]);

  useEffect(() => {
    if (switching) return;
    const root = rootRef.current;
    if (!root?.isConnected) return;

    void document.fonts.ready.then(() => {
      if (!rootRef.current?.isConnected) return;
      ScrollTrigger.refresh();
    });
  }, [locale, dir, switching, rootRef]);
}
