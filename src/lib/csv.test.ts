import { describe, expect, it } from "vitest";
import { parseOhlcvCsv } from "./csv";

function makeCsv(rows: number): string {
  const lines = ["date,open,high,low,close,volume"];
  for (let i = 0; i < rows; i++) {
    const day = String((i % 28) + 1).padStart(2, "0");
    const month = String(Math.floor(i / 28) + 1).padStart(2, "0");
    const px = 100 + i;
    lines.push(`2020-${month}-${day},${px},${px + 1},${px - 1},${px + 0.5},1000`);
  }
  return lines.join("\n");
}

describe("parseOhlcvCsv", () => {
  it("parses standard OHLCV rows and sorts by date", () => {
    const bars = parseOhlcvCsv(makeCsv(32));
    expect(bars).toHaveLength(32);
    expect(bars[0].date < bars[bars.length - 1].date).toBe(true);
    expect(bars[0].open).toBe(100);
  });

  it("accepts mixed-case headers and US dates", () => {
    const lines = ["Date,Open,High,Low,Close,Volume"];
    for (let i = 1; i <= 32; i++) {
      const dd = String(i).padStart(2, "0");
      lines.push(`01/${dd}/2021,10,11,9,10.5,500`);
    }
    const bars = parseOhlcvCsv(lines.join("\n"));
    expect(bars[0].date).toBe("2021-01-01");
    expect(bars[0].close).toBe(10.5);
  });

  it("rejects missing columns", () => {
    expect(() => parseOhlcvCsv("date,close\n2020-01-01,1")).toThrow(/Missing/);
  });
});
