import { PORTAL_USER } from "@/lib/museum";

/**
 * Structured data (schema.org JSON-LD) telling search engines who Keith B. Smith is and that this
 * site is his: a Person, and the WebSite he made. Nothing is tracked; it's a block of text in the page.
 * On the home page and the About page. To add a profile (LinkedIn, Bluesky...), put its address in
 * SAME_AS: search engines use those links to tie the profiles to this site.
 */
const SITE = "https://keithbsmith.com";

const SAME_AS = ["https://github.com/afewvowels", PORTAL_USER];

const DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Person",
      "@id": `${SITE}/#keith`,
      name: "Keith B. Smith",
      url: SITE,
      description:
        "Keith B. Smith makes trained AI agents, Factorio mods, 3D work, browser games and websites, shown in a small online museum.",
      sameAs: SAME_AS,
      alumniOf: [
        { "@type": "CollegeOrUniversity", name: "Colgate University" },
        { "@type": "CollegeOrUniversity", name: "Youngstown State University" },
      ],
      knowsAbout: ["Reinforcement learning", "3D animation", "Web development", "Game modding", "Video art"],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE}/#site`,
      name: "Keith B. Smith",
      url: SITE,
      author: { "@id": `${SITE}/#keith` },
    },
  ],
};

export default function PersonJsonLd() {
  return (
    <script
      type="application/ld+json"
      /* "<" escaped so the JSON can never close the script tag early */
      dangerouslySetInnerHTML={{ __html: JSON.stringify(DATA).replace(/</g, "\\u003c") }}
    />
  );
}
