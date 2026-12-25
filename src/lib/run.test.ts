import { describe, expect, it } from "vitest";
import dataset from "../data/market-data.json";
import { runBacktest } from "./run";
import {
  DEFAULT_EXECUTION,
  DEFAULT_PARAMS,
  type MarketDataset,
  type StrategyId,
} from "./types";

const market = dataset as MarketDataset;

describe("all four strategies", () => {
  const strategies: StrategyId[] = [
    "trend",
    "meanReversion",
    "pairs",
    "riskParity",
  ];

  for (const strategy of strategies) {
    it(`runs ${strategy} without lookahead-breaking NaNs`, () => {
      const result = runBacktest({
        dataset: market,
        strategy,
        ticker: "SPY",
        startDate: "2018-01-01",
        endDate: "2020-12-31",
        splitPct: 0.7,
        execution: DEFAULT_EXECUTION,
        params: DEFAULT_PARAMS,
      });
      expect(result.equity.length).toBeGreaterThan(100);
      expect(Number.isFinite(result.full.sharpe)).toBe(true);
      expect(Number.isFinite(result.outOfSample.cagr)).toBe(true);
      expect(result.splitIndex).toBeGreaterThan(10);
    });
  }
});
