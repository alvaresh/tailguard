// TailGuard agent core: token due-diligence memos, wallet risk reports, and
// the new-pool scout. Every figure in a memo is traceable to a CoinGecko API
// response or a Solana RPC read; sources are listed at the end of each memo.

import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import * as cg from './coingecko.js';
import * as sol from './solana.js';
import { scoreToken, exitSlippage, fmt, fmtPrice } from './risk.js';

const LOG_PATH = process.env.TAILGUARD_LOG || 'decision-log.jsonl';

export function logDecision(entry) {
  try {
    const dir = dirname(LOG_PATH);
    if (dir && dir !== '.' && !existsSync(dir)) mkdirSync(dir, { recursive: true });
    appendFileSync(LOG_PATH, JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n');
  } catch { /* logging must never break a run */ }
}

// ---- Token due-diligence memo ----------------------------------------------

export async function checkToken(address) {
  const sources = [];
  const [infoR, poolsR, mintR] = await Promise.allSettled([
    cg.tokenInfo(address), cg.tokenPools(address), sol.mintAuthorities(address),
  ]);
  const info = infoR.status === 'fulfilled' ? infoR.value.data : null;
  const allPools = poolsR.status === 'fulfilled' ? poolsR.value.data : null;
  const mint = mintR.status === 'fulfilled' ? mintR.value : null;
  if (infoR.status === 'fulfilled') sources.push(infoR.value.source);
  if (poolsR.status === 'fulfilled') sources.push(poolsR.value.source);
  if (mint?.source) sources.push(mint.source);

  // Only pools where this token is the BASE token describe its own market.
  // (A token also appears as the quote side of other tokens' pools — using
  // those would price the wrong asset.) Major quote assets like USDC rarely
  // sit on the base side, so fall back to their deepest quote-side pool with
  // the price read from the quote side and the 24h change inverted.
  const all = allPools?.data || [];
  const byReserve = (a, b) => parseFloat(b.attributes.reserve_in_usd || '0') - parseFloat(a.attributes.reserve_in_usd || '0');
  const basePools = all.filter((p) => p.relationships?.base_token?.data?.id === `solana_${address}`).sort(byReserve);
  const quotePools = all.filter((p) => p.relationships?.quote_token?.data?.id === `solana_${address}`).sort(byReserve);

  let market = null;
  const pick = basePools[0] || quotePools[0];
  if (pick) {
    const a = pick.attributes;
    const side = basePools[0] ? 'base' : 'quote';
    const rawChange = parseFloat(a.price_change_percentage?.h24 || '0');
    market = {
      side,
      name: a.name,
      dex: pick.relationships?.dex?.data?.id || 'unknown',
      address: a.address,
      priceUsd: side === 'base' ? a.base_token_price_usd : a.quote_token_price_usd,
      reserveUsd: parseFloat(a.reserve_in_usd || '0'),
      volume24h: parseFloat(a.volume_usd?.h24 || '0'),
      priceChange24h: side === 'base' ? rawChange : (rawChange === -100 ? 0 : (-rawChange / (1 + rawChange / 100))),
      buys: a.transactions?.h24?.buys || 0,
      sells: a.transactions?.h24?.sells || 0,
      createdAt: a.pool_created_at,
      poolCount: side === 'base' ? basePools.length : quotePools.length,
    };
  }

  let ohlcv = null;
  if (market && market.side === 'base') {
    try {
      const r = await cg.poolOhlcv(market.address, 'hour', 1, 24);
      ohlcv = r.data; sources.push(r.source);
    } catch { /* candles are optional */ }
  }

  const attr = info?.data?.attributes || {};
  const { score, verdict, reasons } = scoreToken({ info, market, mint, ohlcv });

  const reserve = market?.reserveUsd || 0;
  const exits = [100, 500, 1000, 5000].map((usd) => ({
    sellUsd: usd, slippagePct: Number(exitSlippage(reserve, usd).toFixed(1)),
  }));

  const report = {
    kind: 'token-check',
    address,
    name: attr.name || market?.name?.split(' / ')[0] || 'Unknown token',
    symbol: attr.symbol || '',
    priceUsd: market?.priceUsd || null,
    gtScore: typeof attr.gt_score === 'number' ? Number(attr.gt_score.toFixed(1)) : null,
    holders: attr.holders?.count ?? null,
    mintAuthority: mint?.exists ? mint.mintAuthority : (attr.mint_authority ?? null),
    freezeAuthority: mint?.exists ? mint.freezeAuthority : (attr.freeze_authority ?? null),
    topPool: market ? {
      name: market.name, dex: market.dex, side: market.side,
      address: market.address, reserveUsd: market.reserveUsd,
      volume24h: market.volume24h,
      priceChange24h: Number(market.priceChange24h.toFixed(2)),
      createdAt: market.createdAt,
    } : null,
    poolCount: market?.poolCount || 0,
    exits, score, verdict, reasons, sources,
    mode: cg.MODE,
    generatedAt: new Date().toISOString(),
  };
  logDecision({ kind: 'token-check', address, symbol: report.symbol, score, verdict });
  return report;
}

export function memoMarkdown(r) {
  const lines = [];
  lines.push(`# TailGuard memo — ${r.name}${r.symbol ? ` (${r.symbol})` : ''}`);
  lines.push('');
  lines.push(`**Verdict: ${r.verdict}** · Risk score **${r.score}/100** (higher = safer) · Generated ${r.generatedAt}`);
  lines.push('');
  lines.push('## Snapshot');
  lines.push(`- Token (Solana mint): \`${r.address}\``);
  if (r.priceUsd) lines.push(`- Price: ${fmtPrice(r.priceUsd)}`);
  if (r.gtScore !== null) lines.push(`- GT Score: ${r.gtScore}/100`);
  if (r.holders !== null) lines.push(`- Holders: ${r.holders.toLocaleString()}`);
  lines.push(`- Mint authority: ${r.mintAuthority ? 'ACTIVE — supply can be inflated' : 'revoked'}`);
  lines.push(`- Freeze authority: ${r.freezeAuthority ? 'ACTIVE — balances can be frozen' : 'revoked'}`);
  if (r.topPool) {
    lines.push(`- Top pool: ${r.topPool.name} on ${r.topPool.dex} — liquidity $${fmt(r.topPool.reserveUsd)}, 24h volume $${fmt(r.topPool.volume24h)}, 24h change ${r.topPool.priceChange24h.toFixed(1)}%`);
    lines.push(`- Pools tracked: ${r.poolCount}`);
  } else {
    lines.push('- Top pool: none found — not tradeable on tracked Solana DEXes');
  }
  lines.push('');
  lines.push('## Why this score');
  for (const { pts, why } of r.reasons) lines.push(`- ${pts >= 0 ? '+' : ''}${pts} — ${why}`);
  lines.push('');
  lines.push('## Exit liquidity (estimated slippage if you sell)');
  lines.push('| Sell size | Est. slippage |');
  lines.push('|---|---|');
  for (const e of r.exits) lines.push(`| $${e.sellUsd.toLocaleString()} | ${e.slippagePct}% |`);
  lines.push('');
  lines.push('## Sources');
  for (const s of r.sources) lines.push(`- ${s}`);
  lines.push('');
  lines.push('Data by CoinGecko API. Risk score and verdict are TailGuard\'s own model, not CoinGecko fields. Not financial advice.');
  return lines.join('\n');
}

// ---- Wallet risk report -----------------------------------------------------

export async function checkWallet(address) {
  const sources = [];
  let holdings = [];
  let solBal = null;

  const pro = await cg.walletBalances(address).catch(() => null);
  if (pro) {
    sources.push(pro.source);
    const list = pro.data?.data?.attributes?.tokens || pro.data?.data || [];
    holdings = (Array.isArray(list) ? list : []).map((t) => {
      const a = t.attributes || t;
      return {
        mint: a.address || a.token_address,
        amount: parseFloat(a.balance || '0'),
        priceUsd: a.price_usd ? parseFloat(a.price_usd) : null,
        valueUsd: a.value_usd ? parseFloat(a.value_usd) : null,
        symbol: a.symbol || '',
      };
    }).filter((h) => h.mint);
  } else {
    const [ta, bal] = await Promise.all([sol.tokenAccounts(address), sol.solBalance(address)]);
    sources.push(ta.source, bal.source);
    solBal = bal.sol;
    holdings = ta.holdings;
    // Price in chunks of 30 via the CoinGecko onchain token_price endpoint.
    for (let i = 0; i < holdings.length; i += 30) {
      const chunk = holdings.slice(i, i + 30);
      try {
        const r = await cg.tokenPrice(chunk.map((h) => h.mint).join(','));
        sources.push(r.source);
        const prices = r.data?.data?.attributes?.token_prices || {};
        for (const h of chunk) {
          const p = prices[h.mint];
          h.priceUsd = p ? parseFloat(p) : null;
          h.valueUsd = h.priceUsd !== null ? h.priceUsd * h.amount : null;
        }
      } catch { for (const h of chunk) { h.priceUsd = null; h.valueUsd = null; } }
    }
  }

  // Flag the priced holdings worth real money, and name the unpriceable tail.
  const priced = holdings.filter((h) => h.valueUsd !== null && h.valueUsd > 0)
    .sort((a, b) => b.valueUsd - a.valueUsd);
  const unpriceable = holdings.filter((h) => h.valueUsd === null || h.valueUsd === 0);
  const totalUsd = priced.reduce((s, h) => s + h.valueUsd, 0);

  // Deep-check the top holdings (max 5) for authority/liquidity flags.
  const deep = [];
  for (const h of priced.slice(0, 5)) {
    try {
      const r = await checkToken(h.mint);
      deep.push({ mint: h.mint, symbol: r.symbol || h.symbol, valueUsd: h.valueUsd, score: r.score, verdict: r.verdict, topReasons: r.reasons.slice(0, 3) });
    } catch { /* skip on API hiccup */ }
  }
  // Also deep-check a few unpriceable holdings — "no price" deserves a reason.
  for (const h of unpriceable.slice(0, 3)) {
    try {
      const r = await checkToken(h.mint);
      deep.push({ mint: h.mint, symbol: r.symbol || h.symbol, valueUsd: 0, unpriceable: true, score: r.score, verdict: r.verdict, topReasons: r.reasons.slice(0, 3) });
    } catch { /* skip on API hiccup */ }
  }

  const report = {
    kind: 'wallet-report', address, solBalance: solBal,
    holdingsCount: holdings.length, totalUsd: Number(totalUsd.toFixed(2)),
    priced: priced.slice(0, 15).map((h) => ({
      mint: h.mint, symbol: h.symbol || '', amount: h.amount,
      priceUsd: h.priceUsd, valueUsd: Number(h.valueUsd.toFixed(2)),
      sharePct: totalUsd > 0 ? Number((h.valueUsd / totalUsd * 100).toFixed(1)) : 0,
    })),
    unpriceableCount: unpriceable.length,
    unpriceable: unpriceable.slice(0, 15).map((h) => ({ mint: h.mint, amount: h.amount })),
    deepChecks: deep, sources, mode: cg.MODE,
    generatedAt: new Date().toISOString(),
  };
  logDecision({ kind: 'wallet-report', address, holdings: holdings.length, totalUsd: report.totalUsd, unpriceable: unpriceable.length });
  return report;
}

export function walletMarkdown(r) {
  const lines = [];
  lines.push(`# TailGuard wallet report — \`${r.address}\``);
  lines.push('');
  lines.push(`Generated ${r.generatedAt} · ${r.holdingsCount} token holdings · priced value **$${r.totalUsd.toLocaleString()}**${r.solBalance !== null ? ` · SOL balance ${r.solBalance.toFixed(4)}` : ''}`);
  lines.push('');
  lines.push('## Holdings that carry value');
  if (!r.priced.length) lines.push('- None of the holdings could be priced — the wallet is all long-tail dust.');
  for (const h of r.priced) lines.push(`- ${h.symbol || h.mint.slice(0, 8) + '…'} — $${h.valueUsd.toLocaleString()} (${h.sharePct}% of priced value) · \`${h.mint}\``);
  lines.push('');
  lines.push(`## Unpriceable tail (${r.unpriceableCount} tokens)`);
  lines.push('These holdings have no market price on tracked Solana pools — treat them as illiquid until proven otherwise:');
  for (const h of r.unpriceable) lines.push(`- \`${h.mint}\` — ${h.amount.toLocaleString()} units`);
  lines.push('');
  lines.push('## Risk flags on top holdings');
  for (const d of r.deepChecks) {
    lines.push(`- **${d.symbol || d.mint.slice(0, 8) + '…'}** ($${d.valueUsd.toLocaleString()}) — ${d.verdict}, score ${d.score}/100`);
    for (const t of d.topReasons) lines.push(`  - ${t.pts >= 0 ? '+' : ''}${t.pts} — ${t.why}`);
  }
  lines.push('');
  lines.push('## Sources');
  for (const s of r.sources) lines.push(`- ${s}`);
  lines.push('');
  lines.push('Data by CoinGecko API. Risk scores are TailGuard\'s own model, not CoinGecko fields. Not financial advice.');
  return lines.join('\n');
}

// ---- New-pool scout ---------------------------------------------------------

export const SCOUT_RULES = {
  minLiquidityUsd: 10_000,
  minVolume24hUsd: 5_000,
  maxAgeHours: 72,
  requireMintRevoked: true,
};

export async function scout(rules = SCOUT_RULES) {
  const sources = [];
  const [np, tp] = await Promise.all([cg.newPools(1), cg.trendingPools(1)]);
  sources.push(np.source, tp.source);
  const seen = new Map();
  for (const p of [...(np.data.data || []), ...(tp.data.data || [])]) {
    const a = p.attributes;
    if (!seen.has(a.address)) seen.set(a.address, p);
  }

  const candidates = [];
  for (const p of seen.values()) {
    const a = p.attributes;
    const liq = parseFloat(a.reserve_in_usd || '0');
    const vol = parseFloat(a.volume_usd?.h24 || '0');
    const ageH = (Date.now() - new Date(a.pool_created_at).getTime()) / 3.6e6;
    const baseMint = p.relationships?.base_token?.data?.id?.replace(/^solana_/, '');
    const screen = [];
    screen.push({ pass: liq >= rules.minLiquidityUsd, why: `liquidity $${fmt(liq)} (min $${fmt(rules.minLiquidityUsd)})` });
    screen.push({ pass: vol >= rules.minVolume24hUsd, why: `24h volume $${fmt(vol)} (min $${fmt(rules.minVolume24hUsd)})` });
    screen.push({ pass: ageH <= rules.maxAgeHours, why: `pool age ${ageH.toFixed(1)}h (max ${rules.maxAgeHours}h)` });
    if (screen.every((s) => s.pass) && baseMint) {
      candidates.push({ pool: a.name, poolAddress: a.address, baseMint, liq, vol, ageH, screen });
    }
  }

  // Deep-check survivors (max 6) and keep only the ones passing authority rules.
  const shortlist = [];
  for (const c of candidates.slice(0, 6)) {
    try {
      const r = await checkToken(c.baseMint);
      const mintOk = !rules.requireMintRevoked || r.mintAuthority === null;
      shortlist.push({ ...c, symbol: r.symbol, score: r.score, verdict: r.verdict, mintRevoked: r.mintAuthority === null, passes: mintOk && r.score >= 45 });
    } catch { /* skip */ }
  }

  const report = {
    kind: 'scout', rules, scannedPools: seen.size,
    candidates: candidates.length,
    shortlist: shortlist.sort((a, b) => b.score - a.score),
    sources, mode: cg.MODE, generatedAt: new Date().toISOString(),
  };
  logDecision({ kind: 'scout', scanned: report.scannedPools, candidates: candidates.length, passing: shortlist.filter((s) => s.passes).length });
  return report;
}

export function scoutMarkdown(r) {
  const lines = [];
  lines.push(`# TailGuard new-pool scout — ${r.generatedAt}`);
  lines.push('');
  lines.push(`Scanned ${r.scannedPools} new/trending Solana pools · ${r.candidates} passed the liquidity/volume/age screen · deep-checked ${r.shortlist.length}.`);
  lines.push('');
  const passing = r.shortlist.filter((s) => s.passes);
  lines.push(`## Worth a look (${passing.length})`);
  if (!passing.length) lines.push('- Nothing passed every rule this run. That is the scout working as intended.');
  for (const s of passing) lines.push(`- **${s.pool}** — score ${s.score}/100 (${s.verdict}), liquidity $${fmt(s.liq)}, 24h volume $${fmt(s.vol)}, age ${s.ageH.toFixed(1)}h · mint \`${s.baseMint}\``);
  const rejected = r.shortlist.filter((s) => !s.passes);
  lines.push('');
  lines.push(`## Rejected after deep check (${rejected.length})`);
  for (const s of rejected) lines.push(`- ${s.pool} — score ${s.score}/100 (${s.verdict})${s.mintRevoked ? '' : ', mint authority still active'}`);
  lines.push('');
  lines.push('## Sources');
  for (const s of r.sources) lines.push(`- ${s}`);
  lines.push('');
  lines.push('Data by CoinGecko API. Scores are TailGuard\'s own model, not CoinGecko fields. Not financial advice.');
  return lines.join('\n');
}
