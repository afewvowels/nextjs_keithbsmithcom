import Link from "next/link";
import ViewToggle from "./ViewToggle";
import PlayFrame from "./PlayFrame";
import WorkDetails, { Picture } from "./WorkDetails";
import { GALLERIES, archiveHref, archiveItems, galleryHref, type ArchiveItem, type Gallery } from "@/lib/museum";

function Item({ it }: { it: ArchiveItem }) {
  const w = it.work, wrap = w.wrapped ? " wrap" : "";
  return (
    <details id={w.id} className="arc-item">
      <summary>
        <span className={`th${wrap}`}>
          <Picture work={w} />
        </span>
        <b>{w.title}</b>
        <span className="chev" aria-hidden="true" />
        <small>{w.tag}</small>
      </summary>
      <div className="body">
        {/* a game's picture plays it, like ▶ Play under its label (a wrapped one isn't ready) */}
        {w.play && !w.wrapped ? (
          <PlayFrame play={w.play} className="plate">
            <Picture work={w} />
          </PlayFrame>
        ) : (
          <div className={`plate${wrap}`}>
            <Picture work={w} />
          </div>
        )}
        <span className={it.onView ? "chip on" : "chip"}>{it.onView ? "On view" : "Archived"}</span>
        <p className="meta">
          {w.catalogue}
          <br />
          {w.medium}
        </p>
        <WorkDetails work={w} />
      </div>
    </details>
  );
}

/**
 * The phone view of an archive: two lists of collapsible items, Gallery (the works on view)
 * and Archived. Server-rendered, so it is also the plain content for search and screen readers.
 */
export default function ArchiveFlat({ gallery: g }: { gallery: Gallery }) {
  const items = archiveItems(g);
  const onView = items.filter((it) => it.onView), stored = items.filter((it) => !it.onView);
  return (
    <div className="flat flat-archive">
      <header className="flat-head">
        <Link href="/" className="wordmark">
          Keith B. Smith
        </Link>
        {/* Map jumps to the gallery and archive list at the foot of the page */}
        <div className="flat-actions">
          <ViewToggle to="room" />
          <a href="#galleries" className="hbtn flat-map">
            Map
          </a>
        </div>
      </header>
      <h1>{g.name}: the Archive</h1>
      <p className="sub">
        Gallery {g.number} · {items.length} work{items.length === 1 ? "" : "s"} ·{" "}
        <Link href={galleryHref(g)}>back to the gallery</Link>
      </p>

      <h2 className="flat-h">Gallery</h2>
      {onView.length ? onView.map((it) => <Item key={it.work.id} it={it} />) : <p className="sub">Nothing on view yet.</p>}
      <h2 className="flat-h">Archived</h2>
      {stored.length ? stored.map((it) => <Item key={it.work.id} it={it} />) : <p className="sub">Nothing archived yet.</p>}

      <nav className="flat-nav" id="galleries" tabIndex={-1} aria-label="Galleries">
        <h2>Galleries</h2>
        <ul>
          {GALLERIES.map((o) => (
            <li key={o.slug}>
              <Link href={galleryHref(o)}>
                {o.number} · {o.name}
              </Link>
              {o === g ? (
                <span className="arc-here" aria-current="page">
                  Archive
                </span>
              ) : (
                <Link href={archiveHref(o)} className="arc-link">
                  Archive
                </Link>
              )}
            </li>
          ))}
          <li className="nav-office">
            <Link href="/about">The office · About &amp; contact</Link>
          </li>
        </ul>
      </nav>
    </div>
  );
}
