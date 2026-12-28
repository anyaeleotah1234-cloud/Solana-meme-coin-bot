const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, '..');

const state = {
  running: false,
  mode: 'paper',
  startedAt: null,
  balanceSol: 1,
  startingBalanceSol: 1,
  pnlSol: 0,
  trades: [],
  logs: [],
  positions: [],
  scanned: 0,
  config: {
    tradeSizeSol: 0.05,
    takeProfitPercent: 50,
    stopLossPercent: 25,
    minLiquidityUsd: 10000,
    scanIntervalSeconds: 30
  }
};

let timer = null;

function log(message) {
  const entry = { time: new Date().toISOString(), message };
  state.logs.unshift(entry);
  state.logs = state.logs.slice(0, 100);
  console.log(message);
}

function sendJson(res, code, data) {
  res.writeHead(code, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (chunk) => body += chunk);
    req.on('end', () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch { resolve({}); }
    });
  });
}

function status() {
  return {
    ok: true,
    running: state.running,
    mode: state.mode,
    startedAt: state.startedAt,
    balanceSol: Number(state.balanceSol.toFixed(6)),
    startingBalanceSol: state.startingBalanceSol,
    pnlSol: Number(state.pnlSol.toFixed(6)),
    scanned: state.scanned,
    openPositions: state.positions.length,
    positions: state.positions,
    trades: state.trades.slice(0, 50),
    logs: state.logs.slice(0, 50),
    config: state.config
  };
}

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'solana-meme-coin-bot' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function scan() {
  if (!state.running) return;
  try {
    log('Scanning Solana tokens...');
    const profiles = await getJson('https://api.dexscreener.com/token-profiles/latest/v1');
    const solana = (Array.isArray(profiles) ? profiles : [])
      .filter((p) => p.chainId === 'solana' && p.tokenAddress)
      .slice(0, 10);

    state.scanned += solana.length;

    for (const profile of solana) {
      if (!state.running) return;
      if (state.positions.some((p) => p.address === profile.tokenAddress)) continue;
      if (state.positions.length >= 3) break;
      if (state.balanceSol < state.config.tradeSizeSol) break;

      const data = await getJson(
        'https://api.dexscreener.com/latest/dex/tokens/' + profile.tokenAddress
      );
      const pairs = (data.pairs || []).filter((p) => p.chainId === 'solana');
      if (!pairs.length) continue;

      pairs.sort((a, b) => ((b.liquidity && b.liquidity.usd) || 0) - ((a.liquidity && a.liquidity.usd) || 0));
      const pair = pairs[0];
      const liquidity = (pair.liquidity && pair.liquidity.usd) || 0;
      const price = Number(pair.priceUsd || 0);
      if (!price || liquidity < state.config.minLiquidityUsd) continue;

      const symbol = (pair.baseToken && pair.baseToken.symbol) || 'UNKNOWN';
      const position = {
        id: Date.now() + '-' + profile.tokenAddress.slice(0, 6),
        symbol,
        address: profile.tokenAddress,
        entryPriceUsd: price,
        currentPriceUsd: price,
        sizeSol: state.config.tradeSizeSol,
        liquidityUsd: liquidity,
        openedAt: new Date().toISOString(),
        url: pair.url || ''
      };

      state.balanceSol -= position.sizeSol;
      state.positions.push(position);
      log('PAPER BUY ' + symbol + ' for ' + position.sizeSol + ' SOL');
      break;
    }

    await checkPositions();
  } catch (err) {
    log('Scan error: ' + err.message);
  }
}

async function checkPositions() {
  for (const position of [...state.positions]) {
    try {
      const data = await getJson(
        'https://api.dexscreener.com/latest/dex/tokens/' + position.address
      );
      const pairs = (data.pairs || []).filter((p) => p.chainId === 'solana');
      if (!pairs.length) continue;
      pairs.sort((a, b) => ((b.liquidity && b.liquidity.usd) || 0) - ((a.liquidity && a.liquidity.usd) || 0));
      const price = Number(pairs[0].priceUsd || 0);
      if (!price) continue;

      position.currentPriceUsd = price;
      const change = ((price - position.entryPriceUsd) / position.entryPriceUsd) * 100;
      position.changePercent = Number(change.toFixed(2));

      if (change >= state.config.takeProfitPercent || change <= -state.config.stopLossPercent) {
        const returned = position.sizeSol * (1 + change / 100);
        const pnl = returned - position.sizeSol;
        state.balanceSol += returned;
        state.pnlSol += pnl;
        state.positions = state.positions.filter((p) => p.id !== position.id);
        state.trades.unshift({
          ...position,
          exitPriceUsd: price,
          pnlSol: Number(pnl.toFixed(6)),
          closedAt: new Date().toISOString(),
          reason: change >= 0 ? 'take-profit' : 'stop-loss'
        });
        log('PAPER SELL ' + position.symbol + ' ' + change.toFixed(2) + '%');
      }
    } catch (err) {
      log('Position check error: ' + err.message);
    }
  }
}

function startBot() {
  if (state.running) return;
  state.running = true;
  state.startedAt = new Date().toISOString();
  log('Bot started in paper mode. No real money is being traded.');
  scan();
  timer = setInterval(scan, state.config.scanIntervalSeconds * 1000);
}

function stopBot() {
  state.running = false;
  if (timer) clearInterval(timer);
  timer = null;
  log('Bot stopped.');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'OPTIONS') return sendJson(res, 200, { ok: true });

  if (url.pathname === '/api/health' || url.pathname
ame === '/health') {
    return sendJson(res, 200, { ok: true, running: state.running });
  }
  if (url.pathname === '/api/state') {
    return sendJson(res, 200, state);
  }
  if (url.pathname === '/api/start' && req.method === 'POST') {
    startBot();
    return sendJson(res, 200, state);
  }
  if (url.pathname === '/api/stop' && req.method === 'POST') {
    stopBot();
    return sendJson(res, 200, state);
  }
  if (url.pathname === '/api/config' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      try {
        const data = JSON.parse(body || '{}');
        for (const k of Object.keys(state.config)) {
          if (data[k] !== undefined && !isNaN(Number(data[k]))) {
            state.config[k] = Number(data[k]);
          }
        }
      } catch (e) {}
      sendJson(res, 200, state);
    });
    return;
  }
  if (url.pathname === '/' || url.pathname === '/index.html') {
    try {
      const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(html);
    } catch (e) {
      return sendJson(res, 200, { ok: true, running: state.running });
    }
  }
  return sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => {
  log('Server running on port ' + PORT);
});
