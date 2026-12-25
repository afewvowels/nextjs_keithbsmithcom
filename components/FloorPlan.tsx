import Link from "next/link";
import type { KeyboardEvent } from "react";
import { GALLERIES, archivedIn, worksIn } from "@/lib/museum";

/** Where the visitor is: a gallery, or that gallery's archive */
export type Here = { index: number; archive: boolean };

const ARCHIVE_H = 40;

/**
 * The museum map: each gallery from its `plan` in lib/museum.ts, with its archive attached
 * behind it (the strip along the top, through the gallery's back door), and the office along
 * the bottom: the About page, with the contact form.
 */
export default function FloorPlan({
  current,
  onSelect,
}: {
  current: Here;
  onSelect: (index: number, archive: boolean) => void;
}) {
  const room = (i: number, archive: boolean) => ({
    tabIndex: 0,
    role: "button",
    onClick: () => onSelect(i, archive),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onSelect(i, archive);
      }
    },
  });

  return (
    <svg className="plan" viewBox="0 0 600 392" role="group" aria-label="Galleries, their archives, and the office">
      <rect className="plan-walls" x="8" y="8" width="584" height="376" />
      {GALLERIES.map((g, i) => {
        const r = g.plan, n = worksIn(g).length, stored = archivedIn(g).length;
        const y = r.y + ARCHIVE_H, h = r.h - ARCHIVE_H;
        const inGallery = current.index === i && !current.archive, inArchive = current.index === i && current.archive;
        return (
          <g key={g.slug}>
            <g
              className={inArchive ? "rm arc cur" : "rm arc"}
              aria-label={`Archive of Gallery ${g.number} (${g.name})${inArchive ? ", you are here" : ""}`}
              {...room(i, true)}
            >
              <rect x={r.x + 40} y={r.y} width={r.w - 80} height={ARCHIVE_H} />
              <text className="t" x={r.x + 56} y={r.y + 25}>
                Archive{stored ? ` · ${stored} archived` : ""}
              </text>
              {inArchive && <circle className="dot" cx={r.x + r.w - 56} cy={r.y + 20} r={5} />}
            </g>
            <g
              className={inGallery ? "rm cur" : "rm"}
              aria-label={`Gallery ${g.number}, ${g.name}${inGallery ? ", you are here" : ""}`}
              {...room(i, false)}
            >
              <rect x={r.x} y={y} width={r.w} height={h} />
              <text className="n" x={r.x + 16} y={y + 24}>
                GALLERY {g.number}
              </text>
              <text className="t" x={r.x + 16} y={y + 46}>
                {g.name}
              </text>
              <text className="s" x={r.x + 16} y={y + h - 14}>
                {inGallery ? "You are here" : n ? `${n} work${n > 1 ? "s" : ""} on view` : "In preparation"}
              </text>
              {inGallery && <circle className="dot" cx={r.x + r.w - 20} cy={y + 22} r={5} />}
            </g>
            {/* the back door between them */}
            <path className="plan-door" d={`M${r.x + r.w / 2 - 14} ${y} H${r.x + r.w / 2 + 14}`} />
          </g>
        );
      })}
      {/* the office: who made all this, and how to reach him */}
      <Link href="/about" className="rm office" aria-label="The office: about Keith B. Smith, and contact">
        <rect x="20" y="322" width="560" height="50" />
        <text className="n" x="36" y="342">
          THE OFFICE
        </text>
        <text className="t" x="36" y="362">
          About &amp; contact
        </text>
        <text className="s" x="564" y="352" textAnchor="end">
          Who made all this, and how to reach him
        </text>
      </Link>
    </svg>
  );
}
