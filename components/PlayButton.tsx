"use client";

import { useEffect, useState } from "react";
import { openPlay, type Play } from "@/lib/play";

/**
 * ▶ Play: opens the screening room. Until the page's scripts are running (or without them)
 * it is a plain link to the game, so it still works; then it becomes a button.
 */
export default function PlayButton({ play }: { play: Play }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? (
    <button type="button" className="play-btn" onClick={() => openPlay(play)}>
      ▶ Play
    </button>
  ) : (
    <a className="play-btn" href={play.src}>
      ▶ Play
    </a>
  );
}
