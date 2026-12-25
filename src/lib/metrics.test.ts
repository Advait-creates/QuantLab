import { describe, expect, it } from "vitest";
import {
  cagr,
  maxDrawdown,
  sharpeRatio,
  sortinoRatio,
  totalReturn,
} from "./metrics";

describe("metrics math", () => {
  it("computes total return and CAGR on a doubling path", () => {
    const equity = [1];
    for (let i = 0; i < 252; i++) equity.push(equity[i] * Math.pow(2, 1 / 252));
    expect(totalReturn(equity)).toBeCloseTo(1, 6);
    expect(cagr(equity)).toBeCloseTo(1, 5);
  });

  it("computes Sharpe from a constant positive drift", () => {
    const returns = Array.from({ length: 252 }, () => 0.001);
    const sharpe = sharpeRatio(returns);
    expect(sharpe).toBeGreaterThan(10);
  });

  it("Sortino ignores upside volatility", () => {
    const mixed = [0.02, -0.01, 0.03, -0.01, 0.02, -0.005];
    const sortino = sortinoRatio(mixed);
    const sharpe = sharpeRatio(mixed);
    expect(sortino).toBeGreaterThan(sharpe);
  });

  it("computes max drawdown and duration", () => {
    const equity = [1, 1.2, 1.1, 0.9, 0.95, 1.3];
    const dd = maxDrawdown(equity);
    expect(dd.maxDrawdown).toBeCloseTo((1.2 - 0.9) / 1.2, 8);
    expect(dd.maxDrawdownDuration).toBe(3);
  });
});
