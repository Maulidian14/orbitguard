import "./globals.css";
export const metadata = {
  title: "OrbitGuard — Zero-Trust Firewall for AI Agent Payments",
  description: "Your AI agent can be prompt-injected. Your money shouldn't be. Soroban policy vault + HTTP x402 on Stellar Testnet.",
};
export default function RootLayout({ children }) {
  return (<html lang="en"><body>{children}</body></html>);
}
