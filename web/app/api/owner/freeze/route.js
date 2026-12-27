import { setFrozenOnChain } from "../../../../lib/stellar.js";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    if (typeof body.frozen !== "boolean") return Response.json({ ok: false, error: "body {frozen: boolean} required" }, { status: 400 });
    return Response.json({ ok: true, ...(await setFrozenOnChain(body.frozen)) });
  } catch (e) { return Response.json({ ok: false, error: e.message }, { status: 500 }); }
}
