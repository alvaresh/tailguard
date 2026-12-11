# TailGuard — Solana long-tail token risk agent

**TailGuard is an AI risk agent for Solana's long tail.** Give it a token mint or a wallet address and it writes a due-diligence memo in which every number is traceable to live data: mint/freeze authorities read straight from the chain, pool liquidity and flow from CoinGecko's onchain data, holder distribution, and honest exit-slippage math ("what would it actually cost to sell $1,000 of this?"). A built-in scout screens new Solana pools against explicit rules and rejects the ones that fail — most runs correctly find nothing worth touching.

Built for **Long Tail: a CoinGecko API Hackathon on Solana** (Superteam Earn), **AI Agents** track, during the 1–15 Dec 2026 build window.

## Why this exists

Solana's long tail is where retail traders lose money fastest: brand-new pools, live mint authorities, five wallets holding half the supply, and "liquidity" that evaporates on exit. The data to catch most of this exists — it's just scattered across token info, pools, candles, holder stats and the mint account itself. TailGuard's agent gathers all of it, scores it transparently (every point carries its reason), and writes the memo a careful human would write, in seconds.

## What it does

| Command | What you get |
|---|---|
| `node cli.js check <mint>` | Token due-diligence memo: risk score 0–100 with itemized reasons, authority status, holder spread, top-pool liquidity/flow, volatility, and estimated exit slippage at $100 / $500 / $1K / $5K |
| `node cli.js wallet <address>` | Wallet risk report: which holdings carry real value, which are unpriceable dust (no market price on tracked pools), concentration shares, and risk flags on the top positions |
| `node cli.js scout [--watch <s>]` | New-pool scout: screens new + trending Solana pools (≥ $10K liquidity, ≥ $5K 24h volume, ≤ 72h old), deep-checks survivors, shortlists only those with revoked mint authority and score ≥ 45 |
| `node cli.js serve` | Web dashboard at http://localhost:4173 with all three tools |

Add `--json` to any command for machine-readable output. Every run appends to an auditable `decision-log.jsonl` (timestamp, input, score, verdict), so the agent's behavior can be reviewed after the fact.

## Screenshots

![Token due-diligence memo](docs/screenshots/token-memo.png)

![Wallet risk report](docs/screenshots/wallet-report.png)

![New-pool scout](docs/screenshots/scout.png)

Sample outputs from live runs: [token memo](docs/sample-token-memo.md) · [wallet report](docs/sample-wallet-report.md) · [scout run](docs/sample-scout.md)

## Setup

Requirements: Node.js ≥ 18. No npm dependencies.

```bash
git clone <this-repo>
cd tailguard
cp .env.example .env   # optional but recommended
node cli.js serve      # dashboard on http://localhost:4173
```

Try it immediately (public endpoints, no key needed):

```bash
node cli.js check EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v   # USDC
node cli.js check DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263   # BONK
node cli.js scout
npm test   # live smoke tests against CoinGecko + Solana RPC
```

### Environment

| Variable | Purpose |
|---|---|
| `COINGECKO_API_KEY` | CoinGecko Pro API key (hackathon builders: claim the free Analyst key via the [access form](https://tally.so/r/4arjxO)). With a key, TailGuard uses `pro-api.coingecko.com` onchain endpoints incl. wallet balances. Without one, it uses CoinGecko/GeckoTerminal public endpoints so anyone can run it. |
| `SOLANA_RPC_URL` | Solana RPC endpoint (default: mainnet-beta public RPC) |
| `TAILGUARD_LOG` | Decision-log path (default: `./decision-log.jsonl`) |

Never commit a real key — `.env` is gitignored and only `.env.example` ships.

## How CoinGecko API is used

CoinGecko data is the product's core. TailGuard calls, per feature:

- **Token info** — `/onchain/networks/solana/tokens/{address}/info`: name, symbol, GT Score, mint/freeze authority, holder count and top-10 distribution.
- **Token pools** — `/onchain/networks/solana/tokens/{address}/pools`: liquidity (`reserve_in_usd`), 24h volume, buy/sell counts, price change, pool age. TailGuard picks the deepest pool where the token is the *base* asset (falling back to the quote side for assets like USDC, with the price read from the quote side).
- **Pool OHLCV** — `/onchain/networks/solana/pools/{pool}/ohlcv/hour`: hourly candle volatility.
- **Token price** — `/onchain/simple/networks/solana/token_price/{addresses}`: batch-pricing wallet holdings (unpriceable = no tracked market = flagged as illiquid dust).
- **New / trending pools** — `/onchain/networks/solana/new_pools` and `/trending_pools`: the scout's hunting ground.
- **Wallet balances (Analyst+)** — `/onchain/wallets/{address}/balances?networks=solana`: used automatically when a Pro key is present.

In Pro mode these hit `https://pro-api.coingecko.com/api/v3` with the `x-cg-pro-api-key` header. In public mode the same onchain data is served by GeckoTerminal's public API (CoinGecko's onchain product). Every memo lists the exact source URLs behind its numbers, and all screens carry "Data by CoinGecko API" attribution.

The risk score, verdicts and slippage estimates are TailGuard's own model, computed from that data — they are not CoinGecko fields, and the UI says so.

## How Solana is used

- **Onchain market data**: all pools, prices and candles are Solana DEX data via CoinGecko's onchain endpoints (network ID `solana`).
- **Direct chain reads**: mint and freeze authorities are parsed from the SPL mint account itself via Solana JSON-RPC `getAccountInfo`, cross-checking the API's token info — the memo trusts the chain.
- **Wallet scanning**: holdings are enumerated from the ledger with `getTokenAccountsByOwner` (SPL + Token-2022 programs) and `getBalance`, then priced through CoinGecko.
- **Read-only by design**: TailGuard never signs or sends transactions. It is a research/monitoring agent, so it can be pointed at any wallet safely.

## The risk model (transparent by design)

Score starts at 50. Points move for: GT Score band, mint/freeze authority (read on-chain; issuer-operated tokens at stablecoin scale get a reduced, explained penalty), holder count and top-10 concentration, top-pool liquidity depth, volume/liquidity churn (wash-trading pattern), buy/sell balance, pool age, 24h price extremes, and hourly-candle volatility. Pools younger than 72h are capped at 75 — they haven't survived their highest-risk window. Exit slippage uses a constant-product approximation against the quote side of the top pool. Every adjustment prints its reason and figure in the memo.

## Project layout

```
cli.js                  CLI entry (check / wallet / scout / serve)
src/coingecko.js        CoinGecko API client (Pro + public modes)
src/solana.js           Read-only Solana RPC helpers
src/risk.js             Transparent scoring model + exit-slippage math
src/agent.js            Memo/report/scout logic + decision log
src/server.js           Dashboard server (zero dependencies)
public/index.html       Dashboard UI
test/smoke.js           Live end-to-end smoke tests
docs/                   Sample outputs + screenshots
```

## Team

- Yukyuk (@yukyuk on Superteam Earn · [@webtriar](https://x.com/webtriar) on X · [alvaresh](https://github.com/alvaresh) on GitHub)

## License

MIT. Not financial advice — TailGuard reports data and its own risk model; decisions are yours.
