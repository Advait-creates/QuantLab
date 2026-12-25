import { describe, expect, it } from "vitest";
import type { Bar } from "../types";
import { trendSignals } from "./trend";
import { meanReversionSignals } from "./meanReversion";
import { pairsModel, rollingHedgeRatio } from "./pairs";
import { inverseVolWeights, riskParityWeights } from "./riskParity";

function barsFromCloses(closes: number[], tickerSeed = 0): Bar[] {
  return closes.map((close, i) => {
    const date = new Date(Date.UTC(2020, 0, 2 + i));
    return {
      date: date.toISOString().slice(0, 10),
      open: close,
      high: close * 1.01,
      low: close * 0.99,
      close,
      volume: 1000 + tickerSeed,
    };
  });
}

describe("trend strategy", () => {
  it("goes long after the fast SMA crosses above the slow SMA", () => {
    const closes = [
      ...Array.from({ length: 30 }, (_, i) => 100 - i * 0.2),
      ...Array.from({ length: 40 }, (_, i) => 94 + i * 0.8),
    ];
    const signals = trendSignals(barsFromCloses(closes), {
      fastWindow: 5,
      slowWindow: 20,
    });
    expect(signals.slice(0, 20).every((s) => s === 0)).toBe(true);
    expect(signals.at(-1)).toBe(1);
  });
});

describe("mean reversion strategy", () => {
  it("enters on a negative z-score pullback inside an uptrend", () => {
    const closes: number[] = [];
    for (let i = 0; i < 100; i++) closes.push(50 + i);
    for (let i = 0; i < 40; i++) closes.push(150 + Math.sin(i / 3) * 0.4);
    for (let i = 0; i < 20; i++) closes.push(150);
    const signals = meanReversionSignals(barsFromCloses(closes), {
      lookback: 20,
      entryZ: 1.2,
      exitZ: 0.2,
      trendWindow: 50,
      stopLossPct: 0.2,
    });
    expect(signals.some((s) => s === 1)).toBe(true);
  });
});

describe("pairs hedge ratio", () => {
  it("recovers a known linear hedge ratio", () => {
    const x = Array.from({ length: 80 }, (_, i) => 50 + i * 0.3);
    const y = x.map((v) => 2 * v + 5);
    const beta = rollingHedgeRatio(y, x, 40);
    expect(beta[79]).toBeCloseTo(2, 6);
  });

  it("emits a spread dislocation signal", () => {
    const x = Array.from({ length: 160 }, (_, i) => 100 + Math.sin(i / 8));
    const y = x.map((v, i) => v + 0.2 + (i > 130 ? 8 : 0));
    const model = pairsModel(barsFromCloses(y), barsFromCloses(x, 1), {
      lookback: 30,
      entryZ: 1.5,
      exitZ: 0.4,
      tickerY: "Y",
      tickerX: "X",
    });
    expect(model.signals.some((s) => s !== 0)).toBe(true);
  });
});

describe("risk parity", () => {
  it("assigns higher weight to the lower-volatility asset", () => {
    const n = 90;
    const spy = barsFromCloses(Array.from({ length: n }, (_, i) => 100 + Math.sin(i) * 4));
    const tlt = barsFromCloses(Array.from({ length: n }, (_, i) => 100 + Math.sin(i) * 0.5));
    const gld = barsFromCloses(Array.from({ length: n }, (_, i) => 100 + Math.sin(i) * 2));
    const weights = inverseVolWeights({ SPY: spy, TLT: tlt, GLD: gld }, ["SPY", "TLT", "GLD"], 80, 40);
    expect(weights.TLT).toBeGreaterThan(weights.SPY);
    const path = riskParityWeights(
      { SPY: spy, TLT: tlt, GLD: gld },
      { volLookback: 40, rebalanceDays: 10 },
    );
    const last = path.at(-1)!;
    expect(last.SPY + last.TLT + last.GLD).toBeCloseTo(1, 6);
  });
});
