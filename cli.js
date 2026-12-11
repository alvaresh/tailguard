#!/usr/bin/env node
// TailGuard CLI.
//   node cli.js check <token-mint>        due-diligence memo (Markdown)
//   node cli.js wallet <wallet-address>   wallet risk report (Markdown)
//   node cli.js scout [--watch <seconds>] new-pool scout
//   node cli.js serve [--port 4173]       web dashboard
// Add --json to check/wallet/scout for machine-readable output.

import { checkToken, checkWallet, scout, memoMarkdown, walletMarkdown, scoutMarkdown } from './src/agent.js';
import { serve } from './src/server.js';
import { MODE } from './src/coingecko.js';

const [cmd, arg, ...rest] = process.argv.slice(2);
const json = rest.includes('--json') || arg === '--json';

async function main() {
  switch (cmd) {
    case 'check': {
      if (!arg) throw new Error('Usage: node cli.js check <token-mint-address>');
      const r = await checkToken(arg);
      console.log(json ? JSON.stringify(r, null, 2) : memoMarkdown(r));
      break;
    }
    case 'wallet': {
      if (!arg) throw new Error('Usage: node cli.js wallet <wallet-address>');
      const r = await checkWallet(arg);
      console.log(json ? JSON.stringify(r, null, 2) : walletMarkdown(r));
      break;
    }
    case 'scout': {
      const watchIdx = process.argv.indexOf('--watch');
      const run = async () => {
        const r = await scout();
        console.log(json ? JSON.stringify(r, null, 2) : scoutMarkdown(r));
      };
      await run();
      if (watchIdx !== -1) {
        const secs = Math.max(30, parseInt(process.argv[watchIdx + 1] || '300', 10));
        console.log(`\nWatching — re-running every ${secs}s. Ctrl+C to stop.`);
        setInterval(() => run().catch((e) => console.error('scout error:', e.message)), secs * 1000);
      }
      break;
    }
    case 'serve': {
      const portIdx = process.argv.indexOf('--port');
      serve(portIdx !== -1 ? parseInt(process.argv[portIdx + 1], 10) : 4173);
      break;
    }
    default:
      console.log(`TailGuard — Solana long-tail token risk agent (CoinGecko mode: ${MODE})

Usage:
  node cli.js check <token-mint>          due-diligence memo
  node cli.js wallet <wallet-address>     wallet risk report
  node cli.js scout [--watch <seconds>]   new-pool scout
  node cli.js serve [--port 4173]         web dashboard
  (add --json for machine-readable output)`);
  }
}

main().catch((err) => { console.error('Error:', err.message); process.exit(1); });
