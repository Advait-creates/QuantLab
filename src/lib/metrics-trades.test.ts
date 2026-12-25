import { describe, expect, it } from "vitest";
import { tradeStats } from "./metrics";
import type { Trade } from "./types";

function trade(partial: Partial<Trade> & Pick<Trade, "side" | "shares" | "price">): Trade {
  return {
    date: "2020-01-02",
    ticker: "SPY",
    notional: partial.shares * partial.price,
    slippage: 0,
    commission: 0,
    reason: "rebalance",
    ...partial,
  };
}

describe("round-trip trade stats", () => {
  it("counts a completed long winner as one closed trade", () => {
    const stats = tradeStats([
      trade({ side: "BUY", shares: 1, price: 100 }),
      trade({ side: "BUY", shares: 0.1, price: 101 }),
      trade({ side: "SELL", shares: 1.1, price: 120 }),
    ]);
    expect(stats.closedTrades).toBe(1);
    expect(stats.winRate).toBe(1);
    expect(stats.profitFactor).toBe(Number.POSITIVE_INFINITY);
  });
});
