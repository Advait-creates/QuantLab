import { olsHedgeRatio, stdev } from "../math";
import type { Bar, PairsParams } from "../types";

export type PairsState = {
  hedgeRatio: number[];
  spread: number[];
  zScore: number[];
  signals: number[];
};

export function rollingHedgeRatio(
  y: number[],
  x: number[],
  lookback: number,
): number[] {
  const out = new Array(y.length).fill(Number.NaN);
  for (let i = lookback - 1; i < y.length; i++) {
    const ys = y.slice(i - lookback + 1, i + 1);
    const xs = x.slice(i - lookback + 1, i + 1);
    const beta = olsHedgeRatio(ys, xs);
    out[i] = beta ?? Number.NaN;
  }
  return out;
}

export function pairsModel(
  barsY: Bar[],
  barsX: Bar[],
  params: PairsParams,
): PairsState {
  const n = Math.min(barsY.length, barsX.length);
  const y = barsY.slice(0, n).map((bar) => bar.close);
  const x = barsX.slice(0, n).map((bar) => bar.close);
  const lookback = Math.max(10, Math.round(params.lookback));
  const hedgeRatio = rollingHedgeRatio(y, x, lookback);
  const spread = new Array(n).fill(Number.NaN);
  const zScore = new Array(n).fill(Number.NaN);
  const signals = new Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(hedgeRatio[i])) continue;
    spread[i] = y[i] - hedgeRatio[i] * x[i];
  }

  let position = 0;
  for (let i = 0; i < n; i++) {
    if (i + 1 < lookback * 2) {
      signals[i] = 0;
      continue;
    }
    const window: number[] = [];
    for (let j = i - lookback + 1; j <= i; j++) {
      if (Number.isFinite(spread[j])) window.push(spread[j]);
    }
    if (window.length < lookback || !Number.isFinite(spread[i])) {
      signals[i] = position;
      continue;
    }
    const mu = window.reduce((a, b) => a + b, 0) / window.length;
    const sd = stdev(window, true);
    const z = sd === 0 ? 0 : (spread[i] - mu) / sd;
    zScore[i] = z;

    if (position === 0) {
      if (z >= params.entryZ) position = -1;
      else if (z <= -params.entryZ) position = 1;
    } else if (Math.abs(z) <= params.exitZ) {
      position = 0;
    } else if (position === 1 && z >= params.entryZ) {
      position = -1;
    } else if (position === -1 && z <= -params.entryZ) {
      position = 1;
    }
    signals[i] = position;
  }

  return { hedgeRatio, spread, zScore, signals };
}

export function pairsWeights(
  barsY: Bar[],
  barsX: Bar[],
  params: PairsParams,
): Record<string, number>[] {
  const model = pairsModel(barsY, barsX, params);
  return model.signals.map((signal, i) => {
    const beta = model.hedgeRatio[i];
    if (!signal || !Number.isFinite(beta) || beta === 0) {
      return { [params.tickerY]: 0, [params.tickerX]: 0 };
    }
    const gross = 1 + Math.abs(beta);
    const wy = (signal * 1) / gross;
    const wx = (-signal * beta) / gross;
    return { [params.tickerY]: wy, [params.tickerX]: wx };
  });
}
