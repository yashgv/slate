/**
 * The public gallery and remix: only public, live links are listed; search and
 * domain filters; a remix is a new lesson owned by the remixer with the
 * storyboard and video copied (never the code) and credit to its source.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "slate-gallery-"));

const store = await import("@/lib/store");
const shares = await import("@/lib/shares");
const gallery = await import("@/lib/gallery");
const { lessonFromLab, remixLesson } = await import("@/lib/lessons");
const { labById } = await import("@/lib/labs");
const { RenderOptions } = await import("@/lib/schema");

const AUTHOR = "owner_aaaaaaaaaaaaaaaaaaaaaaaa";
const VIEWER = "owner_vvvvvvvvvvvvvvvvvvvvvvvv";
const options = RenderOptions.parse({});

async function withVideo(id: string) {
  fs.writeFileSync(store.filePath(id, "lesson.mp4"), "not really a video");
  fs.writeFileSync(store.filePath(id, "frame-1.jpg"), "not really a frame");
  return store.update(id, (l) => ({
    ...l,
    status: "ready",
    code: "class Scene1: pass",
    video: { file: "lesson.mp4", bytes: 18, duration: 31 },
    frames: [{ scene: "Scene1", file: "frame-1.jpg" }],
    segments: [{ scene: "Scene1", start: 0, duration: 31 }],
  }));
}

let descentId = "";
let sortingId = "";
let publicLink: ReturnType<typeof shares.createShare>;
let unlistedLink: ReturnType<typeof shares.createShare>;

beforeAll(async () => {
  descentId = (await lessonFromLab(AUTHOR, labById("descent")!, options)).id;
  sortingId = (await lessonFromLab(AUTHOR, labById("sorting")!, options)).id;
  await withVideo(descentId);
  publicLink = shares.createShare(AUTHOR, { type: "lesson", id: descentId }, { mode: "public" });
  unlistedLink = shares.createShare(AUTHOR, { type: "lesson", id: sortingId }, { mode: "unlisted" });
});

describe("listing", () => {
  it("lists public lessons only, through their share token", async () => {
    const items = await gallery.listGallery();
    expect(items.map((i) => i.token)).toEqual([publicLink.token]);
    const [card] = items;
    expect(card.lessonId).toBe(descentId);
    expect(card.hasVideo).toBe(true);
    expect(card.duration).toBe(31);
    expect(card.thumb).toBe("frame-1.jpg");
    expect(card).not.toHaveProperty("code");
    expect(card).not.toHaveProperty("owner");
  });

  it("searches titles and storyboards, ignoring filler words and plural forms", async () => {
    const title = (await gallery.listGallery())[0].title;
    expect((await gallery.listGallery({ q: "explain " + title.toLowerCase() })).length).toBe(1);
    expect((await gallery.listGallery({ q: "photosynthesis chlorophyll" })).length).toBe(0);
  });

  it("files lab lessons under their lab's domain", async () => {
    const riemann = await lessonFromLab(AUTHOR, labById("riemann")!, options);
    const link = shares.createShare(AUTHOR, { type: "lesson", id: riemann.id }, { mode: "public" });
    const card = (await gallery.listGallery()).find((i) => i.token === link.token)!;
    expect(card.domain).toBe("mathematics");
    shares.revokeShare(link.id, [AUTHOR]);
  });

  it("filters by domain", async () => {
    const [card] = await gallery.listGallery();
    expect((await gallery.listGallery({ domain: card.domain })).length).toBe(1);
    const other = card.domain === "physics" ? "data" : "physics";
    expect((await gallery.listGallery({ domain: other })).length).toBe(0);
    expect(await gallery.galleryDomains()).toEqual([{ id: card.domain, name: card.domainName, count: 1 }]);
  });

  it("drops a lesson the moment its public link is revoked", async () => {
    const extra = shares.createShare(AUTHOR, { type: "lesson", id: sortingId }, { mode: "public" });
    expect((await gallery.listGallery()).length).toBe(2);
    shares.revokeShare(extra.id, [AUTHOR]);
    expect((await gallery.listGallery()).map((i) => i.token)).toEqual([publicLink.token]);
  });
});

describe("remix", () => {
  it("copies the storyboard and video into a new lesson owned by the remixer, never the code", async () => {
    const source = await store.read(descentId);
    const remix = await remixLesson(VIEWER, source, publicLink);
    expect(remix.id).not.toBe(source.id);
    expect(remix.owner).toBe(VIEWER);
    expect(remix.plan).toEqual(source.plan);
    expect(remix.code).toBeNull();
    expect(remix.status).toBe("ready");
    expect(remix.stale).toBe(false);
    expect(remix.video?.file).toBe("lesson.mp4");
    expect(fs.readFileSync(store.filePath(remix.id, "lesson.mp4"), "utf8")).toBe("not really a video");
    expect(remix.remixOf).toEqual({ token: publicLink.token, title: source.plan!.title });
    // The source is untouched.
    expect((await store.read(descentId)).owner).toBe(AUTHOR);

    gallery.recordRemix(remix.id, source.id, publicLink, VIEWER);
    gallery.recordRemix(remix.id, source.id, publicLink, VIEWER); // idempotent
    expect((await gallery.listGallery())[0].remixes).toBe(1);
  });

  it("a lesson with no video yet is remixed as an editable storyboard", async () => {
    const remix = await remixLesson(VIEWER, await store.read(sortingId), unlistedLink);
    expect(remix.status).toBe("planned");
    expect(remix.video).toBeNull();
    expect(remix.plan?.scenes.length).toBeGreaterThan(0);
  });
});
