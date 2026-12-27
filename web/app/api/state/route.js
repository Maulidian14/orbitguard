import { getVaultState } from "../../../lib/stellar.js";
export const dynamic = "force-dynamic";
export async function GET() {
  try { return Response.json({ ok: true, vault: await getVaultState() }); }
  catch (e) { return Response.json({ ok: false, error: e.message }, { status: 500 }); }
}
