import { HttpError, principal } from "@/lib/access";
import * as traces from "@/lib/trace/store";

/** The trace, if it belongs to the caller. Unknown and someone else's both answer 404. */
export async function ownTrace(id: string) {
  const p = await principal();
  let t: traces.TraceRecord;
  try {
    t = await traces.read(id);
  } catch (e) {
    if (e instanceof traces.TraceNotFound) throw new HttpError("Trace not found.", 404);
    throw e;
  }
  if (!p.ownerIds.includes(t.owner)) throw new HttpError("Trace not found.", 404);
  return { t, owner: p.ownerId, principal: p };
}
