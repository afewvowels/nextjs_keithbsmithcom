"use client";

import { useEffect, useRef, useState } from "react";
import { closePlay, getPlay, onPlayChange, type Play } from "@/lib/play";

/**
 * The screening room: a playable work, full size, over the page. There is one per page, outside
 * both layouts (the 3D room and the flat list), so resizing across the phone breakpoint leaves the
 * game playing; on phones it fills the screen, under a bar with its Close button.
 * A game inside has keyboard focus, so it posts "museum:close" on Escape; Escape outside it closes too.
 */
export default function Theatre() {
  const [play, setPlay] = useState<Play | null>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const sync = () => setPlay(getPlay());
    sync();
    return onPlayChange(sync);
  }, []);

  useEffect(() => {
    if (!play) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin === location.origin && e.data === "museum:close") closePlay();
    };
    /* capture, and stop it there: Escape closes the game, not the label behind it as well */
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      closePlay();
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("keydown", onKey, true);
    document.documentElement.classList.add("playing");   // no scrolling the list behind it
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("keydown", onKey, true);
      document.documentElement.classList.remove("playing");
    };
  }, [play]);

  return (
    <div
      className={play ? "theatre on" : "theatre"}
      role="dialog"
      aria-modal="true"
      aria-label={play ? `Playing ${play.title}` : "Screening room"}
      aria-hidden={!play}
      inert={!play}
      onClick={(e) => {
        if (e.target === e.currentTarget) closePlay();
      }}
    >
      {play && (
        <div className={play.site ? "screen site" : "screen"}>
          <header>
            <h2>{play.title}</h2>
            {play.needs && (
              <p>
                {play.needs} <span className="esc">Esc to leave.</span>
              </p>
            )}
            {/* a website: it's only a preview here, so offer the real thing */}
            {play.site && (
              <a className="hbtn" href={play.src} target="_blank" rel="noopener" aria-label="Open in a new tab">
                <span className="lg">Open in a new tab ↗</span>
                <span className="sm">Open ↗</span>
              </a>
            )}
            <button type="button" className="hbtn" onClick={closePlay}>
              Close
            </button>
          </header>
          <iframe
            ref={frameRef}
            src={play.src}
            title={play.title}
            allow="fullscreen"
            referrerPolicy={play.site ? "strict-origin-when-cross-origin" : undefined}
            onLoad={() => frameRef.current?.contentWindow?.focus()}
          />
        </div>
      )}
    </div>
  );
}
