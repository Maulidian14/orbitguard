# OrbitGuard — Zero-Trust Payment Firewall for AI Agents on Stellar
Soroban vault: owner controls policy, AI agent can only `pay`. Blocked payments return `Blocked(Reason)`, move no funds, and emit `PaymentBlocked` event for audit. Approved payments emit `PaymentApproved`.
Policy: max_per_tx, daily_limit (24h window), merchant allowlist, invoice replay protection, emergency freeze.
## Testnet deployment
See `deployment-testnet.json`. MockUSDC SEP-41 (7 decimals, testnet mint), vault funded 100.00 USDC, max_per_tx 5, daily_limit 10.
Approved 3 USDC and Blocked 90 USDC to stranger tx hashes in deployment file; vault stayed 97.00 after blocked.
## Run
`cargo test` (7 tests). Build: `stellar contract build`.
