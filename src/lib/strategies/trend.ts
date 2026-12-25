import { sma } from "../math";
import type { Bar, TrendParams } from "../types";

export function trendSignals(bars: Bar[], params: TrendParams): number[] {
  const closes = bars.map((bar) => bar.close);
  const signals = new Array(bars.length).fill(0);
  const fast = Math.max(2, Math.round(params.fastWindow));
  const slow = Math.max(fast + 1, Math.round(params.slowWindow));
  for (let i = 0; i < bars.length; i++) {
    const f = sma(closes, i, fast);
    const s = sma(closes, i, slow);
    if (f === null || s === null) {
      signals[i] = 0;
    } else {
      signals[i] = f > s ? 1 : 0;
    }
  }
  return signals;
}

export function trendWeights(
  bars: Bar[],
  ticker: string,
  params: TrendParams,
): Record<string, number>[] {
  return trendSignals(bars, params).map((signal) => ({ [ticker]: signal }));
}
