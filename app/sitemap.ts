import type { MetadataRoute } from "next";
import { publicLinks } from "@/lib/shares";
import * as traces from "@/lib/trace/store";

export const dynamic = "force-dynamic";

/** The landing page, the privacy page, and explanations their owners made public. Nothing private or unlisted. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
  const shared = await traces.publicTraces().catch(() => []);
  // Public lesson and collection links (never unlisted, revoked or expired ones).
  let links: ReturnType<typeof publicLinks> = [];
  try {
    links = publicLinks().filter((l) => l.resourceType !== "trace");
  } catch {
    // No database yet: nothing public to list.
  }
  return [
    { url: base + "/", changeFrequency: "weekly", priority: 1 },
    { url: base + "/demo", changeFrequency: "monthly", priority: 0.8 },
    { url: base + "/gallery", changeFrequency: "daily", priority: 0.8 },
    { url: base + "/privacy", changeFrequency: "yearly", priority: 0.2 },
    ...shared.map((s) => ({ url: base + "/s/" + s.token, lastModified: s.updatedAt, changeFrequency: "monthly" as const, priority: 0.6 })),
    ...links.map((l) => ({ url: base + (l.resourceType === "collection" ? "/c/" : "/l/") + l.token, lastModified: l.createdAt, changeFrequency: "monthly" as const, priority: 0.5 })),
  ];
}
