import * as StellarSdk from "@stellar/stellar-sdk";

export const RPC_URL = process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
export const GUARD_ID = process.env.ORBITGUARD_CONTRACT_ID || "CB5JL35MVOOQQM66WZG5MBLGNNYXYLHN3JSCPFIOW3VXTMPBIVQLZEFF";
export const MOCK_ID = process.env.MOCK_USDC_CONTRACT_ID || "CCFB5GD42BBHU3BAFTAC6HUSF3WAW6P57E232VAEE6KMGLINMSZHCY67";
export const MERCHANT = process.env.MERCHANT_ADDRESS || "GC6JFR5DTZFE7QWSK2ONZ4AWLDVBJH5FZF67KGTOORZSTXFWKSOFKAGY";
export const ATTACKER = process.env.ATTACKER_ADDRESS || "GDJZBYBTDNAGSJUBDKYX2FEIIJULPUTOXY34N7TSS2N3IUJVUZYCPO3A";
export const DECIMALS = 7;
export const toUnits = (usdc) => BigInt(Math.round(Number(usdc) * 10 ** DECIMALS));
export const fromUnits = (units) => Number(BigInt(units)) / 10 ** DECIMALS;
export const explorerTx = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
export const explorerContract = (id) => `https://stellar.expert/explorer/testnet/contract/${id}`;

const server = () => new StellarSdk.rpc.Server(RPC_URL);
const { Contract, TransactionBuilder, Networks, BASE_FEE, Address, nativeToScVal, scValToNative, Keypair } = StellarSdk;

function keypair(envName) {
  const secret = process.env[envName];
  if (!secret) throw new Error(`${envName} is not configured on the server`);
  return Keypair.fromSecret(secret);
}
export const agentPublicKey = () => process.env.AGENT_SECRET_KEY ? keypair("AGENT_SECRET_KEY").publicKey() : null;

async function simulate(sourcePublicKey, contractId, method, args = []) {
  const srv = server();
  const account = await srv.getAccount(sourcePublicKey);
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30).build();
  const sim = await srv.simulateTransaction(tx);
  if (sim.error) throw new Error(`simulate ${method}: ${sim.error}`);
  return scValToNative(sim.result.retval);
}

export async function getVaultState() {
  const reader = agentPublicKey() || MERCHANT;
  const [state, balance] = await Promise.all([
    simulate(reader, GUARD_ID, "get_state"),
    simulate(reader, MOCK_ID, "balance", [new Address(GUARD_ID).toScVal()]),
  ]);
  // Total blocked ($ saved) from on-chain PaymentBlocked events (RPC retention window).
  let blockedTotal = 0, blockedCount = 0;
  try {
    const srv = server();
    const latest = await srv.getLatestLedger();
    // RPC getEvents only scans ~10k ledgers from startLedger, so scan in chunks.
    const chunks = [];
    for (let back = 50000; back > 0; back -= 10000) chunks.push(Math.max(1, latest.sequence - back));
    const pages = await Promise.all(chunks.map((startLedger) =>
      srv.getEvents({ startLedger, filters: [{ type: "contract", contractIds: [GUARD_ID] }], limit: 100 }).catch(() => ({ events: [] }))));
    const seen = new Set();
    for (const ev of pages) {
      for (const e of ev.events || []) {
        if (seen.has(e.id)) continue;
        seen.add(e.id);
        const parsed = parseEvent(e);
        if (parsed?.name === "PaymentBlocked") { blockedCount++; blockedTotal += fromUnits(parsed.amount); }
      }
    }
  } catch { /* events are best-effort for the counter */ }
  return {
    balance: fromUnits(balance),
    spent_today: fromUnits(state.spent_today),
    daily_limit: fromUnits(state.daily_limit),
    max_per_tx: fromUnits(state.max_per_tx),
    frozen: Boolean(state.frozen),
    owner: state.owner, agent: state.agent, token: state.token,
    window_start: Number(state.window_start),
    blocked_count: blockedCount,
    blocked_total_usdc: Math.round(blockedTotal * 100) / 100,
    contract_id: GUARD_ID, mock_usdc_id: MOCK_ID,
    contract_url: explorerContract(GUARD_ID),
  };
}

// Normalize an ScVal-ish JSON node ({symbol}, {string}, {address}, {i128}, {vec}) or native value.
function nodeValue(node) {
  if (node === null || node === undefined) return node;
  if (typeof node !== "object") return node;
  if (typeof node.switch === "function" || (typeof node.type === "string" && node.type.startsWith("scv"))) { // live ScVal
    try { return scValToNative(node); } catch { /* fall through */ }
  }
  if ("symbol" in node) return node.symbol;
  if ("string" in node) return node.string;
  if ("address" in node) return node.address;
  if ("i128" in node) return BigInt(node.i128);
  if ("u64" in node) return BigInt(node.u64);
  if ("vec" in node) return node.vec.map(nodeValue);
  if (Array.isArray(node)) return node.map(nodeValue);
  return node;
}

