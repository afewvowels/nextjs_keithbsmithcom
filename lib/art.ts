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

ART.chameleon=`<rect width="100" height="100" fill="${C.paper}"/><rect x="12" y="12" width="16" height="16" fill="${C.sage}" stroke="${C.ink}" stroke-width="1.2"/><path d="M6 74 C30 69, 60 77, 94 69" fill="none" stroke="${C.ink}" stroke-width="2.2" stroke-linecap="round"/><path d="M80 72 L88 62" stroke="${C.ink}" stroke-width="1.6" stroke-linecap="round"/><path d="M27 56 C29 40, 43 31, 57 34 C65 36, 70 42, 72 49 C64 58, 44 62, 27 56 Z" fill="${C.sage}"/><g fill="none" stroke-width="3.2" stroke-linecap="round"><path d="M40 40 C42 47, 42 53, 40 58" stroke="${C.ochre}"/><path d="M50 37 C52 45, 52 51, 50 57" stroke="${C.rust}"/><path d="M60 39 C62 45, 62 51, 60 56" stroke="${C.plum}"/></g><g stroke="${C.ink}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><path d="M27 56 C29 40, 43 31, 57 34 C65 36, 70 42, 72 49 C64 58, 44 62, 27 56 Z" fill="none"/><path d="M65 39 L72 28 L87 45 L81 51 L72 49 Z" fill="${C.sage}"/><path d="M75 48.5 L87 45" fill="none"/><path d="M38 59 L34 71 M31 71 L36 71 M62 56 L67 70 M64 70 L69 70" fill="none"/><path d="M27 56 C19 58, 15 66, 19 72 C22 77, 29 77, 31 72 C32 68, 27 66, 25 69 C24 71, 26 73, 28 72" fill="none"/><circle cx="74" cy="42" r="3.6" fill="#fdfcf9"/></g><circle cx="74.8" cy="42" r="1.4" fill="${C.ink}"/>`;

ART.cubeguy=`<rect width="100" height="100" fill="${C.paper}"/><path d="M6 74 H94" stroke="${C.ink}" stroke-width="1.5"/><ellipse cx="75" cy="74" rx="18" ry="5" fill="${C.ochre}" stroke="${C.ink}" stroke-width="1.4"/><ellipse cx="75" cy="74" rx="10" ry="2.8" fill="#8a5a1a" opacity=".55"/><ellipse cx="75" cy="74" rx="4" ry="1.1" fill="${C.ochre}"/><g stroke="${C.ink}" stroke-width="1.6" stroke-linejoin="round"><path d="M14 48 L36 48 L36 74 L14 74 Z" fill="#7fcb3a"/><path d="M14 48 L22 41 L44 41 L36 48 Z" fill="#9bdc5a"/><path d="M36 48 L44 41 L44 67 L36 74 Z" fill="#5f9e2a"/></g><path d="M19 58 H31 M23 63 H27" stroke="${C.ink}" stroke-width="1.6" stroke-linecap="round"/><circle cx="55" cy="68.5" r="5.5" fill="${C.rust}" stroke="${C.ink}" stroke-width="1.3"/><path d="M55 63 V74 M49.5 68.5 H60.5" stroke="#6e1f16" stroke-width=".9"/><g stroke="${C.steel}" stroke-width="1.2" stroke-linecap="round"><path d="M48 60 H41"/><path d="M48 64 H43"/></g>`;

export { ART };

/** Full SVG markup for a plate, for places that inject it as HTML */
export function artSvg(key: string, attrs = ""): string {
  return `<svg viewBox="0 0 100 100" aria-hidden="true" ${attrs}>${ART[key] ?? ""}</svg>`;
}

ART.ember=`<rect width="100" height="100" fill="${C.ink}"/><path d="M50 12 C58 26 70 30 68 46 C74 40 74 34 73 30 C82 42 82 58 72 66 L28 66 C18 58 18 42 27 30 C26 36 28 42 32 46 C30 32 42 26 50 12 Z" fill="${C.rust}"/><path d="M50 30 C55 40 62 44 60 54 L40 54 C38 44 45 40 50 30 Z" fill="${C.yellow}"/><circle cx="50" cy="64" r="15" fill="#3a332d" stroke="${C.paper}" stroke-width="1.4"/><path d="M42 58 L47 63 L45 69 M53 57 L55 64 L60 66 M49 72 L54 70" fill="none" stroke="${C.ochre}" stroke-width="1.3" stroke-linecap="round"/><path d="M30 88 H70" stroke="${C.paper}" stroke-width="1.5"/><path d="M44 82 Q50 86 56 82" fill="none" stroke="${C.paper}" stroke-width="1.2"/>`;

ART.swell=`<rect width="100" height="100" fill="${C.paper}"/><circle cx="74" cy="24" r="8" fill="${C.ochre}"/><path d="M14 46 Q24 34 34 44 T54 44 T74 42 T86 40 V84 H14 Z" fill="${C.slate}" stroke="${C.ink}" stroke-width="1.5" stroke-linejoin="round"/><path d="M14 46 Q24 34 34 44 T54 44 T74 42 T86 40" fill="none" stroke="#fdfcf9" stroke-width="1.2" stroke-linecap="round" transform="translate(0 2.5)" opacity=".8"/><g fill="none" stroke="${C.steel}" stroke-width="1" stroke-linecap="round"><path d="M22 60 Q30 56 38 60 T54 60"/><path d="M48 72 Q56 68 64 72 T80 72"/></g><path d="M10 88 H90" stroke="${C.ink}" stroke-width="1.5"/>`;
