# Solana Meme Coin AI Trading Bot

Independent demo-first Solana meme-coin trading bot with real DexScreener market data, security heuristics, Phantom wallet UI, and gated live mode.

**One process, one port** — frontend dashboard + API served together (Render-ready).

## Features

- **Demo mode** (default): $100 virtual balance, real market prices, simulated buys/sells with fees & slippage, take-profit / stop-loss
- **Live mode**: disabled by default; requires explicit confirmation; never auto-spends without your Phantom approval flow
- Continuous scanning via DexScreener (no API key required)
- Security filters (liquidity, volume, age, pump patterns)
- Mobile-friendly dashboard (Android Chrome)
- Phantom connect button (extension / mobile deep-link path)
- JSON file persistence (positions, trades, settings)
- Emergency stop

**No private keys or seed phrases are ever requested or stored.**

## Quick start (local)

```bash
cp .env.example .env
npm start
```

Open http://localhost:3001

## Deploy on Render

1. Push this repo to GitHub
2. In Render: **New → Web Service** → connect the repo
3. Runtime: **Node**
4. Build command: leave empty or `echo ok`
5. Start command: `node src/index.js`
6. Or use the included `render.yaml` (Blueprint)

Render sets `PORT` automatically. Health check: `/health`

## API (same origin)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check |
| GET | `/api/status` | Full bot status |
| POST | `/api/start` | `{ "mode": "demo" }` |
| POST | `/api/stop` | Stop scanning/trading |
| POST | `/api/emergency-stop` | Halt everything |
| POST | `/api/settings` | Update trade size, TP, SL, etc. |
| POST | `/api/enable-live` | `{ "confirm": "I_UNDERSTAND_THE_RISKS" }` |

## Risk notice

Meme coins are extremely high risk. Demo never uses real funds. Live mode is gated. No profits are guaranteed. Never share your seed phrase.
