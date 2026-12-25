import { sma, zScore } from "../math";
import type { Bar, MeanReversionParams } from "../types";

export function meanReversionSignals(
  bars: Bar[],
  params: MeanReversionParams,
): number[] {
  const closes = bars.map((bar) => bar.close);
  const signals = new Array(bars.length).fill(0);
  let position = 0;
  let entryPrice = 0;
  const lookback = Math.max(5, Math.round(params.lookback));
  const trendWindow = Math.max(10, Math.round(params.trendWindow));

  for (let i = 0; i < bars.length; i++) {
    const z = zScore(closes, i, lookback);
    const trend = sma(closes, i, trendWindow);
    if (z === null || trend === null) {
      signals[i] = 0;
      continue;
    }

    if (position === 0) {
      if (z <= -params.entryZ && closes[i] > trend) {
        position = 1;
        entryPrice = closes[i];
      }
    } else {
      const stopped = closes[i] <= entryPrice * (1 - params.stopLossPct);
      const reverted = z >= -params.exitZ;
      const trendBroken = closes[i] < trend;
      if (stopped || reverted || trendBroken) {
        position = 0;
        entryPrice = 0;
      }
    }
    signals[i] = position;
  }
  return signals;
}

export function meanReversionWeights(
  bars: Bar[],
  ticker: string,
  params: MeanReversionParams,
): Record<string, number>[] {
  return meanReversionSignals(bars, params).map((signal) => ({ [ticker]: signal }));
}
