import { ART } from "@/lib/art";
import type { Work } from "@/lib/museum";

/** One line-art plate as an inline SVG */
export function Plate({ art, className }: { art: string; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 100 100"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ART[art] ?? "" }}
    />
  );
}

/** A work's picture: its plate, or nothing if it is still wrapped (its box shows brown paper
    and string, from the .wrap class) */
export function Picture({ work }: { work: Work }) {
  return work.wrapped ? null : <Plate art={work.art} />;
}

/**
 * The body of a work's label: paragraphs, a Play button for playable works, notes,
 * links, and for catalogue works the list. With `onPlay` (the room) Play opens the
 * screening room; without it (the phone view) Play is a plain link to the game.
 */
export default function WorkDetails({ work, onPlay }: { work: Work; onPlay?: (work: Work) => void }) {
  const c = work.catalogueList;
  return (
    <>
      {work.label.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      {work.play && (
        <div className="play">
          {onPlay ? (
            <button type="button" className="play-btn" onClick={() => onPlay(work)}>
              ▶ Play
            </button>
          ) : (
            <a className="play-btn" href={work.play.src}>
              ▶ Play
            </a>
          )}
          {work.play.needs && <p className="small">{work.play.needs}</p>}
        </div>
      )}
      {work.notes && <p className="notes">{work.notes}</p>}
      {work.links?.map((l) => (
        <p key={l.href}>
          <a href={l.href} rel="noopener">
            {l.label} ↗
          </a>
        </p>
      ))}
      {c && (
        <>
          <h3>Featured</h3>
          <ul className="feat">
            {c.featured.map((m) => (
              <li key={m.catalogue}>
                <Plate art={m.art} />
                <b>{m.title}</b>
                <p>{m.line}</p>
                <a href={m.href} rel="noopener">
                  Mod portal ↗
                </a>
              </li>
            ))}
          </ul>
          <h3>Also in the collection</h3>
          <ul className="also">
            {c.also.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          {c.alsoNote && <p className="small">{c.alsoNote}</p>}
          {c.more && (
            <p>
              <a href={c.more.href} rel="noopener">
                {c.more.label} ↗
              </a>
            </p>
          )}
        </>
      )}
    </>
  );
}
