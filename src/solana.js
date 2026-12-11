// Read-only Solana JSON-RPC helpers. TailGuard never signs or sends
// transactions; it only reads chain state to cross-check CoinGecko's
// onchain data (mint/freeze authority straight from the mint account,
// wallet token accounts straight from the ledger).

const RPC_URL = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

async function rpc(method, params) {
  const res = await fetch(RPC_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`Solana RPC HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(`Solana RPC error: ${JSON.stringify(json.error).slice(0, 200)}`);
  return { result: json.result, source: `${RPC_URL} :: ${method}` };
}

// Parse an SPL mint account: mintAuthorityOption(4) + mintAuthority(32) +
// supply(8) + decimals(1) + isInitialized(1) + freezeAuthorityOption(4) + freezeAuthority(32)
export async function mintAuthorities(mintAddress) {
  const { result, source } = await rpc('getAccountInfo', [mintAddress, { encoding: 'base64' }]);
  if (!result?.value) return { exists: false, source };
  const buf = Buffer.from(result.value.data[0], 'base64');
  const readAuthority = (offset) => {
    const option = buf.readUInt32LE(offset);
    if (option === 0) return null;
    // base58 encode 32 bytes
    return base58Encode(buf.subarray(offset + 4, offset + 36));
  };
  return {
    exists: true,
    mintAuthority: readAuthority(0),
    supply: buf.readBigUInt64LE(36).toString(),
    decimals: buf[44],
    freezeAuthority: readAuthority(46),
    ownerProgram: result.value.owner,
    source,
  };
}

export async function solBalance(address) {
  const { result, source } = await rpc('getBalance', [address]);
  return { lamports: result.value, sol: result.value / 1e9, source };
}

// All SPL token accounts (both token programs) with a non-zero balance.
export async function tokenAccounts(owner) {
  const holdings = [];
  let source = '';
  for (const programId of [TOKEN_PROGRAM, TOKEN_2022_PROGRAM]) {
    const { result, source: s } = await rpc('getTokenAccountsByOwner', [
      owner,
      { programId },
      { encoding: 'jsonParsed' },
    ]);
    source = s;
    for (const { account } of result.value) {
      const info = account.data.parsed.info;
      const amount = Number(info.tokenAmount.uiAmount || 0);
      if (amount > 0) {
        holdings.push({
          mint: info.mint,
          amount,
          decimals: info.tokenAmount.decimals,
          program: programId === TOKEN_PROGRAM ? 'spl' : 'token-2022',
        });
      }
    }
  }
  return { holdings, source };
}

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58Encode(buf) {
  const digits = [0];
  for (const byte of buf) {
    let carry = byte;
    for (let i = 0; i < digits.length; i++) {
      carry += digits[i] << 8;
      digits[i] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let out = '';
  for (const byte of buf) {
    if (byte === 0) out += '1';
    else break;
  }
  for (let i = digits.length - 1; i >= 0; i--) out += B58[digits[i]];
  return out;
}
