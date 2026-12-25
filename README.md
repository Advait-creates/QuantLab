# QuantLab

QuantLab is an interactive quantitative strategy backtester with next-bar execution, slippage, walk-forward validation, and risk analytics.

The app is a static Next.js dashboard. Backtests run in the browser. No API keys and no database are required.

## What it does

- Loads bundled daily OHLCV for `SPY`, `QQQ`, `IWM`, `TLT`, `GLD`, `XLK`, `XLF`, and `XLE` from 2018-01-02 through the latest bar in `src/data/market-data.json`.
- Accepts a user CSV with `date,open,high,low,close,volume`.
- Runs four strategies: dual-SMA trend, z-score mean reversion, pairs trading, and SPY/TLT/GLD risk parity.
- Reports full-period, in-sample, and out-of-sample metrics against SPY buy-and-hold.

## Data

`scripts/fetch-data.ts` first tries Stooq daily CSVs (`https://stooq.com/q/d/l/?s=spy.us&i=d` and the other tickers). If Stooq is blocked, it falls back to the Yahoo Finance chart API and labels the dataset as real Yahoo Finance history. If both live sources fail, it writes a **Simulated multi-regime market series**. Simulated data is never labeled as real historical market data.

Refresh the bundled file:

```bash
npm run fetch-data
```

The current snapshot in this repository is real Yahoo Finance daily OHLCV, used because the Stooq CSV endpoint returned a browser-verification challenge from this environment.

## Execution model

- A signal computed from bar `t` close is executed at bar `t+1` open.
- Buys fill at `open * (1 + slippage)`; sells fill at `open * (1 - slippage)`.
- Commission is charged on traded notional.
- Volatility targeting scales gross exposure by `targetVol / realizedVol`, capped by max leverage (`<= 1.5`) and max position size.
- A drawdown circuit breaker flattens the book for the rest of the test once peak-to-trough loss reaches the configured threshold.
- Walk-forward split defaults to 70% in-sample / 30% out-of-sample. Metrics are computed separately so overfitting is visible.

## Strategies

**Trend.** Long when the fast SMA is above the slow SMA, otherwise flat. Engine-level volatility targeting scales the position.

**Mean reversion.** Long when the rolling z-score is below `-entryZ` and price is above a trend SMA. Exit when z-score recovers, the trend filter breaks, or a stop-loss is hit.

**Pairs.** Rolling OLS hedge ratio of Y on X. Trade the spread z-score with dollar/beta-normalized long/short weights.

**Risk parity.** Inverse-volatility weights across SPY, TLT, and GLD, rebalanced on a fixed schedule.

## Metrics

Using 252 trading days and a zero risk-free rate:

- Total return: `E_T / E_0 - 1`
- CAGR: `(E_T / E_0) ^ (252 / n) - 1`
- Annualized volatility: `stdev(daily returns) * sqrt(252)`
- Sharpe: `mean(r) / stdev(r) * sqrt(252)`
- Sortino: `mean(r) / downside deviation * sqrt(252)`
- Max drawdown: largest peak-to-trough decline; duration is the longest stretch below a prior peak
- Calmar: `CAGR / max drawdown`
- Win rate and profit factor from closed round-trips
- Annualized turnover: traded notional / average equity / years
- Alpha and beta versus SPY buy-and-hold from an OLS regression of daily returns

The parameter heatmap shows out-of-sample Sharpe across a 2D grid so fragile peaks are easy to spot.

## Local development

Use Node.js 22.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Checks

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

GitHub Actions runs the same commands on Node 22.

## Deploy on Vercel

Import this repository and keep the default Next.js settings. No environment variables are required.

## Disclaimer

Historical simulation for quantitative research and education only; not financial advice.