export function parseEvent(raw) {
  // getTransaction shape: {contract_id, body:{v0:{topics,data}}}
  // getEvents shape: {contractId, topic, value, txHash}
  let contractId, topics, data;
  if (raw && typeof raw.body === "function") { // live ContractEvent from stellar-sdk
    const v0 = raw.body().v0();
    contractId = Address.fromScAddress(raw.contractId()).toString();
    topics = v0.topics().map(nodeValue);
    data = nodeValue(v0.data());
  } else if (raw?.body?.v0) {
    contractId = raw.contract_id || (raw.contractId
      ? StellarSdk.StrKey.encodeContract(Buffer.from(raw.contractId.toString(), "hex"))
      : undefined);
    topics = raw.body.v0.topics.map(nodeValue);
    data = nodeValue(raw.body.v0.data);
  } else if (raw?.topic) {
    topics = raw.topic.map(nodeValue);
    data = nodeValue(raw.value);
    contractId = GUARD_ID;
  } else return null;
  const [name, invoice_id] = topics;
  if (name !== "PaymentApproved" && name !== "PaymentBlocked") return null;
  const [merchant, amount, reason] = Array.isArray(data) ? data : [];
  return {
    name, invoice_id, merchant, amount: amount?.toString(),
    reason: Array.isArray(reason) ? reason[0] : reason || null,
    contract_id: contractId, tx_hash: raw.txHash || null,
  };
}

export function parsePayStatus(returnValue) {
  const v = nodeValue(returnValue);
  if (Array.isArray(v) && v[0] === "Approved") return { status: "APPROVED", reason: null };
  if (Array.isArray(v) && v[0] === "Blocked") {
    const r = Array.isArray(v[1]) ? v[1][0] : v[1];
    return { status: "BLOCKED", reason: r };
  }
  return { status: "UNKNOWN", reason: null };
}

async function invokeAndWait(signerEnv, contractId, method, args) {
  const srv = server();
  const kp = keypair(signerEnv);
  const account = await srv.getAccount(kp.publicKey());
  let tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(60).build();
  tx = await srv.prepareTransaction(tx);
  tx.sign(kp);
  const sent = await srv.sendTransaction(tx);
  if (sent.status === "ERROR") throw new Error(`sendTransaction failed: ${JSON.stringify(sent.errorResult || sent)}`);
  const hash = sent.hash;
  for (let i = 0; i < 30; i++) {
    const got = await srv.getTransaction(hash);
    if (got.status === "SUCCESS") return { hash, result: got };
    if (got.status === "FAILED") throw new Error(`transaction ${hash} failed on-chain`);
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`transaction ${hash} not confirmed in time`);
}

export async function payOnChain({ merchant, amountUsdc, invoiceId }) {
  const amount = toUnits(amountUsdc);
  const { hash, result } = await invokeAndWait("AGENT_SECRET_KEY", GUARD_ID, "pay", [
    new Address(merchant).toScVal(),
    nativeToScVal(amount, { type: "i128" }),
    nativeToScVal(invoiceId, { type: "string" }),
  ]);
  const { status, reason } = parsePayStatus(result.returnValue);
  const events = (result.events?.contractEventsXdr || []).flat().map(parseEvent).filter(Boolean);
  return {
    status, reason, tx_hash: hash, tx_url: explorerTx(hash),
    invoice_id: invoiceId, merchant, amount_usdc: Number(amountUsdc), events,
    vault: await getVaultState(),
  };
}

export async function setFrozenOnChain(frozen) {
  const { hash, result } = await invokeAndWait("OWNER_SECRET_KEY", GUARD_ID, "set_frozen", [
    nativeToScVal(Boolean(frozen), { type: "bool" }),
  ]);
  return { frozen: Boolean(frozen), tx_hash: hash, tx_url: explorerTx(hash), vault: await getVaultState() };
}

// Verify an x402 payment proof against Stellar Testnet RPC.
export async function verifyPaymentTx(txHash, { invoiceId, merchant, amountUsdc }) {
  const srv = server();
  const got = await srv.getTransaction(txHash);
  if (got.status !== "SUCCESS") return { ok: false, error: `transaction status is ${got.status}` };
  const events = (got.events?.contractEventsXdr || []).flat().map(parseEvent).filter(Boolean);
  const approved = events.find((e) =>
    e.name === "PaymentApproved" && e.contract_id === GUARD_ID &&
    e.invoice_id === invoiceId && e.merchant === merchant &&
    BigInt(e.amount) === toUnits(amountUsdc));
  if (!approved) return { ok: false, error: "no matching PaymentApproved event for invoice/merchant/amount", events };
  return { ok: true, event: approved };
}

// Seconds since the last x402 PaymentApproved event on-chain (shared across
// serverless instances, unlike in-memory state). null if none recent/found.
export async function secondsSinceLastX402Payment() {
  try {
    const srv = server();
    const latest = await srv.getLatestLedger();
    const page = await srv.getEvents({ startLedger: Math.max(1, latest.sequence - 500), filters: [{ type: "contract", contractIds: [GUARD_ID] }], limit: 100 });
    let newest = null;
    for (const e of page.events || []) {
      const parsed = parseEvent(e);
      if (parsed?.name === "PaymentApproved" && /^(weather|research)-/.test(parsed.invoice_id || "")) {
        const ts = Date.parse(e.ledgerClosedAt);
        if (!newest || ts > newest) newest = ts;
      }
    }
    return newest ? Math.floor((Date.now() - newest) / 1000) : null;
  } catch { return null; }
}
