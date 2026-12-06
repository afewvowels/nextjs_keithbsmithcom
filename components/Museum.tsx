"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import FloorPlan from "./FloorPlan";
import ViewToggle from "./ViewToggle";
import { getView, onViewChange } from "@/lib/view";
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
  type Work,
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
  /** The playable work showing in the screening room, if any */
  const [playing, setPlaying] = useState<Work | null>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);

  const closePlay = () => {
    setPlaying(null);
    panelRef.current?.querySelector<HTMLElement>(".play-btn")?.focus();
  };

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
          if (w?.play) setPlaying(w);
        },
        onSign: () => {
          handle.current?.close();
          setMapOpen(true);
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
      if (playing) {
        if (e.key === "Escape") closePlay();
        return;
      }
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
  }, [mapOpen, focus, playing]);

  /* A game in the screening room has keyboard focus, so it posts "museum:close" on Escape */
  useEffect(() => {
    if (!playing) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin === location.origin && e.data === "museum:close") closePlay();
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [playing]);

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
      <p className="hint">Move the mouse to look around · click a work to view it</p>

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
            <WorkDetails work={work} onPlay={setPlaying} />
          </>
        )}
        <div className="pnav">
          <button type="button" onClick={() => handle.current?.step(-1)}>
            ← Previous
          </button>
          <button type="button" onClick={() => handle.current?.step(1)}>
            Next →
          </button>
          <button type="button" className="back-btn" onClick={() => handle.current?.close()}>
            Step back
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

      <div
        className={playing ? "theatre on" : "theatre"}
        role="dialog"
        aria-modal="true"
        aria-label={playing?.play ? `Playing ${playing.play.title}` : "Screening room"}
        aria-hidden={!playing}
        inert={!playing}
        onClick={(e) => {
          if (e.target === e.currentTarget) closePlay();
        }}
      >
        {playing?.play && (
          <div className="screen">
            <header>
              <h2>{playing.play.title}</h2>
              {playing.play.needs && <p>{playing.play.needs} Esc to leave.</p>}
              <button type="button" className="hbtn" onClick={closePlay}>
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
    </div>
  );
}
