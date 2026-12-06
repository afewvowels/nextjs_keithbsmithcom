import type { MetadataRoute } from "next";

/** /robots.txt: the whole site may be crawled; points crawlers at the sitemap */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: "https://keithbsmith.com/sitemap.xml",
    host: "https://keithbsmith.com",
  };
}
