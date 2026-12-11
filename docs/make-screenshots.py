#!/usr/bin/env python3
"""Render README screenshots from real TailGuard JSON output (live data)."""
import json
from PIL import Image, ImageDraw, ImageFont

BG = (11, 15, 20); CARD = (18, 25, 34); LINE = (34, 48, 63)
TEXT = (232, 238, 244); MUTED = (147, 165, 181); ACCENT = (139, 195, 74)
GOOD = (76, 175, 125); WARN = (224, 168, 0); BAD = (224, 82, 82)

def font(size, bold=False):
    for p in ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]:
        try: return ImageFont.truetype(p, size)
        except Exception: pass
    return ImageFont.load_default()

def wrap(d, text, f, maxw):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if d.textlength(t, font=f) <= maxw: cur = t
        else: lines.append(cur); cur = w
    if cur: lines.append(cur)
    return lines

def canvas(w, h, title):
    img = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(img)
    d.text((28, 22), "TailGuard", font=font(26, True), fill=ACCENT)
    d.text((28, 58), title, font=font(15), fill=MUTED)
    return img, d

def card(d, x, y, w, h):
    d.rounded_rectangle([x, y, x + w, y + h], 14, fill=CARD, outline=LINE, width=1)

def vcolor(v): return GOOD if v == "LOWER RISK" else WARN if v == "SPECULATIVE" else BAD

def fmt(n):
    n = float(n)
    return f"{n/1e6:.2f}M" if n >= 1e6 else f"{n/1e3:.1f}K" if n >= 1e3 else f"{n:.2f}"

