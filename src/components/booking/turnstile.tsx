"use client";

import Script from "next/script";
import { useEffect, useRef } from "react";

type TurnstileApi = {
  render: (element: HTMLElement, options: { sitekey: string; language: string }) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window { turnstile?: TurnstileApi }
}

/**
 * Drawn by hand because the automatic mode only looks at the page once, and this
 * form comes and goes. Each answer works once, so every attempt gets a new one.
 */
export function Turnstile({ siteKey, pending }: { siteKey: string; pending: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const draw = () => {
    if (box.current && window.turnstile && widget.current === null) widget.current = window.turnstile.render(box.current, { sitekey: siteKey, language: "es" });
  };
  useEffect(() => () => {
    if (widget.current !== null) window.turnstile?.remove(widget.current);
    widget.current = null;
  }, []);
  const wasPending = useRef(false);
  useEffect(() => {
    if (wasPending.current && !pending && widget.current !== null) window.turnstile?.reset(widget.current);
    wasPending.current = pending;
  }, [pending]);
  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={draw} />
      <div ref={box} className="min-h-16" />
    </>
  );
}
