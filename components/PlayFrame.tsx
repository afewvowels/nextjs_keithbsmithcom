"use client";

import { useEffect, useState } from "react";
import { openPlay, type Play } from "@/lib/play";

/**
 * A playable work's framed picture in the flat list (phones, list view): tapping it opens the
 * screening room, like ▶ Play under its label. A ▶ badge in the corner says so. Until the page's
 * scripts run (or without them) it is a plain link to the game.
 */
export default function PlayFrame({ play, className, children }: { play: Play; className: string; children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const cls = `${className} playable`, label = `Play ${play.title}`;
  return ready ? (
    <button type="button" className={cls} aria-label={label} onClick={() => openPlay(play)}>
      {children}
    </button>
  ) : (
    <a className={cls} href={play.src} aria-label={label}>
      {children}
    </a>
  );
}
