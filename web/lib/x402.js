import { GUARD_ID, MOCK_ID, MERCHANT, verifyPaymentTx, explorerTx } from "./stellar.js";

export const SERVICES = {
  weather: {
    price_usdc: 0.10,
    merchant: MERCHANT,
    data: () => ({ city: "Pemalang, Indonesia", condition: "Partly cloudy", temperature_c: 29, humidity_pct: 78, source: "OrbitGuard demo weather API" }),
  },
  research: {
    price_usdc: 0.50,
    merchant: MERCHANT,
    data: () => ({
      topic: "AI agent payments on Stellar",
      summary: "Soroban policy vaults let an owner cap an agent's spend per transaction and per day, allowlist merchants, block invoice replay, and freeze the vault instantly — every blocked attempt still leaves an auditable on-chain event.",
      source: "OrbitGuard demo research API",
    }),
  },
};

export function newInvoiceId(service) {
  return `${service}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function paymentRequiredBody(service, invoiceId) {
  const svc = SERVICES[service];
  return {
    error: "Payment Required",
    protocol: "x402",
    invoice_id: invoiceId,
    amount: svc.price_usdc,
    amount_usdc: svc.price_usdc,
    asset: "USDC",
    asset_contract_id: MOCK_ID,
    merchant: svc.merchant,
    contract_id: GUARD_ID,
    network: "stellar-testnet",
    instructions: "Call OrbitGuard.pay(merchant, amount, invoice_id) as the agent, then retry with header X-Payment-Tx: <tx_hash> and X-Invoice-Id: <invoice_id>.",
  };
}

// Returns a Response: 402 without proof, 200 with a verified PaymentApproved event.
export async function handlePaidService(request, service) {
  const svc = SERVICES[service];
  const txHash = request.headers.get("x-payment-tx");
  const invoiceId = request.headers.get("x-invoice-id") || new URL(request.url).searchParams.get("invoice_id");
  if (!txHash || !invoiceId) {
    const invoice = invoiceId || newInvoiceId(service);
    return Response.json(paymentRequiredBody(service, invoice), {
      status: 402,
      headers: { "X-Invoice-Id": invoice, "X-Payment-Amount": String(svc.price_usdc), "X-Payment-Asset": "USDC" },
    });
  }
  const verdict = await verifyPaymentTx(txHash, { invoiceId, merchant: svc.merchant, amountUsdc: svc.price_usdc });
  if (!verdict.ok) {
    return Response.json({ error: "Payment verification failed", detail: verdict.error, invoice_id: invoiceId, tx_hash: txHash, tx_url: explorerTx(txHash) }, { status: 402 });
  }
  return Response.json({
    ok: true, service, invoice_id: invoiceId, amount_usdc: svc.price_usdc,
    tx_hash: txHash, tx_url: explorerTx(txHash), data: svc.data(),
  }, { status: 200 });
}
