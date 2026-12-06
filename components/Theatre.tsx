"use client";

import { useEffect, useRef } from "react";
import type { Work } from "@/lib/museum";

/**
 * The screening room: a playable work, full size, over the room. A game inside has
 * keyboard focus, so it posts "museum:close" on Escape; Escape outside it closes too.
 */
export default function Theatre({ playing, onClose }: { playing: Work | null; onClose: () => void }) {
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!playing) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin === location.origin && e.data === "museum:close") onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("keydown", onKey);
    };
  }, [playing, onClose]);

  return (
    <div
      className={playing ? "theatre on" : "theatre"}
      role="dialog"
      aria-modal="true"
      aria-label={playing?.play ? `Playing ${playing.play.title}` : "Screening room"}
      aria-hidden={!playing}
      inert={!playing}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {playing?.play && (
        <div className="screen">
          <header>
            <h2>{playing.play.title}</h2>
            {playing.play.needs && <p>{playing.play.needs} Esc to leave.</p>}
            <button type="button" className="hbtn" onClick={onClose}>
              Close
            </button>
          </header>
          <iframe
            ref={frameRef}
            src={playing.play.src}
            title={playing.play.title}
            allow="fullscreen"
            onLoad={() => frameRef.current?.contentWindow?.focus()}
          />
        </div>
      )}
    </div>
  );
}
