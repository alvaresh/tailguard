// Transparent risk scoring. Every point added or removed carries a reason
// string citing the exact figure behind it, so a memo reader can audit the
// score. Scores are TailGuard's own model — not CoinGecko fields.

export function scoreToken({ info, market, mint, ohlcv }) {
  const reasons = [];
  let score = 50; // neutral start
  const add = (pts, why) => { score += pts; reasons.push({ pts, why }); };

  const attr = info?.data?.attributes || {};
  const gtScore = attr.gt_score;
  if (typeof gtScore === 'number') {
    if (gtScore >= 70) add(15, `GT Score ${gtScore.toFixed(1)}/100 — strong trust signals`);
    else if (gtScore >= 40) add(5, `GT Score ${gtScore.toFixed(1)}/100 — middling trust signals`);
    else add(-20, `GT Score ${gtScore.toFixed(1)}/100 — weak trust signals`);
  } else {
    add(-10, 'No GT Score available for this token');
  }

  // Authorities: prefer the on-chain read, fall back to CoinGecko token info.
  const holders = attr.holders?.count;
  const mintAuth = mint?.exists ? mint.mintAuthority : (attr.mint_authority ?? undefined);
  const freezeAuth = mint?.exists ? mint.freezeAuthority : (attr.freeze_authority ?? undefined);
  if (mintAuth === null) add(10, 'Mint authority revoked on-chain — supply cannot be inflated');
  else if (mintAuth) {
    // Issuer-operated tokens (regulated stablecoins) keep mint/freeze authority
    // by design; with a high GT Score and millions of holders the authority is
    // a known issuer, not an anonymous rug lever. Halve the penalty and say so.
    const issuerPattern = (gtScore ?? 0) >= 75 && (holders ?? 0) >= 1_000_000;
    add(issuerPattern ? -8 : -25, issuerPattern
      ? `Mint authority held by issuer (${String(mintAuth).slice(0, 8)}…) — expected for an issuer-operated token at this scale`
      : `Mint authority still active (${String(mintAuth).slice(0, 8)}…) — supply can be inflated`);
  }
  if (freezeAuth === null) add(5, 'Freeze authority revoked on-chain — balances cannot be frozen');
  else if (freezeAuth) {
    const issuerPattern = (gtScore ?? 0) >= 75 && (holders ?? 0) >= 1_000_000;
    add(issuerPattern ? -5 : -15, issuerPattern
      ? `Freeze authority held by issuer (${String(freezeAuth).slice(0, 8)}…) — compliance freeze power, standard for regulated stablecoins`
      : `Freeze authority still active (${String(freezeAuth).slice(0, 8)}…) — balances can be frozen`);
  }

  if (typeof holders === 'number') {
    if (holders >= 5000) add(10, `${holders.toLocaleString()} holders — broad distribution`);
    else if (holders >= 500) add(3, `${holders.toLocaleString()} holders — moderate distribution`);
    else add(-12, `Only ${holders.toLocaleString()} holders — thin distribution, easy to move`);
  }
  const top10 = attr.holders?.distribution_percentage?.top_10;
  if (typeof top10 === 'string' || typeof top10 === 'number') {
    const pct = parseFloat(top10);
    if (!Number.isNaN(pct)) {
      if (pct > 50) add(-15, `Top 10 holders control ${pct.toFixed(1)}% of supply — high concentration`);
      else if (pct > 25) add(-6, `Top 10 holders control ${pct.toFixed(1)}% of supply — noticeable concentration`);
      else add(5, `Top 10 holders control ${pct.toFixed(1)}% of supply — healthy spread`);
    }
  }

  const top = market || null;
  if (!top) {
    add(-30, 'No DEX pool found — token is not tradeable on Solana DEXes');
  } else {
    const liq = top.reserveUsd;
    if (liq >= 500_000) add(12, `Top pool liquidity $${fmt(liq)} — deep`);
    else if (liq >= 50_000) add(4, `Top pool liquidity $${fmt(liq)} — workable`);
    else if (liq >= 5_000) add(-10, `Top pool liquidity $${fmt(liq)} — thin, exits will slip`);
    else add(-22, `Top pool liquidity $${fmt(liq)} — dust-level, effectively unexitable at size`);

    const vol24 = top.volume24h;
    const buys = top.buys || 0, sells = top.sells || 0;
    if (vol24 > 0 && liq > 0) {
      const churn = vol24 / liq;
      if (churn > 10) add(-8, `24h volume is ${churn.toFixed(1)}× pool liquidity — churn/wash-trading pattern`);
      else if (churn > 1) add(4, `24h volume $${fmt(vol24)} (${churn.toFixed(1)}× liquidity) — active, plausible flow`);
      else add(-4, `24h volume $${fmt(vol24)} is below pool liquidity — quiet market`);
    }
    if (buys + sells > 20) {
      const ratio = buys / Math.max(1, sells);
      if (ratio > 3) add(-5, `Buy/sell ratio ${ratio.toFixed(1)} (${buys}/${sells}) — one-sided buying, late-entry risk`);
      else if (ratio < 0.34) add(-8, `Buy/sell ratio ${ratio.toFixed(2)} (${buys}/${sells}) — distribution pressure`);
      else add(3, `Buy/sell ratio ${ratio.toFixed(2)} (${buys}/${sells}) — two-sided flow`);
    }
    const ageH = (Date.now() - new Date(top.createdAt).getTime()) / 3.6e6;
    if (ageH < 24) add(-10, `Top pool is ${ageH.toFixed(1)}h old — brand new, highest rug window`);
    else if (ageH < 24 * 7) add(-4, `Top pool is ${(ageH / 24).toFixed(1)}d old — still young`);
    else add(4, `Top pool is ${(ageH / 24).toFixed(0)}d old — survived its early window`);

    const ch24 = top.priceChange24h;
    if (ch24 > 200) add(-10, `Price +${ch24.toFixed(0)}% in 24h — parabolic, chasing is dangerous`);
    else if (ch24 < -50) add(-8, `Price ${ch24.toFixed(0)}% in 24h — in freefall`);
  }

  if (ohlcv?.data?.attributes?.ohlcv_list?.length >= 6) {
    const candles = ohlcv.data.attributes.ohlcv_list;
    const closes = candles.map((c) => c[4]).filter((v) => v > 0);
    if (closes.length >= 6) {
      const recent = closes.slice(0, 6);
      const moves = [];
      for (let i = 1; i < recent.length; i++) moves.push(Math.abs(recent[i - 1] / recent[i] - 1));
      const avgMove = moves.reduce((a, b) => a + b, 0) / moves.length;
      if (avgMove > 0.25) add(-8, `Hourly candles swing ${(avgMove * 100).toFixed(0)}% on average — extreme volatility`);
      else if (avgMove > 0.08) add(-3, `Hourly candles swing ${(avgMove * 100).toFixed(0)}% on average — high volatility`);
      else add(3, `Hourly candles swing ${(avgMove * 100).toFixed(1)}% on average — orderly tape`);
    }
  }

  // A pool younger than 72h has not survived its highest-risk window, no
  // matter how good the other signals look — cap the score and say why.
  if (top) {
    const ageH = (Date.now() - new Date(top.createdAt).getTime()) / 3.6e6;
    if (ageH < 72 && score > 75) {
      reasons.push({ pts: 75 - score, why: `Score capped at 75 — top pool is only ${ageH.toFixed(1)}h old and has not survived its first 72h` });
      score = 75;
    }
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const verdict = score >= 70 ? 'LOWER RISK' : score >= 45 ? 'SPECULATIVE' : score >= 25 ? 'HIGH RISK' : 'AVOID';
  return { score, verdict, reasons };
}

// Constant-product exit estimate: selling `usd` worth into a pool with
// `reserveUsd` total reserves (≈ half on the quote side) moves price by
// roughly x/(reserveQuote + x). Returns estimated slippage %.
export function exitSlippage(reserveUsd, sellUsd) {
  const quoteSide = reserveUsd / 2;
  if (quoteSide <= 0) return 100;
  return (sellUsd / (quoteSide + sellUsd)) * 100;
}

export function fmt(n) {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return n.toFixed(2);
}

export function fmtPrice(p) {
  const n = parseFloat(p);
  if (Number.isNaN(n)) return 'n/a';
  if (n >= 1) return '$' + n.toFixed(4);
  if (n >= 0.01) return '$' + n.toFixed(5);
  return '$' + n.toPrecision(3);
}
