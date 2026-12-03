import { GALLERIES, worksIn } from "@/lib/museum";

/** The museum map: one rectangle per gallery, from each gallery's `plan` in lib/museum.ts */
export default function FloorPlan({
  current,
  onSelect,
}: {
  current: number;
  onSelect: (index: number) => void;
}) {
  return (
    <svg className="plan" viewBox="0 0 600 300" role="group" aria-label="Galleries">
      <rect className="plan-walls" x="8" y="8" width="584" height="284" />
      {GALLERIES.map((g, i) => {
        const r = g.plan, here = i === current, n = worksIn(g).length;
        return (
          <g
            key={g.slug}
            className={here ? "rm cur" : "rm"}
            tabIndex={0}
            role="button"
            aria-label={`Gallery ${g.number}, ${g.name}${here ? ", you are here" : ""}`}
            onClick={() => onSelect(i)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(i);
              }
            }}
          >
            <rect x={r.x} y={r.y} width={r.w} height={r.h} />
            <text className="n" x={r.x + 16} y={r.y + 26}>
              GALLERY {g.number}
            </text>
            <text className="t" x={r.x + 16} y={r.y + 50}>
              {g.name}
            </text>
            <text className="s" x={r.x + 16} y={r.y + r.h - 16}>
              {here ? "You are here" : n ? `${n} work${n > 1 ? "s" : ""}` : "In preparation"}
            </text>
            {here && <circle className="dot" cx={r.x + r.w - 20} cy={r.y + 22} r={5} />}
          </g>
        );
      })}
    </svg>
  );
}
