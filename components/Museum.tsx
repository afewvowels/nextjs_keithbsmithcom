"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import FloorPlan from "./FloorPlan";
import ViewToggle from "./ViewToggle";
import { getView, onViewChange } from "@/lib/view";
import { getPlay, openPlay } from "@/lib/play";
import WorkDetails from "./WorkDetails";
import { createRoom, type RoomHandle } from "@/lib/room";
import {
  GALLERIES,
  archiveHref,
  getGallery,
  galleryHref,
  reservedWork,
  slotCount,
  slotFromHash,
  slotHash,
  workAt,
} from "@/lib/museum";

/** Matches the CSS breakpoint where phones get the flat gallery instead of the room */
const FLAT_QUERY = "(max-width: 700px), (pointer: coarse) and (max-width: 900px)";

export default function Museum({ slug }: { slug: string }) {
  const g = getGallery(slug) ?? GALLERIES[0];
  const current = GALLERIES.indexOf(g);
  const router = useRouter();

  const rootRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<HTMLDivElement>(null);
  const crispRef = useRef<HTMLDivElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const handle = useRef<RoomHandle | null>(null);

  /** focus: the slot being looked at (-1 = none). shown: what the panel displays (kept while it slides away) */
  const [focus, setFocus] = useState(-1);
  const [shown, setShown] = useState(-1);
  const [mapOpen, setMapOpen] = useState(false);

  useEffect(() => {
    const root = rootRef.current, scene = sceneRef.current, room = roomRef.current;
    const crisp = crispRef.current, fade = fadeRef.current;
    if (!root || !scene || !room || !crisp || !fade) return;

    /* Phones get the flat gallery, so the room only exists above the breakpoint.
       It is built (and torn down) as the window crosses it in either direction. */
    const flat = window.matchMedia(FLAT_QUERY);
    let t: number | undefined;
    let onHash: (() => void) | undefined;

    const start = () => {
      if (handle.current || flat.matches || getView() === "list") return;
      const h = createRoom({
        root,
        scene,
        room,
        crisp,
        fade,
        gallery: g,
        reduceMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        onOpen: (i) => {
          setFocus(i);
          setShown(i);
          history.replaceState(history.state, "", `#${slotHash(g, i)}`);
        },
        onClose: () => {
          setFocus(-1);
          history.replaceState(history.state, "", location.pathname);
        },
        onPlay: (i) => {
          const w = workAt(g, i);
          if (w?.play) openPlay(w.play);
        },
        onSign: () => {
          handle.current?.close();
          setMapOpen(true);
        },
        /* the side doorways lead to the galleries either side; the four rooms loop */
        onSide: (dir) => {
          const next = GALLERIES[(current + dir + GALLERIES.length) % GALLERIES.length];
          const h = handle.current;
          if (h) h.walkSide(dir, () => router.push(galleryHref(next)));
          else router.push(galleryHref(next));
        },
        /* the back door leads to this gallery's archive */
        onDoor: () => {
          const h = handle.current;
          if (h) h.walkOut(() => router.push(archiveHref(g)));
          else router.push(archiveHref(g));
        },
      });
      handle.current = h;

      /* deep link: /galleries/games-and-mods#weplay walks straight up to the work */
      const i = slotFromHash(g, decodeURIComponent(location.hash.slice(1)));
      if (i >= 0) t = window.setTimeout(() => h.open(i), 350);

      /* and so does changing the hash while the room is up (a link on the page, the back
         button, or an edited URL). Opening and closing use replaceState, which fires no
         hashchange, so this never loops. */
      onHash = () => {
        const j = slotFromHash(g, decodeURIComponent(location.hash.slice(1)));
        if (j >= 0) h.open(j);
      };
      window.addEventListener("hashchange", onHash);
    };

    const stop = () => {
      window.clearTimeout(t);
      if (onHash) window.removeEventListener("hashchange", onHash);
      onHash = undefined;
      handle.current?.destroy();
      handle.current = null;
      setFocus(-1);
      setMapOpen(false);
    };

    const onBreakpoint = () => (flat.matches || getView() === "list" ? stop() : start());
    start();
    flat.addEventListener("change", onBreakpoint);
    const offView = onViewChange(onBreakpoint);

    return () => {
      flat.removeEventListener("change", onBreakpoint);
      offView();
      stop();
    };
  }, [g]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (getPlay()) return;   // the screening room has the keys (components/Theatre.tsx)
      if (e.key === "Escape") {
        if (mapOpen) setMapOpen(false);
        else handle.current?.close();
      } else if (!mapOpen && focus >= 0 && e.key === "ArrowRight") {
        handle.current?.step(1);
      } else if (!mapOpen && focus >= 0 && e.key === "ArrowLeft") {
        handle.current?.step(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mapOpen, focus]);

  useEffect(() => {
    if (mapOpen) mapRef.current?.querySelector<SVGGElement>(".rm.cur")?.focus();
  }, [mapOpen]);

  useEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = 0;
  }, [shown]);

  const openMap = () => {
    handle.current?.close();
    setMapOpen(true);
  };

  const go = (index: number, archive: boolean) => {
    setMapOpen(false);
    if (index === current && !archive) return;
    const href = archive ? archiveHref(GALLERIES[index]) : galleryHref(GALLERIES[index]);
    if (handle.current) handle.current.walkOut(() => router.push(href));
    else router.push(href);
  };

  const open = focus >= 0;
  const work = shown >= 0 ? (workAt(g, shown) ?? reservedWork(g, shown)) : null;

  return (
    <div className="museum" ref={rootRef}>
      <header className="hud">
        <Link href="/" className="wordmark">
          Keith B. Smith
        </Link>
        <span className="where">
          Gallery {g.number} · {g.name}
        </span>
        <ViewToggle to="list" />
        <button type="button" className="hbtn" onClick={openMap} aria-haspopup="dialog">
          Map
        </button>
      </header>

      <div className="scene" ref={sceneRef} aria-label={`Gallery ${g.number}, ${g.name}. Use Tab to move between works.`}>
        <div className="room" ref={roomRef} />
      </div>
      <div className="crisp" ref={crispRef} aria-hidden="true" />
      <div className="fade on" ref={fadeRef} />
      <p className="hint">Move the mouse to look around · click a work to play it or read about it</p>

      <aside
        ref={panelRef}
        className={`panel${open ? " open" : ""}${work?.catalogueList ? " wide" : ""}`}
        aria-label="About this work"
        aria-hidden={!open}
        inert={!open}
      >
        {work && (
          <>
            <p className="eyebrow">
              Gallery {g.number} · {g.name} · {shown + 1} of {slotCount(g)}
            </p>
            <h2>{work.title}</h2>
            <p className="cat">{work.catalogue}</p>
            <p className="med">{work.medium}</p>
            <WorkDetails work={work} />
          </>
        )}
        {/* words when the panel has room, arrows and "Back" when it doesn't (CSS container queries) */}
        <div className="pnav">
          <button type="button" className="nav" aria-label="Previous work" onClick={() => handle.current?.step(-1)}>
            <span className="lg">Previous</span>
            <span className="sm">←</span>
          </button>
          <button type="button" className="nav" aria-label="Next work" onClick={() => handle.current?.step(1)}>
            <span className="lg">Next</span>
            <span className="sm">→</span>
          </button>
          <button type="button" className="back-btn" aria-label="Step back" onClick={() => handle.current?.close()}>
            <span className="lg">Step back</span>
            <span className="sm">Back</span>
          </button>
        </div>
      </aside>

      <div
        ref={mapRef}
        className={mapOpen ? "map on" : "map"}
        role="dialog"
        aria-modal="true"
        aria-label="Museum map"
        aria-hidden={!mapOpen}
        inert={!mapOpen}
        onClick={(e) => {
          if (e.target === e.currentTarget) setMapOpen(false);
        }}
      >
        <div className="mapcard">
          <header>
            <h2>Floor plan</h2>
            <button type="button" className="hbtn" onClick={() => setMapOpen(false)}>
              Close
            </button>
          </header>
          <FloorPlan current={{ index: current, archive: false }} onSelect={go} />
        </div>
      </div>
    </div>
  );
}
