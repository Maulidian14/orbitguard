import { timingSafeEqual } from "crypto";
import { setFrozenOnChain } from "../../../../lib/stellar.js";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
function pinOk(request) {
  const expected = process.env.OWNER_PIN || "";
  const given = request.headers.get("x-owner-pin") || "";
  if (!expected || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}
export async function POST(request) {
  try {
    if (!pinOk(request)) return Response.json({ ok: false, error: "Owner PIN required on shared live demo to prevent unauthorized freeze — unauthenticated requests return HTTP 401" }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    if (typeof body.frozen !== "boolean") return Response.json({ ok: false, error: "body {frozen: boolean} required" }, { status: 400 });
    return Response.json({ ok: true, ...(await setFrozenOnChain(body.frozen)) });
  } catch (e) { return Response.json({ ok: false, error: e.message }, { status: 500 }); }
}
