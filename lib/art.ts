/**
 * Line-art plates for the works: small SVG drawings on a 100 x 100 canvas.
 * Each value is the inside of an <svg viewBox="0 0 100 100">.
 * Add a new plate here and reference its key from a work's `art` field.
 */

const C = {
  slate: "#4a5a66",
  ochre: "#c9a24a",
  rust: "#a2382a",
  sage: "#7d8b6a",
  steel: "#8c9298",
  ink: "#26231f",
  paper: "#efe9dc",
  yellow: "#e0b23a",
  plum: "#5b3a86",
};

const ART: Record<string, string> = {
  radar:`<rect width="100" height="100" fill="${C.slate}"/><g fill="none" stroke="${C.ochre}" stroke-width="1.4"><circle cx="50" cy="56" r="10"/><circle cx="50" cy="56" r="22"/><circle cx="50" cy="56" r="34"/></g><path d="M50 56 L82 34" stroke="${C.paper}" stroke-width="2"/><circle cx="50" cy="56" r="3" fill="${C.paper}"/>`,
  burst:`<rect width="100" height="100" fill="${C.paper}"/><rect x="10" y="58" width="28" height="22" fill="${C.ink}"/><rect x="30" y="62" width="22" height="7" fill="${C.ink}"/>${[[62,40],[70,58],[78,30],[86,48],[74,72],[90,64],[64,24]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3.2" fill="${C.rust}"/>`).join("")}`,
  bolt:`<rect width="100" height="100" fill="${C.ink}"/><path d="M58 8 L36 52 L52 52 L40 92 L70 42 L54 42 L66 8 Z" fill="${C.yellow}"/>`,
  cycle:`<rect width="100" height="100" fill="${C.sage}"/>${[0,1,2,3].map(i=>`<rect x="${14+i*19}" y="42" width="14" height="14" fill="${i===2?C.paper:"none"}" stroke="${C.paper}" stroke-width="1.5"/>`).join("")}<path d="M20 70 H82" stroke="${C.paper}" stroke-width="1.5" stroke-dasharray="3 4"/>`,
  stack:`<rect width="100" height="100" fill="${C.ochre}"/>${[0,1,2,3].map(i=>`<rect x="30" y="${66-i*13}" width="40" height="10" fill="${i%2?C.paper:C.ink}"/>`).join("")}<path d="M10 80 H90" stroke="${C.ink}" stroke-width="2"/>`,
  map:`<rect width="100" height="100" fill="${C.paper}"/><g stroke="${C.steel}" stroke-width=".6">${[20,40,60,80].map(v=>`<path d="M${v} 0 V100 M0 ${v} H100"/>`).join("")}</g><circle cx="50" cy="50" r="28" fill="${C.slate}" fill-opacity=".25" stroke="${C.slate}"/><circle cx="50" cy="50" r="3" fill="${C.rust}"/>`,
  rails:`<rect width="100" height="100" fill="${C.steel}"/>${[...Array(9)].map((_,i)=>`<rect x="${8+i*10}" y="44" width="4" height="22" fill="${C.ink}" opacity=".5"/>`).join("")}<path d="M0 48 H100 M0 62 H100" stroke="${C.paper}" stroke-width="2"/><circle cx="50" cy="55" r="16" fill="none" stroke="${C.ochre}" stroke-width="1.5"/>`,
  loop:`<rect width="100" height="100" fill="${C.rust}"/><path d="M10 74 H90" stroke="${C.paper}" stroke-width="2"/><path d="M22 74 C22 30, 64 18, 72 48" fill="none" stroke="${C.paper}" stroke-width="2"/><circle cx="72" cy="48" r="4" fill="${C.paper}"/>`,
  taxi:`<rect width="100" height="100" fill="${C.yellow}"/><rect x="22" y="40" width="56" height="26" rx="4" fill="${C.ink}"/><rect x="30" y="46" width="14" height="9" fill="${C.paper}"/><circle cx="36" cy="70" r="6" fill="${C.ink}"/><circle cx="64" cy="70" r="6" fill="${C.ink}"/><path d="M10 77 H90" stroke="${C.ink}" stroke-width="2"/>`,
  cart:`<rect width="100" height="100" fill="#f3e9ef"/>${["#f2b8c6","#f7d9a6","#c9e4c5","#b8d8f2","#d7c4ef"].map((c,i)=>`<rect x="0" y="${20+i*12}" width="100" height="12" fill="${c}"/>`).join("")}<rect x="30" y="44" width="40" height="16" rx="5" fill="${C.ink}"/><circle cx="38" cy="64" r="5" fill="${C.ink}"/><circle cx="62" cy="64" r="5" fill="${C.ink}"/>`,
};

ART.weplay=`<rect width="100" height="100" fill="${C.paper}"/><g transform="translate(50 47)" fill="none" stroke="${C.ink}" stroke-width="2">${[...Array(8)].map((_,i)=>`<rect x="-5" y="-33" width="10" height="10" transform="rotate(${i*45})"/>`).join("")}<circle r="24"/><circle r="9" fill="${C.rust}" stroke="none"/></g><text x="50" y="92" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="9" letter-spacing="2" fill="${C.ink}">WEPLAY</text>`;
ART.planets=`<rect width="100" height="100" fill="${C.slate}"/><circle cx="46" cy="54" r="20" fill="${C.ochre}"/><ellipse cx="46" cy="54" rx="34" ry="8" fill="none" stroke="${C.paper}" stroke-width="1.5" transform="rotate(-18 46 54)"/><circle cx="80" cy="22" r="5" fill="${C.paper}"/><circle cx="18" cy="84" r="3" fill="${C.paper}"/>`;
ART.cube=`<rect width="100" height="100" fill="${C.sage}"/><g fill="none" stroke="${C.paper}" stroke-width="1.8" stroke-linejoin="round"><path d="M50 22 L78 36 L78 66 L50 80 L22 66 L22 36 Z"/><path d="M22 36 L50 50 L78 36 M50 50 V80"/></g>`;

ART.arena=`<rect width="100" height="100" fill="${C.slate}"/><path d="M50 20 L90 50 L50 80 L10 50 Z" fill="${C.paper}" stroke="${C.ink}" stroke-width="1.6" stroke-linejoin="round"/><g stroke="${C.ink}" stroke-width="1.8" stroke-linecap="round"><path d="M33 40 L40 36"/><path d="M62 62 L69 58"/><path d="M60 34 L64 40"/></g><circle cx="70" cy="46" r="4.5" fill="none" stroke="${C.ink}" stroke-width="1.2"/><circle cx="27" cy="55" r="3.6" fill="${C.plum}"/><circle cx="23.6" cy="53" r="1.5" fill="${C.plum}"/><circle cx="30.4" cy="53" r="1.5" fill="${C.plum}"/><ellipse cx="57" cy="55" rx="3.2" ry="1.7" fill="none" stroke="${C.yellow}" stroke-width="1.5"/><path d="M41 61 L48 53 L50 63 Z" fill="${C.rust}"/>${[[51.5,48.5],[55,45],[58.5,41.5]].map(([x,y])=>`<rect x="${x}" y="${y}" width="1.8" height="1.8" fill="${C.sage}"/>`).join("")}`;

ART.beams=`<rect width="100" height="100" fill="${C.ink}"/><path d="M12 62 C30 50, 40 74, 58 58 S80 40, 88 44" fill="none" stroke="${C.rust}" stroke-width="7" stroke-linecap="round" opacity=".55"/><path d="M12 62 C30 50, 40 74, 58 58 S80 40, 88 44" fill="none" stroke="${C.paper}" stroke-width="1.6" stroke-linecap="round"/><path d="M12 30 ${[...Array(12)].map((_,i)=>`Q${16+i*6} ${i%2?22:38} ${19+i*6} 30`).join(" ")}" fill="none" stroke="${C.sage}" stroke-width="1.3"/><path d="M12 30 H86" stroke="${C.paper}" stroke-width=".9"/><circle cx="88" cy="44" r="4" fill="${C.ochre}"/>${[[94,36],[95,50],[86,34]].map(([x,y])=>`<path d="M88 44 L${x} ${y}" stroke="${C.ochre}" stroke-width="1"/>`).join("")}<path d="M12 84 H86" stroke="${C.plum}" stroke-width="5" stroke-linecap="round" opacity=".8"/><path d="M12 84 H86" stroke="#000" stroke-width="2.2" stroke-linecap="round"/>`;

ART.shatter=`<rect width="100" height="100" fill="${C.paper}"/><g stroke="${C.ink}" stroke-width="1.5" stroke-linejoin="round"><path d="M28 34 L46 24 L50 44 L32 52 Z" fill="#fdfcf9"/><path d="M46 24 L53 28 L56 46 L50 44 Z" fill="${C.rust}"/><path d="M60 30 L78 38 L74 60 L62 54 Z" fill="#fdfcf9"/><path d="M60 30 L62 54 L57 51 L56 34 Z" fill="${C.rust}"/><path d="M30 60 L52 57 L64 66 L46 80 L28 72 Z" fill="#fdfcf9"/><path d="M30 60 L52 57 L51 53 L32 56 Z" fill="${C.rust}"/><path d="M82 20 L88 24 L83 28 Z" fill="${C.rust}"/><path d="M16 42 L22 40 L20 46 Z" fill="#fdfcf9"/><path d="M78 70 L84 72 L80 76 Z" fill="${C.rust}"/><path d="M70 14 L73 17 L69 18 Z" fill="#fdfcf9"/></g><path d="M10 88 H90" stroke="${C.ink}" stroke-width="1.5"/>`;

export { ART };

/** Full SVG markup for a plate, for places that inject it as HTML */
export function artSvg(key: string, attrs = ""): string {
  return `<svg viewBox="0 0 100 100" aria-hidden="true" ${attrs}>${ART[key] ?? ""}</svg>`;
}

ART.ember=`<rect width="100" height="100" fill="${C.ink}"/><path d="M50 12 C58 26 70 30 68 46 C74 40 74 34 73 30 C82 42 82 58 72 66 L28 66 C18 58 18 42 27 30 C26 36 28 42 32 46 C30 32 42 26 50 12 Z" fill="${C.rust}"/><path d="M50 30 C55 40 62 44 60 54 L40 54 C38 44 45 40 50 30 Z" fill="${C.yellow}"/><circle cx="50" cy="64" r="15" fill="#3a332d" stroke="${C.paper}" stroke-width="1.4"/><path d="M42 58 L47 63 L45 69 M53 57 L55 64 L60 66 M49 72 L54 70" fill="none" stroke="${C.ochre}" stroke-width="1.3" stroke-linecap="round"/><path d="M30 88 H70" stroke="${C.paper}" stroke-width="1.5"/><path d="M44 82 Q50 86 56 82" fill="none" stroke="${C.paper}" stroke-width="1.2"/>`;
