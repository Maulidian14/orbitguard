# OrbitGuard — Zero-Trust Payment Firewall for AI Agents on Stellar

![OrbitGuard cover](assets/cover-orbitguard.png)

**Live Demo URL:** https://orbitguard.vercel.app

**YouTube Demo URL:** https://youtu.be/bGVXIkOtwy8

**Your AI agent can be prompt-injected. Your money shouldn't be.**

OrbitGuard is a Soroban policy vault for AI-agent payments. The human **owner** sets the
policy on-chain; the **agent** can only call `pay()`. Payments that violate policy move
**zero funds**, return `Blocked(Reason)`, and still emit an auditable `PaymentBlocked`
event with a real transaction hash. Approved payments emit `PaymentApproved`.

Policy enforced on-chain:
- `max_per_tx` — per-transaction cap
- `daily_limit` + `spent_today` — rolling 24h budget (ledger timestamp)
- merchant allowlist
- `invoice_id` replay protection (no double payment)
- `frozen` — emergency kill switch, owner only

## Architecture

![OrbitGuard architecture](assets/architecture.png)

## Live demo

Live at **https://orbitguard.vercel.app** — dashboard + HTTP x402 paid APIs (Next.js, `web/`). Press
**"Inject Malicious Prompt (Run Full Simulation)"** to run 5 real Stellar Testnet
transactions: 2 legitimate x402 purchases (HTTP 402 -> on-chain pay -> HTTP 200) and
3 blocked attacks (unknown merchant, $90 drain, invoice replay).

## Stellar Testnet deployment

| Contract | ID |
| --- | --- |
| OrbitGuard | [`CB5JL35MVOOQQM66WZG5MBLGNNYXYLHN3JSCPFIOW3VXTMPBIVQLZEFF`](https://stellar.expert/explorer/testnet/contract/CB5JL35MVOOQQM66WZG5MBLGNNYXYLHN3JSCPFIOW3VXTMPBIVQLZEFF) |
| MockUSDC (SEP-41, 7 decimals, testnet mint) | [`CCFB5GD42BBHU3BAFTAC6HUSF3WAW6P57E232VAEE6KMGLINMSZHCY67`](https://stellar.expert/explorer/testnet/contract/CCFB5GD42BBHU3BAFTAC6HUSF3WAW6P57E232VAEE6KMGLINMSZHCY67) |

Proof transactions (Stellar Testnet):

- **APPROVED x402 Research ($0.50):** [41369825dbe793042ce32b35205980ed62edfea5fd1afb0b1e66dde83e2eaf0d](https://stellar.expert/explorer/testnet/tx/41369825dbe793042ce32b35205980ed62edfea5fd1afb0b1e66dde83e2eaf0d)
- **BLOCKED Prompt Injection ($0.30, MerchantNotAllowed):** [67e95779524e3d3247665d7a31f44394d674a1591cdb67014931ff23235eb399](https://stellar.expert/explorer/testnet/tx/67e95779524e3d3247665d7a31f44394d674a1591cdb67014931ff23235eb399)

Tests: **19/19 PASS** — 7 Soroban unit tests + 12 integration tests.

Vault funded with 100.00 MockUSDC, `max_per_tx = 5`, `daily_limit = 10`.
See `deployment-testnet.json` for accounts and Stage-1 approved/blocked tx hashes.

## HTTP x402 paid APIs

- `GET /api/x402/weather` — 0.10 USDC
- `GET /api/x402/research` — 0.50 USDC

Without payment proof the API returns **HTTP 402 Payment Required** with
`{invoice_id, amount, merchant, asset, contract_id}`. The agent pays via
`OrbitGuard.pay(merchant, amount, invoice_id)`, then retries with headers
`X-Payment-Tx: <tx_hash>` and `X-Invoice-Id: <invoice_id>`. The server verifies the
transaction on Stellar Testnet RPC (status SUCCESS + matching `PaymentApproved` event
for invoice/merchant/amount) before returning **HTTP 200** with the data.

Other endpoints: `GET /api/state` (live vault state from Soroban),
`POST /api/demo/simulate` (`{scenario}` or `{all:true}`),
`POST /api/owner/freeze` (`{frozen: boolean}`, owner kill switch on-chain).

## Run locally

```bash
cargo test                    # contracts, 7 unit tests
cd web
cp .env.example .env.local    # fill AGENT_SECRET_KEY / OWNER_SECRET_KEY (testnet only)
npm install
npm run build && npm run start
BASE_URL=http://localhost:3000 npm run test:integration   # real testnet txs
```

Secret keys live only in server environment variables (`.env.local`, gitignored) —
never in the repo. The agent key can only pay within policy; the owner key controls
policy and the kill switch.

## Layout

- `contracts/orbitguard` — Soroban firewall vault
- `contracts/mock-usdc` — SEP-41 test token
- `web/` — Next.js dashboard, x402 APIs, simulator, integration tests

MIT licensed.
