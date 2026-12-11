// TailGuard web dashboard: token checker, wallet report, and scout feed.
// Plain Node http server, no dependencies. Run: node cli.js serve

import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { checkToken, checkWallet, scout, memoMarkdown, walletMarkdown, scoutMarkdown } from './agent.js';
import { MODE } from './coingecko.js';

const page = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

function send(res, status, type, body) {
  res.writeHead(status, { 'content-type': type });
  res.end(body);
}

export function serve(port = 4173) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    try {
      if (url.pathname === '/') return send(res, 200, 'text/html; charset=utf-8', page);
      if (url.pathname === '/api/mode') return send(res, 200, 'application/json', JSON.stringify({ mode: MODE }));
      if (url.pathname === '/api/check') {
        const address = url.searchParams.get('address') || '';
        if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return send(res, 400, 'application/json', JSON.stringify({ error: 'Enter a valid Solana token mint address.' }));
        const r = await checkToken(address);
        return send(res, 200, 'application/json', JSON.stringify({ report: r, markdown: memoMarkdown(r) }));
      }
      if (url.pathname === '/api/wallet') {
        const address = url.searchParams.get('address') || '';
        if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return send(res, 400, 'application/json', JSON.stringify({ error: 'Enter a valid Solana wallet address.' }));
        const r = await checkWallet(address);
        return send(res, 200, 'application/json', JSON.stringify({ report: r, markdown: walletMarkdown(r) }));
      }
      if (url.pathname === '/api/scout') {
        const r = await scout();
        return send(res, 200, 'application/json', JSON.stringify({ report: r, markdown: scoutMarkdown(r) }));
      }
      return send(res, 404, 'text/plain', 'Not found');
    } catch (err) {
      return send(res, 500, 'application/json', JSON.stringify({ error: String(err.message || err) }));
    }
  });
  server.listen(port, () => console.log(`TailGuard dashboard: http://localhost:${port}  (CoinGecko mode: ${MODE})`));
  return server;
}
