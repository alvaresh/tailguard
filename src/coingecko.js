// CoinGecko API client for TailGuard.
//
// Two modes:
//  - Pro mode (recommended): COINGECKO_API_KEY set -> https://pro-api.coingecko.com/api/v3
//    with the x-cg-pro-api-key header. This is the mode the free hackathon
//    Analyst key unlocks (onchain megafilter, wallet endpoints, higher limits).
//  - Public mode (no key): CoinGecko public REST (api.coingecko.com) plus
//    GeckoTerminal's public onchain API (api.geckoterminal.com) — GeckoTerminal
//    is CoinGecko's onchain product and serves the same Solana pool/token data
//    the Pro onchain endpoints expose, so judges can run TailGuard with zero setup.
//
// Every response is returned with its source URL so memos can cite the exact
// endpoint behind each number.

const PRO_BASE = 'https://pro-api.coingecko.com/api/v3';
const PUBLIC_BASE = 'https://api.coingecko.com/api/v3';
const GT_BASE = 'https://api.geckoterminal.com/api/v2';

const apiKey = process.env.COINGECKO_API_KEY || '';
export const MODE = apiKey ? 'pro' : 'public';

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers: { accept: 'application/json', ...headers } });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status} for ${url} :: ${body.slice(0, 200)}`);
  }
  return { data: await res.json(), source: url };
}

function proHeaders() {
  return apiKey ? { 'x-cg-pro-api-key': apiKey } : {};
}

// ---- Onchain (Solana) -------------------------------------------------------

export async function tokenInfo(address) {
  if (MODE === 'pro') {
    return getJson(`${PRO_BASE}/onchain/networks/solana/tokens/${address}/info`, proHeaders());
  }
  return getJson(`${GT_BASE}/networks/solana/tokens/${address}/info`);
}

export async function tokenPools(address) {
  if (MODE === 'pro') {
    return getJson(`${PRO_BASE}/onchain/networks/solana/tokens/${address}/pools?page=1`, proHeaders());
  }
  return getJson(`${GT_BASE}/networks/solana/tokens/${address}/pools?page=1`);
}

export async function tokenPrice(addresses) {
  // addresses: comma-separated string (max ~30)
  if (MODE === 'pro') {
    return getJson(`${PRO_BASE}/onchain/simple/networks/solana/token_price/${addresses}`, proHeaders());
  }
  return getJson(`${GT_BASE}/simple/networks/solana/token_price/${addresses}`);
}

export async function newPools(page = 1) {
  if (MODE === 'pro') return getJson(`${PRO_BASE}/onchain/networks/solana/new_pools?page=${page}`, proHeaders());
  return getJson(`${GT_BASE}/networks/solana/new_pools?page=${page}`);
}

export async function trendingPools(page = 1) {
  if (MODE === 'pro') return getJson(`${PRO_BASE}/onchain/networks/solana/trending_pools?page=${page}`, proHeaders());
  return getJson(`${GT_BASE}/networks/solana/trending_pools?page=${page}`);
}

export async function poolOhlcv(poolAddress, timeframe = 'hour', aggregate = 1, limit = 24) {
  if (MODE === 'pro') {
    return getJson(`${PRO_BASE}/onchain/networks/solana/pools/${poolAddress}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}`, proHeaders());
  }
  return getJson(`${GT_BASE}/networks/solana/pools/${poolAddress}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}`);
}

// Analyst+ only; used when a Pro key is present. Returns null in public mode.
export async function walletBalances(address) {
  if (MODE !== 'pro') return null;
  return getJson(`${PRO_BASE}/onchain/wallets/${address}/balances?networks=solana`, proHeaders());
}

// ---- Coin-level (CoinGecko REST) -------------------------------------------

export async function simplePrice(ids) {
  const base = MODE === 'pro' ? PRO_BASE : PUBLIC_BASE;
  return getJson(`${base}/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`, proHeaders());
}

export async function searchTrending() {
  const base = MODE === 'pro' ? PRO_BASE : PUBLIC_BASE;
  return getJson(`${base}/search/trending`, proHeaders());
}

export async function coinByContract(address) {
  const base = MODE === 'pro' ? PRO_BASE : PUBLIC_BASE;
  try {
    return await getJson(`${base}/coins/solana/contract/${address}`, proHeaders());
  } catch {
    return null; // long-tail tokens often have no CoinGecko coin page — that's fine
  }
}
