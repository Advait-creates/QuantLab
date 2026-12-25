import { describe, expect, it } from "vitest";
import { generateSimulatedDataset } from "./simulate";

describe("simulated dataset", () => {
  it("is labeled as simulated and never as real historical data", () => {
    const data = generateSimulatedDataset();
    expect(data.simulated).toBe(true);
    expect(data.label).toBe("Simulated multi-regime market series");
    expect(data.attribution.toLowerCase()).toContain("simulated");
    expect(data.tickers.SPY.length).toBeGreaterThan(1000);
  });
});
