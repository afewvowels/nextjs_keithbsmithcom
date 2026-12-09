"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import FloorPlan from "./FloorPlan";
import ViewToggle from "./ViewToggle";
import { getView, onViewChange } from "@/lib/view";
import { getPlay, openPlay } from "@/lib/play";
import WorkDetails, { Picture } from "./WorkDetails";
import { createArchive, type ArchiveHandle } from "@/lib/archive";
import { panelWidth } from "@/lib/room";
import { GALLERIES, archiveHref, archiveItems, getGallery, galleryHref } from "@/lib/museum";

/** Matches the CSS breakpoint where phones get the flat lists instead of the room */
const FLAT_QUERY = "(max-width: 700px), (pointer: coarse) and (max-width: 900px)";

/**
 * A gallery's archive: the storeroom room (lib/archive.ts), the list panel, and the framed
 * preview of the work pulled from the rack. Clicking the rack opens the list (works on view
 * first, then archived ones); picking one pulls it out, shows it framed, and switches the
 * panel to its label. The doorway leads back into the gallery; the title over it, and the
 * Map button, open the map.
 */
export default function Archive({ slug }: { slug: string }) {
  const g = getGallery(slug) ?? GALLERIES[0];
  const index = GALLERIES.indexOf(g);
  const items = useMemo(() => archiveItems(g), [g]);
  const router = useRouter();

  const rootRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<HTMLDivElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const handle = useRef<ArchiveHandle | null>(null);

  /** "list" shows every item; "piece" shows one item's label (cur) and its preview */
  const [mode, setMode] = useState<"idle" | "list" | "piece">("idle");
  const [cur, setCur] = useState(-1);
  const [peek, setPeek] = useState(-1);
  const [mapOpen, setMapOpen] = useState(false);
  /** The list panel's two folds, as the visitor last left them (null: not touched yet) */
  const [foldOpen, setFoldOpen] = useState<{ onView: boolean | null; archived: boolean | null }>({
    onView: null,
    archived: null,
  });
  /** The preview's box, worked out from the window when a piece opens */
  const [pv, setPv] = useState<{ left: number; top: number; size: number } | null>(null);
  const [pvOn, setPvOn] = useState(false);

  const showList = useCallback(() => {
    setMode("list");
    setCur(-1);
    history.replaceState(history.state, "", location.pathname);
  }, []);
  const showPiece = useCallback(
    (k: number) => {
      const n = items.length;
      if (!n) return;
      const j = ((k % n) + n) % n;
      setMode("piece");
      setCur(j);
      setPeek(-1);
      history.replaceState(history.state, "", `#${items[j].work.id}`);
    },
    [items],
  );
  const closeAll = useCallback(() => {
    setMode("idle");
    setCur(-1);
    setPeek(-1);
    history.replaceState(history.state, "", location.pathname);
  }, []);
  const openMap = useCallback(() => {
    setMode("idle");
    setCur(-1);
    setPeek(-1);
    setMapOpen(true);
  }, []);

  /* The room exists only above the phone breakpoint, built and torn down as the window
     crosses it */
  useEffect(() => {
    const root = rootRef.current, scene = sceneRef.current, room = roomRef.current, fade = fadeRef.current;
    if (!root || !scene || !room || !fade) return;
    const flat = window.matchMedia(FLAT_QUERY);
    let t: number | undefined;

    const start = () => {
      if (handle.current || flat.matches || getView() === "list") return;
      handle.current = createArchive({
        root,
        scene,
        room,
        fade,
        gallery: g,
        items,
        reduceMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        onRack: showList,
        onDoor: () => {
          const h = handle.current;
          const go = () => router.push(galleryHref(g));
          if (h) h.walkOut(go);
          else go();
        },
        onSign: openMap,
      });
      /* deep link: /galleries/ai-playground/archive#parking-lot pulls that work out */
      const id = decodeURIComponent(location.hash.slice(1));
      const k = items.findIndex((it) => it.work.id === id);
      if (k >= 0) t = window.setTimeout(() => showPiece(k), 350);
    };
    const stop = () => {
      window.clearTimeout(t);
      handle.current?.destroy();
      handle.current = null;
      setMode("idle");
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

  /* Tell the room what is pulled out or hovered */
  useEffect(() => {
    handle.current?.show({ panel: mode !== "idle", out: mode === "piece" ? cur : -1, peek: mode === "list" ? peek : -1 });
  }, [mode, cur, peek]);

  /* The framed preview: centred in the open space left of the panel. An archived work
     appears once it has slid out of the rack; one on view comes up straight away. */
  useEffect(() => {
    setPvOn(false);
    if (mode !== "piece" || cur < 0) return;
    const place = () => {
      const W = window.innerWidth, H = window.innerHeight, side = panelWidth(W, false);
      const size = Math.min(H * 0.52, (W - side) * 0.62);
      setPv({ left: (W - side) / 2 - size / 2, top: H / 2 - size / 2 - 10, size });
    };
    place();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => setPvOn(true), reduce ? 0 : items[cur].onView ? 250 : 650);
    window.addEventListener("resize", place);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("resize", place);
    };
  }, [mode, cur, items]);

  useEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = 0;
  }, [mode, cur]);

  useEffect(() => {
    if (mapOpen) mapRef.current?.querySelector<SVGGElement>(".rm.cur")?.focus();
  }, [mapOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (getPlay()) return;   // the screening room has the keys (components/Theatre.tsx)
      if (e.key === "Escape") {
        if (mapOpen) setMapOpen(false);
        else if (mode === "piece") showList();
        else closeAll();
      } else if (!mapOpen && mode === "piece" && e.key === "ArrowRight") showPiece(cur + 1);
      else if (!mapOpen && mode === "piece" && e.key === "ArrowLeft") showPiece(cur - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mapOpen, mode, cur, showList, showPiece, closeAll]);

  const go = (i: number, archive: boolean) => {
    setMapOpen(false);
    if (i === index && archive) return;
    const href = archive ? archiveHref(GALLERIES[i]) : galleryHref(GALLERIES[i]);
    if (handle.current) handle.current.walkOut(() => router.push(href));
    else router.push(href);
  };

  const open = mode !== "idle";
  const item = mode === "piece" && cur >= 0 ? items[cur] : null;
  const onView = items.map((it, k) => ({ it, k })).filter(({ it }) => it.onView);
  const stored = items.map((it, k) => ({ it, k })).filter(({ it }) => !it.onView);

  const row = ({ it, k }: { it: (typeof items)[number]; k: number }) => (
    <li key={it.work.id}>
      <button
        type="button"
        onClick={() => showPiece(k)}
        onMouseEnter={() => setPeek(k)}
        onMouseLeave={() => setPeek(-1)}
        onFocus={() => setPeek(k)}
        onBlur={() => setPeek(-1)}
      >
        <span className={it.work.wrapped ? "th wrap" : "th"}>
          <Picture work={it.work} />
        </span>
        <b>{it.work.title}</b>
        <span className={it.onView ? "chip on" : "chip"}>{it.onView ? "On view" : "Archived"}</span>
        <small>{it.work.tag}</small>
      </button>
    </li>
  );

  return (
    <div className="museum archive" ref={rootRef}>
      <header className="hud">
        <Link href="/" className="wordmark">
          Keith B. Smith
        </Link>
        <span className="where">
          Gallery {g.number} · {g.name} · Archive
        </span>
        <ViewToggle to="list" />
        <button type="button" className="hbtn" onClick={openMap} aria-haspopup="dialog">
          Map
        </button>
      </header>

      <div
        className="scene"
        ref={sceneRef}
        aria-label={`The archive of Gallery ${g.number}, ${g.name}. Click the racks to browse.`}
        onClick={(e) => {
          if (open && !(e.target as HTMLElement).closest("[data-rack],[data-door],[data-sign]")) closeAll();
        }}
      >
        <div className="room" ref={roomRef} />
      </div>
      <div className={mode === "piece" ? "dim on" : "dim"} onClick={showList} />
      <div
        className={`preview${item?.work.wrapped ? " wrap" : ""}${item?.work.play ? " playable" : ""}${pvOn ? " on" : ""}`}
        aria-hidden="true"
        /* like a work you've walked up to in the gallery: click it to play it */
        onClick={() => item?.work.play && openPlay(item.work.play)}
        style={pv ? { left: pv.left, top: pv.top, width: pv.size, height: pv.size } : undefined}
      >
        {item && (
          <>
            <Picture work={item.work} />
            <div className="cap">
              {item.work.title}
              {item.work.wrapped ? " · still wrapped" : item.onView ? " · on view" : ""}
            </div>
          </>
        )}
      </div>
      <div className="fade on" ref={fadeRef} />
      <p className="hint">Move the mouse to look around · click a rack to browse this gallery&apos;s archive</p>

      <aside
        ref={panelRef}
        className={open ? "panel open" : "panel"}
        aria-label={item ? "About this work" : "The archive"}
        aria-hidden={!open}
        inert={!open}
      >
        {item ? (
          <>
            <p className="eyebrow">
              Gallery {g.number} · Archive · {item.onView ? "on view" : "archived"} · {cur + 1} of {items.length}
            </p>
            <h2>{item.work.title}</h2>
            <p className="cat">{item.work.catalogue}</p>
            <p className="med">{item.work.medium}</p>
            <WorkDetails work={item.work} />
            {item.onView && (
              <p>
                <Link href={`${galleryHref(g)}#${item.work.id}`}>
                  Out on the wall: walk to it in Gallery {g.number} →
                </Link>
              </p>
            )}
            {/* words when the panel has room, arrows and "Back" when it doesn't (CSS container queries) */}
            <div className="pnav long">
              <button type="button" className="nav" aria-label="Previous work" onClick={() => showPiece(cur - 1)}>
                <span className="lg">Previous</span>
                <span className="sm">←</span>
              </button>
              <button type="button" className="nav" aria-label="Next work" onClick={() => showPiece(cur + 1)}>
                <span className="lg">Next</span>
                <span className="sm">→</span>
              </button>
              <button type="button" className="back-btn" aria-label="Back to the list" onClick={showList}>
                <span className="lg">Back to the list</span>
                <span className="sm">Back</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="eyebrow">
              Gallery {g.number} · {g.name} · Archive
            </p>
            <h2>The Archive</h2>
            <p>
              {onView.length} on view in the gallery
              {stored.length ? `, ${stored.length} archived here` : ", nothing archived yet"}. Pick one to pull it from
              the rack.
            </p>
            {/* Two collapsible lists. With works in storage, the archive's own list is the open one and
                the gallery's (already on its walls) starts folded; with none, the gallery's is open. */}
            <details
              className="arc-list"
              open={foldOpen.onView ?? !stored.length}
              onToggle={(e) => {
                const open = e.currentTarget.open;
                setFoldOpen((f) => ({ ...f, onView: open }));
              }}
            >
              <summary>
                <h3>On view in Gallery {g.number}</h3>
                <span className="count">{onView.length}</span>
              </summary>
              {onView.length ? <ul className="list">{onView.map(row)}</ul> : <p className="small">Nothing on view yet.</p>}
            </details>
            <details
              className="arc-list"
              open={foldOpen.archived ?? true}
              onToggle={(e) => {
                const open = e.currentTarget.open;
                setFoldOpen((f) => ({ ...f, archived: open }));
              }}
            >
              <summary>
                <h3>Archived works</h3>
                <span className="count">{stored.length}</span>
              </summary>
              {stored.length ? <ul className="list">{stored.map(row)}</ul> : <p className="small">Nothing archived yet.</p>}
            </details>
            <div className="pnav">
              <button type="button" className="back-btn" onClick={closeAll}>
                Step back
              </button>
            </div>
          </>
        )}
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
          <FloorPlan current={{ index, archive: true }} onSelect={go} />
        </div>
      </div>
    </div>
  );
}
