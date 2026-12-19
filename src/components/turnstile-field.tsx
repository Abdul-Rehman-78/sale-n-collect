"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: "light" | "dark" | "auto";
          size?: "normal" | "compact";
          callback?: (token: string) => void;
        }
      ) => string;
      remove: (widgetId: string) => void;
    };
  }
}

export function TurnstileField() {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!siteKey || !containerRef.current) return;

    const container = containerRef.current;
    let active = true;
    let renderedSize: "normal" | "compact" | null = null;

    function renderWidget() {
      const key = siteKey;
      if (!active || !window.turnstile || !container || !key) return;
      const size = container.clientWidth < 300 ? "compact" : "normal";
      if (widgetIdRef.current && renderedSize === size) return;
      if (widgetIdRef.current) {
        window.turnstile.remove(widgetIdRef.current);
      }
      widgetIdRef.current = window.turnstile.render(container, {
        sitekey: key,
        theme: "light",
        size,
      });
      renderedSize = size;
    }

    const observer = new ResizeObserver(renderWidget);
    observer.observe(container);
    const existingScript = document.querySelector<HTMLScriptElement>('script[src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"]');
    const script = existingScript ?? document.createElement("script");
    script.addEventListener("load", renderWidget);
    if (!existingScript && !window.turnstile) {
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      document.head.appendChild(script);
    }
    renderWidget();

    return () => {
      active = false;
      observer.disconnect();
      script.removeEventListener("load", renderWidget);
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [siteKey]);

  if (!siteKey) return null;

  return <div ref={containerRef} className="mt-4 flex justify-center" />;
}
