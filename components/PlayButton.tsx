"use client";

import { useEffect, useState } from "react";
import { openPlay, type Play } from "@/lib/play";

/**
 * ▶ Play (or ▶ Preview site, for a website): opens the screening room. Until the page's scripts
 * are running (or without them) it is a plain link to the game or site, so it still works; then
 * it becomes a button.
 */
export default function PlayButton({ play }: { play: Play }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const text = play.site ? "▶ Preview site" : "▶ Play";
  return ready ? (
    <button type="button" className="play-btn" onClick={() => openPlay(play)}>
      {text}
    </button>
  ) : (
    <a className="play-btn" href={play.src} rel={play.site ? "noopener" : undefined}>
      {text}
    </a>
  );
}
