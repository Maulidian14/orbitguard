import { handlePaidService } from "../../../../lib/x402.js";
export const dynamic = "force-dynamic";
export async function GET(request) { return handlePaidService(request, "research"); }
