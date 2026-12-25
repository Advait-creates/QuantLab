import { returnsFromPrices, stdev } from "../math";
import type { Bar, RiskParityParams } from "../types";

export const RISK_PARITY_TICKERS = ["SPY", "TLT", "GLD"] as const;

export function inverseVolWeights(
  barsByTicker: Record<string, Bar[]>,
  tickers: string[],
  endIndex: number,
  lookback: number,
): Record<string, number> {
  const inv: Record<string, number> = {};
  let sum = 0;
  for (const ticker of tickers) {
    const closes = barsByTicker[ticker].map((bar) => bar.close);
    if (endIndex < lookback) {
      inv[ticker] = 0;
      continue;
    }
    const rets = returnsFromPrices(closes.slice(endIndex - lookback, endIndex + 1));
    const vol = stdev(rets, true);
    const value = vol > 1e-8 ? 1 / vol : 0;
    inv[ticker] = value;
    sum += value;
  }
  const weights: Record<string, number> = {};
  for (const ticker of tickers) {
    weights[ticker] = sum === 0 ? 0 : inv[ticker] / sum;
  }
  return weights;
}

export function riskParityWeights(
  barsByTicker: Record<string, Bar[]>,
  params: RiskParityParams,
  tickers: string[] = [...RISK_PARITY_TICKERS],
): Record<string, number>[] {
  const n = barsByTicker[tickers[0]].length;
  const lookback = Math.max(10, Math.round(params.volLookback));
  const rebalance = Math.max(1, Math.round(params.rebalanceDays));
  const out: Record<string, number>[] = [];
  let current: Record<string, number> = Object.fromEntries(
    tickers.map((ticker) => [ticker, 0]),
  );

  for (let i = 0; i < n; i++) {
    if (i >= lookback && (i === lookback || (i - lookback) % rebalance === 0)) {
      current = inverseVolWeights(barsByTicker, tickers, i, lookback);
    }
    out.push({ ...current });
  }
  return out;
}
