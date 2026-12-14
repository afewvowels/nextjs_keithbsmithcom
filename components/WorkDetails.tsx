import { ART } from "@/lib/art";
import { sourceLinks, type Work } from "@/lib/museum";
import PlayButton from "./PlayButton";
import ClampText from "./ClampText";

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
 * links, links to its code on GitHub, and for catalogue works the list. With `clamp` (the phone
 * and list views) the label's paragraphs fold to a few lines with a Read more button. Play opens the screening room
 * (components/Theatre.tsx) in the room and on phones alike.
 */
export default function WorkDetails({ work, clamp = false }: { work: Work; clamp?: boolean }) {
  const c = work.catalogueList;
  const label = work.label.map((p, i) => <p key={i}>{p}</p>);
  return (
    <>
      {/* in the phone and list views the label folds to a few lines, with "Read more" */}
      {clamp ? <ClampText>{label}</ClampText> : label}
      {work.play && (
        <div className="play">
          <PlayButton play={work.play} />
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
      {sourceLinks(work).length > 0 && (
        <p className="source">
          {/* one link reads "Code on GitHub"; a trained agent's two are labelled after it */}
          {sourceLinks(work).length > 1 && <span>Code on GitHub: </span>}
          {sourceLinks(work).map((l, i) => (
            <span key={l.href}>
              {i > 0 && " · "}
              <a href={l.href} rel="noopener">
                {l.label} ↗
              </a>
            </span>
          ))}
        </p>
      )}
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
