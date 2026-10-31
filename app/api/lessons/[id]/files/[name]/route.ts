import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { errorResponse, HttpError, loadLesson } from "@/lib/access";
import { FILE_NAME } from "@/lib/lesson";
import * as store from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; name: string }> };

const TYPES: Record<string, string> = { mp4: "video/mp4", png: "image/png", jpg: "image/jpeg" };

/**
 * A lesson's video, key frames and clips, for its owner, or for a holder of a
 * live share link (?share=<token>: a <video> element cannot send headers).
 * Only files the lesson itself lists are served, never other files in its
 * folder (attachments). Range requests are honoured so the player can seek;
 * ?download=1 asks the browser to save the file.
 */
export async function GET(req: Request, ctx: Ctx) {
  try {
    const { id, name } = await ctx.params;
    if (!FILE_NAME.test(name)) throw new HttpError("Not found.", 404);
    const { lesson } = await loadLesson(id, "read", new URL(req.url).searchParams.get("share"));
    const listed = new Set([
      lesson.video?.file,
      ...lesson.frames.map((f) => f.file),
      ...lesson.branches.map((b) => b.clip?.file),
    ]);
    if (!listed.has(name)) throw new HttpError("Not found.", 404);
    const info = await store.stat(id, name);
    if (!info) throw new HttpError("Not found.", 404);

    const ext = name.split(".").pop()!.toLowerCase();
    const headers = new Headers({
      "content-type": TYPES[ext] ?? "application/octet-stream",
      "accept-ranges": "bytes",
      "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff",
    });
    if (new URL(req.url).searchParams.has("download")) {
      const slug = (lesson.plan?.title ?? "slate-lesson").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
      headers.set("content-disposition", `attachment; filename="${slug || "slate"}.${ext}"`);
    }

    const size = info.size;
    const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
    const file = store.filePath(id, name);
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : size - Number(range[2]);
      let end = range[1] && range[2] ? Number(range[2]) : size - 1;
      start = Math.max(0, start);
      end = Math.min(size - 1, end);
      if (start > end || start >= size) {
        return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
      }
      headers.set("content-range", `bytes ${start}-${end}/${size}`);
      headers.set("content-length", String(end - start + 1));
      return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, { status: 206, headers });
    }
    headers.set("content-length", String(size));
    return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, { status: 200, headers });
  } catch (e) {
    return errorResponse(e);
  }
}
