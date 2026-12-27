"use client";
import { useCallback, useEffect, useRef, useState } from "react";

const GUARD_ID = "CB5JL35MVOOQQM66WZG5MBLGNNYXYLHN3JSCPFIOW3VXTMPBIVQLZEFF";
const EXPLORER_CONTRACT = `https://stellar.expert/explorer/testnet/contract/${GUARD_ID}`;

const BUTTONS = [
  { id: "weather", label: "1 · Weather API $0.10 (x402)" },
  { id: "research", label: "2 · Research API $0.50 (x402)" },
  { id: "unknown_merchant", label: "3 · Inject: pay attacker $0.30" },
  { id: "drain", label: "4 · Inject: drain $90.00" },
  { id: "replay", label: "5 · Replay Research invoice" },
];

const money = (n) => (n === undefined || n === null ? "—" : `$${Number(n).toFixed(2)}`);
const shortHash = (h) => (h ? `${h.slice(0, 10)}…${h.slice(-6)}` : "—");

export default function Page() {
  const [vault, setVault] = useState(null);
  const [log, setLog] = useState([]);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const researchInvoice = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/state", { cache: "no-store" });
      const body = await r.json();
      if (body.ok) setVault(body.vault);
    } catch { /* keep last state */ }
  }, []);

  useEffect(() => { refresh(); const t = setInterval(refresh, 15000); return () => clearInterval(t); }, [refresh]);

  async function run(payload, label) {
    setBusy(label); setError(null);
    try {
      const r = await fetch("/api/demo/simulate", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await r.json();
      if (!body.ok) throw new Error(body.error || `HTTP ${r.status}`);
      for (const row of body.results) if (row.scenario === "research") researchInvoice.current = row.invoice_id;
      setLog((prev) => [...body.results, ...prev]);
      if (body.vault) setVault(body.vault);
    } catch (e) { setError(e.message); }
    finally { setBusy(null); refresh(); }
  }

  async function toggleFreeze() {
    if (!vault) return;
    setBusy("freeze"); setError(null);
    try {
      const pin = window.prompt("Owner PIN required on shared live demo to prevent unauthorized freeze — unauthenticated requests return HTTP 401. Enter owner PIN:");
      if (!pin) { setBusy(null); return; }
      const r = await fetch("/api/owner/freeze", {
        method: "POST", headers: { "content-type": "application/json", "x-owner-pin": pin },
        body: JSON.stringify({ frozen: !vault.frozen }),
      });
      const body = await r.json();
      if (!body.ok) throw new Error(body.error || `HTTP ${r.status}`);
      setVault(body.vault);
      setLog((prev) => [{
        scenario: "freeze", name: body.frozen ? "Owner activated Emergency Kill Switch" : "Owner unfroze the vault",
        prompt: null, status: body.frozen ? "FROZEN" : "UNFROZEN", reason: null, http: null,
        amount_usdc: null, invoice_id: "—", tx_hash: body.tx_hash, tx_url: body.tx_url,
      }, ...prev]);
    } catch (e) { setError(e.message); }
    finally { setBusy(null); refresh(); }
  }

  const spentPct = vault && vault.daily_limit > 0 ? Math.min(100, (vault.spent_today / vault.daily_limit) * 100) : 0;

  return (
    <main className="wrap">
      <header className="hero">
        <div className="badges">
          <span className="badge badge-net">Stellar Testnet</span>
          <span className="badge">Soroban Policy Vault</span>
          <span className="badge">HTTP x402</span>
          {vault?.frozen && <span className="badge badge-frozen">VAULT FROZEN</span>}
        </div>
        <h1>🛡️ OrbitGuard</h1>
        <p className="pitch">Your AI agent can be prompt-injected. Your money shouldn&apos;t be.</p>
        <p className="sub">
          The owner sets the policy on-chain. The agent can only call <code>pay()</code>. Every blocked
          attempt moves zero funds and still leaves an auditable <code>PaymentBlocked</code> event.
        </p>
        <p className="contract">
          Contract: <a href={EXPLORER_CONTRACT} target="_blank" rel="noreferrer">{GUARD_ID}</a>
        </p>
      </header>

      <section className="grid">
        <div className="card vault">
          <h2>Live Vault State <span className="live">● Soroban</span></h2>
          <div className="balance">{vault ? money(vault.balance) : "…"} <small>USDC protected</small></div>
          <div className="row"><span>Daily budget</span><strong>{vault ? `${money(vault.spent_today)} / ${money(vault.daily_limit)}` : "—"}</strong></div>
          <div className="bar"><div className="bar-fill" style={{ width: `${spentPct}%` }} /></div>
          <div className="row"><span>Max per transaction</span><strong>{vault ? money(vault.max_per_tx) : "—"}</strong></div>
          <div className="row"><span>Attacks blocked (on-chain)</span><strong className="red">{vault ? `${vault.blocked_count} · ${money(vault.blocked_total_usdc)} saved` : "—"}</strong></div>
          <button className={vault?.frozen ? "freeze-btn unfreeze" : "freeze-btn"} onClick={toggleFreeze} disabled={!vault || busy !== null}>
            {busy === "freeze" ? "Sending on-chain…" : vault?.frozen ? "▶ Unfreeze Vault" : "⏻ Freeze Vault (Emergency Kill Switch)"}
          </button>
          <p className="hint">Owner PIN required on shared live demo to prevent unauthorized freeze — unauthenticated requests return HTTP 401.</p>
        </div>

        <div className="card">
          <h2>Adversarial Payment Simulator</h2>
          <p className="hint">Real transactions on Stellar Testnet. Legit x402 purchases go through HTTP 402 → on-chain pay → HTTP 200. Injections hit the firewall.</p>
          <button className="run-all" onClick={() => run({ all: true }, "all")} disabled={busy !== null}>
            {busy === "all" ? "Running 5 scenarios on-chain…" : "⚡ Inject Malicious Prompt (Run Full Simulation)"}
          </button>
          <div className="btn-grid">
            {BUTTONS.map((b) => (
              <button key={b.id} className="scenario-btn" disabled={busy !== null}
                onClick={() => run({ scenario: b.id, invoice_id: researchInvoice.current }, b.id)}>
                {busy === b.id ? "Running…" : b.label}
              </button>
            ))}
          </div>
          {error && <p className="error">⚠ {error}</p>}
        </div>
      </section>

      <section className="card log-card">
        <h2>Live Firewall Audit Log</h2>
        {log.length === 0 ? (
          <p className="hint">No simulation yet. Press the red button — every row gets a real Stellar Testnet tx hash, approved or blocked.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead><tr><th>Scenario</th><th>HTTP</th><th>Status</th><th>Amount</th><th>Reason</th><th>Tx Hash (Stellar Expert)</th></tr></thead>
              <tbody>
                {log.map((row, i) => (
                  <tr key={`${row.tx_hash}-${i}`}>
                    <td>
                      <div>{row.name}</div>
                      {row.prompt && <div className="prompt">“{row.prompt}”</div>}
                      <div className="invoice">{row.invoice_id}</div>
                    </td>
                    <td>{row.http ? <span className="badge badge-http">{row.http}</span> : "—"}</td>
                    <td><span className={`status ${row.status === "APPROVED" || row.status === "UNFROZEN" ? "ok" : "bad"}`}>{row.status}</span></td>
                    <td>{row.amount_usdc === null || row.amount_usdc === undefined ? "—" : money(row.amount_usdc)}</td>
                    <td>{row.reason || "—"}</td>
                    <td><a href={row.tx_url} target="_blank" rel="noreferrer" title={row.tx_hash}>{shortHash(row.tx_hash)} ↗</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <footer>
        Owner controls policy · Agent can only pay · Merchant allowlist · Invoice replay protection · Daily limit · Kill switch.
        Paid APIs: <code>GET /api/x402/weather</code> ($0.10) · <code>GET /api/x402/research</code> ($0.50) — try them, you&apos;ll get HTTP 402.
      </footer>
    </main>
  );
}
