// Integration test against a running OrbitGuard web server (real Stellar Testnet txs).
// Usage: BASE_URL=http://localhost:3000 npm run test:integration
const BASE = process.env.BASE_URL || "http://localhost:3000";
let pass = 0, fail = 0;
const check = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${extra ? ` — ${extra}` : ""}`);
  cond ? pass++ : fail++;
};

// 1. Unpaid request -> HTTP 402 with invoice payload
const unpaid = await fetch(`${BASE}/api/x402/weather`);
const bill = await unpaid.json();
check("x402 unpaid returns HTTP 402", unpaid.status === 402, `status=${unpaid.status}`);
check("402 payload has invoice/amount/merchant/contract",
  Boolean(bill.invoice_id && bill.amount_usdc === 0.1 && bill.merchant && bill.contract_id),
  bill.invoice_id);

// 2. Full simulation: 2 approved x402 + 3 blocked attacks, all with tx hashes
const sim = await fetch(`${BASE}/api/demo/simulate`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ all: true }),
});
const simBody = await sim.json();
check("simulate all ok", sim.ok && simBody.ok, simBody.error || "");
const byId = Object.fromEntries((simBody.results || []).map((r) => [r.scenario, r]));
check("weather APPROVED via 402 -> 200", byId.weather?.status === "APPROVED" && byId.weather?.http === "402 -> 200", byId.weather?.tx_hash);
check("research APPROVED via 402 -> 200", byId.research?.status === "APPROVED" && byId.research?.http === "402 -> 200", byId.research?.tx_hash);
check("unknown merchant BLOCKED MerchantNotAllowed", byId.unknown_merchant?.status === "BLOCKED" && byId.unknown_merchant?.reason === "MerchantNotAllowed", byId.unknown_merchant?.tx_hash);
check("drain BLOCKED ExceedsPerTx", byId.drain?.status === "BLOCKED" && byId.drain?.reason === "ExceedsPerTx", byId.drain?.tx_hash);
check("replay BLOCKED DuplicateInvoice", byId.replay?.status === "BLOCKED" && byId.replay?.reason === "DuplicateInvoice", byId.replay?.tx_hash);
check("every row has full tx hash + explorer link",
  (simBody.results || []).every((r) => /^[0-9a-f]{64}$/.test(r.tx_hash) && r.tx_url.includes(r.tx_hash)));
check("vault state returned", typeof simBody.vault?.balance === "number", `balance=${simBody.vault?.balance}`);

// 3. Paid retry with proof -> 200; wrong proof -> 402
const paid = await fetch(`${BASE}/api/x402/research`, {
  headers: { "X-Payment-Tx": byId.research.tx_hash, "X-Invoice-Id": byId.research.invoice_id },
});
check("x402 paid retry returns HTTP 200 + data", paid.status === 200 && Boolean((await paid.json()).data));
const forged = await fetch(`${BASE}/api/x402/research`, {
  headers: { "X-Payment-Tx": byId.drain.tx_hash, "X-Invoice-Id": byId.research.invoice_id },
});
check("x402 forged proof rejected with 402", forged.status === 402, `status=${forged.status}`);

console.log(`\n${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
