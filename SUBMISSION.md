# Superteam Earn submission — Long Tail: CoinGecko API Hackathon on Solana

**Track:** AI Agents — https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data/
**Deadline:** 15 Dec 2026, 23:59 UTC · **Results:** 22 Dec 2026
**Submitter:** Yukyuk (@yukyuk on Superteam Earn)

---

## Project name

TailGuard

## One-liner

An AI risk agent for Solana's long tail: paste a token or wallet and get a due-diligence memo where every number is traceable to live CoinGecko + on-chain data — including what it would actually cost to exit.

## Description (paste-ready)

Solana's long tail is where traders lose money fastest: brand-new pools, live mint authorities, five wallets holding half the supply, and "liquidity" that evaporates on exit. The data to catch most of this exists — it's just scattered across token info, pools, candles, holder stats and the mint account itself. TailGuard gathers all of it and writes the memo a careful human would write, in seconds.

**Token due-diligence check.** Give TailGuard a Solana mint and it produces a risk score (0–100) with itemized reasons — every point cites the exact figure behind it. It reads mint/freeze authorities directly from the SPL mint account via Solana RPC (cross-checking CoinGecko's token info), pulls GT Score, holder count and top-10 concentration, finds the deepest pool where the token is the base asset, measures volume/liquidity churn and buy/sell balance, checks hourly-candle volatility, and estimates exit slippage at $100–$5,000 size using constant-product math against pool reserves. Pools under 72 hours old are capped — they haven't survived their highest-risk window.

**Wallet risk report.** Point it at any Solana wallet (read-only; it never signs): holdings are enumerated from the ledger (SPL + Token-2022), batch-priced through CoinGecko's onchain token-price endpoint, and split into "carries value" vs "unpriceable tail" — tokens with no tracked market are named as illiquid dust instead of silently valued at zero. Top holdings get full risk flags.

**New-pool scout.** Screens new and trending Solana pools (≥ $10K liquidity, ≥ $5K 24h volume, ≤ 72h old), deep-checks survivors, and shortlists only those with revoked mint authority and a passing score. Most runs correctly find nothing worth touching — that restraint is the product. Watch mode re-runs on an interval, and every run appends to an auditable decision log.

The agent is grounded by design: every memo lists the exact API endpoints behind its numbers, and scores are labeled as TailGuard's own model, not CoinGecko fields. It runs with zero setup on CoinGecko/GeckoTerminal public endpoints, and upgrades automatically to the Pro API (including Analyst wallet endpoints) when a `COINGECKO_API_KEY` is set.

## Role of the CoinGecko API (paste-ready)

CoinGecko API data is the core of TailGuard. Token info (GT Score, authorities, holders), token pools (liquidity, volume, buy/sell flow, price change), pool OHLCV (volatility), batch token pricing for wallet scans, new/trending pool feeds for the scout, and — with an Analyst key — wallet balances all come from CoinGecko's onchain endpoints on the `solana` network. Every memo cites its source URLs. Risk scores and slippage estimates are TailGuard's own model computed from that data.

## How the project uses Solana (paste-ready)

All market data is Solana DEX/onchain data via CoinGecko (network ID `solana`). TailGuard also reads the chain directly: mint/freeze authorities are parsed from the SPL mint account via Solana JSON-RPC, and wallet holdings are enumerated with `getTokenAccountsByOwner` (SPL + Token-2022) before being priced through CoinGecko. The agent is read-only — it never signs transactions — so it can be pointed at any wallet safely.

## Tech stack

Node.js (≥18, zero npm dependencies) · CoinGecko Pro API / GeckoTerminal public API · Solana JSON-RPC (read-only) · vanilla HTML/CSS/JS dashboard · CLI + web UI · live smoke tests

## Links

- **Live app / demo:** run locally — `node cli.js serve` → http://localhost:4173 (no key needed). *[Parent: deploy and replace with public URL if possible; the listing accepts the repo link for agents without a hosted UI.]*
- **GitHub repo:** *[Parent: push `~/workspace/superteam/long-tail/` to a public repo under github.com/alvaresh (suggested name: `tailguard`) and paste the URL here.]*
- **Demo video (≤ 3 min):** recorded — 2:34, 2.9 MB (`video/tailguard-demo.mp4`, kept out of git). Upload route: **YouTube unlisted** (2:34 exceeds X's 2:20 free-account video limit). Title/description package prepared in the Superteam goal files. *[Parent: upload after Yukyuk's go-ahead, paste link here.]*

## Team

- Yukyuk — Superteam Earn @yukyuk · X [@webtriar](https://x.com/webtriar) · GitHub [alvaresh](https://github.com/alvaresh)

## Submission checklist (from the AI Agents track listing)

- [x] Working build (CLI + dashboard), built during the 1–15 Dec window
- [x] README with setup steps, `.env.example` (no real keys), "How CoinGecko API is used", "How Solana is used", 3 screenshots
- [x] CoinGecko attribution ("Data by CoinGecko API") on all screens/memos
- [x] No API keys committed; scores labeled as TailGuard's own model
- [ ] Public GitHub repo pushed — **parent/Yukyuk action**
- [x] Demo video recorded (2:34 ≤ 3 min)
- [ ] Demo video uploaded (YouTube unlisted; package ready) — **needs Yukyuk's go-ahead to publish**
- [ ] Build-in-public X post tagging @coingecko_api + @superteam (draft ready, screenshots in `docs/screenshots/`) — **needs Yukyuk's go-ahead to post**
- [ ] Live demo URL (optional for agents; repo link accepted) — **parent decision**
- [ ] Free Analyst API key claimed via https://tally.so/r/4arjxO by **12 Dec 2026, 23:59 UTC** (needs Yukyuk's Earn profile/email) — **time-sensitive, parent/Yukyuk action**
- [ ] Submit on the AI Agents listing before 15 Dec 2026, 23:59 UTC (costs 1 of 3 free submission credits)
