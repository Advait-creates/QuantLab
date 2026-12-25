import { describe, expect, it } from "vitest";
import { runEngine } from "./backtest";
import { trendSignals, trendWeights } from "../strategies/trend";
import type { Bar, ExecutionConfig } from "../types";
import { DEFAULT_EXECUTION } from "../types";

function makeBars(n: number, start = 100, drift = 0.001): Bar[] {
  const bars: Bar[] = [];
  let px = start;
  const date = new Date("2020-01-02T00:00:00Z");
  for (let i = 0; i < n; i++) {
    while (date.getUTCDay() === 0 || date.getUTCDay() === 6) {
      date.setUTCDate(date.getUTCDate() + 1);
    }
    const open = px;
    px = px * (1 + drift + Math.sin(i / 7) * 0.01);
    const close = px;
    bars.push({
      date: date.toISOString().slice(0, 10),
      open,
      high: Math.max(open, close) * 1.002,
      low: Math.min(open, close) * 0.998,
      close,
      volume: 1_000_000,
    });
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return bars;
}

const quiet: ExecutionConfig = {
  ...DEFAULT_EXECUTION,
  slippageBps: 0,
  commissionBps: 0,
  volTarget: 0,
  maxLeverage: 1,
  maxPosition: 1,
  maxDrawdownStop: 0,
};

describe("zero lookahead", () => {
  it("does not change signals or trades up to t when future bars are mutated", () => {
    const bars = makeBars(180);
    const t = 120;
    const params = { fastWindow: 5, slowWindow: 20 };
    const signals = trendSignals(bars, params);
    const weights = trendWeights(bars, "SPY", params);
    const base = runEngine({
      seriesByTicker: { SPY: bars },
      tickers: ["SPY"],
      targetWeights: weights,
      signals,
      benchmarkBars: bars,
      config: quiet,
      splitPct: 0.7,
    });

    const mutated = bars.map((bar, i) =>
      i > t
        ? {
            ...bar,
            open: bar.open * 1.8,
            high: bar.high * 1.8,
            low: bar.low * 1.8,
            close: bar.close * 1.8,
          }
        : bar,
    );
    const mutatedSignals = trendSignals(mutated, params);
    const mutatedWeights = trendWeights(mutated, "SPY", params);
    const after = runEngine({
      seriesByTicker: { SPY: mutated },
      tickers: ["SPY"],
      targetWeights: mutatedWeights,
      signals: mutatedSignals,
      benchmarkBars: mutated,
      config: quiet,
      splitPct: 0.7,
    });

    expect(mutatedSignals.slice(0, t + 1)).toEqual(signals.slice(0, t + 1));
    const cutoff = bars[t].date;
    const tradesUntilT = base.trades.filter((trade) => trade.date <= cutoff);
    const mutatedUntilT = after.trades.filter((trade) => trade.date <= cutoff);
    expect(mutatedUntilT).toEqual(tradesUntilT);
    expect(after.signals.slice(0, t + 1)).toEqual(base.signals.slice(0, t + 1));
  });
});

describe("friction accounting", () => {
  it("subtracts slippage and commission from equity", () => {
    const bars = makeBars(80, 100, 0);
    const signals = bars.map(() => 1);
    const weights = bars.map(() => ({ SPY: 1 }));
    const free = runEngine({
      seriesByTicker: { SPY: bars },
      tickers: ["SPY"],
      targetWeights: weights,
      signals,
      benchmarkBars: bars,
      config: quiet,
      splitPct: 0.7,
    });
    const costly = runEngine({
      seriesByTicker: { SPY: bars },
      tickers: ["SPY"],
      targetWeights: weights,
      signals,
      benchmarkBars: bars,
      config: { ...quiet, slippageBps: 10, commissionBps: 5 },
      splitPct: 0.7,
    });

    expect(costly.trades.length).toBeGreaterThan(0);
    const friction = costly.trades.reduce(
      (acc, trade) => acc + trade.slippage + trade.commission,
      0,
    );
    expect(friction).toBeGreaterThan(0);
    expect(costly.full.totalFriction).toBeCloseTo(friction, 10);
    expect(costly.equity.at(-1)!.equity).toBeLessThan(free.equity.at(-1)!.equity);
  });
});
