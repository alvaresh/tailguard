// Smoke test: exercises the live CoinGecko + Solana paths end to end.
// Run: node test/smoke.js
import { checkToken, checkWallet, scout } from '../src/agent.js';

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const DEMO_WALLET = 'Ck1fE9rmaMjRbMB1LBaeprAu9CbJrD5kqd5s855atXmT'; // builder's own Solana wallet

let failures = 0;
const ok = (cond, label) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`); if (!cond) failures++; };

const t = await checkToken(USDC);
ok(t.symbol === 'USDC', `token check identifies USDC (got ${t.symbol})`);
ok(t.score >= 60, `USDC scores as lower risk (got ${t.score})`);
ok(t.mintAuthority === null || typeof t.mintAuthority === 'string', 'mint authority read on-chain');
ok(t.exits.length === 4 && t.exits[3].slippagePct < 5, `USDC $5K exit slippage is small (got ${t.exits[3].slippagePct}%)`);
ok(t.sources.length >= 2, 'memo carries sources');

const w = await checkWallet(DEMO_WALLET);
ok(w.holdingsCount >= 0, `wallet scan completes (${w.holdingsCount} holdings)`);
ok(w.sources.length >= 1, 'wallet report carries sources');

const s = await scout();
ok(s.scannedPools > 0, `scout scans pools (got ${s.scannedPools})`);
ok(Array.isArray(s.shortlist), 'scout returns a shortlist');

console.log(failures === 0 ? '\nAll smoke tests passed.' : `\n${failures} failure(s).`);
process.exit(failures === 0 ? 0 : 1);
