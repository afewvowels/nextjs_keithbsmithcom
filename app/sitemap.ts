import type { MetadataRoute } from "next";
import { ENTRANCE, GALLERIES, archiveHref, galleryHref } from "@/lib/museum";

const SITE = "https://keithbsmith.com";

/**
 * /sitemap.xml: every gallery and its archive, then the About page, built from GALLERIES in lib/museum.ts, so a new
 * gallery is listed as soon as it is added. The entrance gallery is listed once, as the home
 * page (its /galleries/ address points search engines there as the canonical one).
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = GALLERIES.flatMap((g) => [
    {
      url: SITE + (g === ENTRANCE ? "" : galleryHref(g)),
      changeFrequency: "weekly" as const,
      priority: g === ENTRANCE ? 1 : 0.8,
    },
    { url: SITE + archiveHref(g), changeFrequency: "monthly" as const, priority: 0.5 },
  ]);
  return [...pages, { url: SITE + "/about", changeFrequency: "monthly" as const, priority: 0.6 }];
}
