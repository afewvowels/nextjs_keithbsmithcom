import Link from "next/link";
import ViewToggle from "./ViewToggle";
import PlayFrame from "./PlayFrame";
import WorkDetails, { Plate } from "./WorkDetails";
import { GALLERIES, archiveHref, archivedIn, galleryHref, worksIn, type Gallery } from "@/lib/museum";

/**
 * The phone view of a gallery: works stacked as framed plates with their
 * labels, then links to the other galleries. Server-rendered, so it is also
 * what search engines and screen readers get as plain content.
 */
export default function FlatGallery({ gallery: g }: { gallery: Gallery }) {
  const works = worksIn(g);
  return (
    <div className="flat">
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
      <h1>{g.name}</h1>
      <p className="sub">
        Gallery {g.number} · {works.length ? `${works.length} work${works.length > 1 ? "s" : ""}` : "In preparation"} ·{" "}
        <Link href={archiveHref(g)}>
          the archive{archivedIn(g).length ? ` (${archivedIn(g).length} more)` : ""}
        </Link>
      </p>

      {works.map((w) => (
        <article key={w.id} id={w.id} className="flat-work">
          {/* a game's picture plays it, like ▶ Play under its label */}
          {w.play ? (
            <PlayFrame play={w.play} className="fr">
              <Plate art={w.art} />
            </PlayFrame>
          ) : (
            <div className="fr">
              <Plate art={w.art} />
            </div>
          )}
          <h2>{w.title}</h2>
          <p className="meta">
            {w.catalogue}
            <br />
            {w.medium}
          </p>
          <WorkDetails work={w} clamp />
        </article>
      ))}
      {!works.length && <p>This gallery is being installed. Check back soon.</p>}

      <nav className="flat-nav" id="galleries" tabIndex={-1} aria-label="Galleries">
        <h2>Galleries</h2>
        <ul>
          {GALLERIES.map((o) => (
            <li key={o.slug}>
              {o === g ? (
                <span aria-current="page">
                  {o.number} · {o.name}
                </span>
              ) : (
                <Link href={galleryHref(o)}>
                  {o.number} · {o.name}
                </Link>
              )}
              <Link href={archiveHref(o)} className="arc-link">
                Archive
              </Link>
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
