import type { MetadataRoute } from "next";

/** Crawl the public face only: no dashboards, private traces, lessons, embeds or APIs. */
export default function robots(): MetadataRoute.Robots {
  const base = (process.env.SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
  return {
    rules: [{ userAgent: "*", allow: ["/", "/s/", "/privacy"], disallow: ["/app", "/trace/", "/lesson/", "/embed/", "/join", "/board/", "/api/"] }],
    sitemap: base + "/sitemap.xml",
  };
}