# --- 1. Token memo ---
t = json.load(open("/tmp/tg-token.json"))
img, d = canvas(1000, 720, f"Token due-diligence — {t['name']} ({t['symbol']})")
card(d, 28, 96, 944, 560)
d.text((52, 116), f"{t['name']} ({t['symbol']})", font=font(24, True), fill=TEXT)
vc = vcolor(t["verdict"])
d.rounded_rectangle([52, 152, 52 + d.textlength(t["verdict"], font=font(15, True)) + 24, 182], 15, fill=(vc[0]//4, vc[1]//4, vc[2]//4))
d.text((64, 157), t["verdict"], font=font(15, True), fill=vc)
d.text((300, 155), f"{t['score']}/100", font=font(17, True), fill=TEXT)
# score bar
d.rounded_rectangle([52, 196, 948, 208], 6, fill=(13, 19, 27))
d.rounded_rectangle([52, 196, 52 + 896 * t["score"] / 100, 208], 6, fill=vc)
y = 222
snap = f"Price ${float(t['priceUsd']):.8f} · GT Score {t['gtScore']} · {t['holders']:,} holders · Mint: {'ACTIVE' if t['mintAuthority'] else 'revoked'} · Freeze: {'ACTIVE' if t['freezeAuthority'] else 'revoked'}"
d.text((52, y), snap, font=font(14), fill=MUTED); y += 24
tp = t["topPool"]
d.text((52, y), f"Top pool {tp['name']} ({tp['dex']}): liquidity ${fmt(tp['reserveUsd'])}, 24h volume ${fmt(tp['volume24h'])}, 24h {tp['priceChange24h']:+.1f}%", font=font(14), fill=MUTED); y += 34
d.text((52, y), "Why this score", font=font(16, True), fill=TEXT); y += 26
for r in t["reasons"][:8]:
    sign = f"{r['pts']:+d}"
    d.text((52, y), sign, font=font(14, True), fill=GOOD if r["pts"] >= 0 else BAD)
    for ln in wrap(d, r["why"], font(14), 820):
        d.text((100, y), ln, font=font(14), fill=TEXT); y += 20
    y += 4
y += 8
d.text((52, y), "Exit liquidity — estimated slippage if you sell", font=font(16, True), fill=TEXT); y += 26
for e in t["exits"]:
    d.text((52, y), f"Sell ${e['sellUsd']:,}  →  {e['slippagePct']}% slippage", font=font(14), fill=TEXT); y += 22
d.text((28, 676), "Data by CoinGecko API · Score is TailGuard's own model · Not financial advice", font=font(13), fill=MUTED)
img.save("docs/screenshots/token-memo.png")

# --- 2. Wallet report ---
w = json.load(open("/tmp/tg-wallet.json"))
img, d = canvas(1000, 560, "Wallet risk report")
card(d, 28, 96, 944, 400)
d.text((52, 116), f"{w['address'][:10]}…{w['address'][-6:]}", font=font(20, True), fill=TEXT)
d.text((52, 148), f"{w['holdingsCount']} holdings · priced value ${w['totalUsd']:,.0f} · SOL {w['solBalance']:.4f} · {w['unpriceableCount']} unpriceable", font=font(15), fill=MUTED)
y = 186
d.text((52, y), "Holdings that carry value", font=font(16, True), fill=TEXT); y += 26
if w["priced"]:
    for h in w["priced"][:6]:
        d.text((52, y), f"• {h.get('symbol','') or h['mint'][:8] + '…'} — ${h['valueUsd']:,.0f} ({h['sharePct']}%)", font=font(14), fill=TEXT); y += 22
else:
    d.text((52, y), "• None could be priced — the wallet is all long-tail dust.", font=font(14), fill=TEXT); y += 22
y += 10
d.text((52, y), f"Unpriceable tail ({w['unpriceableCount']})", font=font(16, True), fill=TEXT); y += 26
for h in w["unpriceable"][:5]:
    d.text((52, y), f"• {h['mint'][:16]}… — {h['amount']:,.0f} units, no market price", font=font(14), fill=MUTED); y += 22
y += 10
d.text((52, y), "Risk flags", font=font(16, True), fill=TEXT); y += 26
for dc in w["deepChecks"][:4]:
    d.text((52, y), f"• {dc.get('symbol','') or dc['mint'][:8] + '…'} — {dc['verdict']} {dc['score']}/100", font=font(14), fill=vcolor(dc["verdict"])); y += 22
d.text((28, 516), "Data by CoinGecko API · Read-only scan, nothing is signed · Not financial advice", font=font(13), fill=MUTED)
img.save("docs/screenshots/wallet-report.png")

# --- 3. Scout ---
s = json.load(open("/tmp/tg-scout.json"))
img, d = canvas(1000, 600, "New-pool scout")
card(d, 28, 96, 944, 440)
passing = [x for x in s["shortlist"] if x["passes"]]
rejected = [x for x in s["shortlist"] if not x["passes"]]
d.text((52, 116), f"Scanned {s['scannedPools']} pools · {s['candidates']} passed the screen · {len(passing)} worth a look", font=font(16, True), fill=TEXT)
y = 152
d.text((52, y), "Worth a look", font=font(16, True), fill=GOOD); y += 26
if passing:
    for x in passing:
        d.text((52, y), f"• {x['pool']} — {x['score']}/100 ({x['verdict']}), liquidity ${fmt(x['liq'])}, volume ${fmt(x['vol'])}, age {x['ageH']:.1f}h", font=font(14), fill=TEXT); y += 22
        d.text((70, y), x["baseMint"], font=font(12), fill=MUTED); y += 24
else:
    d.text((52, y), "• Nothing passed every rule this run — the scout working as intended.", font=font(14), fill=TEXT); y += 22
y += 12
d.text((52, y), "Rejected after deep check", font=font(16, True), fill=BAD); y += 26
for x in rejected[:6]:
    d.text((52, y), f"• {x['pool']} — {x['score']}/100 ({x['verdict']})" + ("" if x["mintRevoked"] else ", mint authority active"), font=font(14), fill=MUTED); y += 22
d.text((28, 556), "Data by CoinGecko API · Scores are TailGuard's own model · Not financial advice", font=font(13), fill=MUTED)
img.save("docs/screenshots/scout.png")
print("screenshots written")
