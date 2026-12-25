export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}

export function stdev(values: number[], sample = true): number {
  if (values.length < 2) return 0;
  const mu = mean(values);
  let acc = 0;
  for (const value of values) {
    const d = value - mu;
    acc += d * d;
  }
  const denom = sample ? values.length - 1 : values.length;
  return Math.sqrt(acc / denom);
}

export function sma(values: number[], endIndex: number, window: number): number | null {
  if (window <= 0 || endIndex + 1 < window) return null;
  let sum = 0;
  for (let i = endIndex - window + 1; i <= endIndex; i++) sum += values[i];
  return sum / window;
}

export function rollingStdev(
  values: number[],
  endIndex: number,
  window: number,
): number | null {
  if (window <= 1 || endIndex + 1 < window) return null;
  const slice = values.slice(endIndex - window + 1, endIndex + 1);
  return stdev(slice, true);
}

export function zScore(
  values: number[],
  endIndex: number,
  window: number,
): number | null {
  const mu = sma(values, endIndex, window);
  const sd = rollingStdev(values, endIndex, window);
  if (mu === null || sd === null || sd === 0) return null;
  return (values[endIndex] - mu) / sd;
}

export function returnsFromPrices(prices: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < prices.length; i++) {
    const prev = prices[i - 1];
    out.push(prev === 0 ? 0 : prices[i] / prev - 1);
  }
  return out;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function olsHedgeRatio(y: number[], x: number[]): number | null {
  if (y.length !== x.length || y.length < 3) return null;
  const mx = mean(x);
  const my = mean(y);
  let cov = 0;
  let vx = 0;
  for (let i = 0; i < x.length; i++) {
    const dx = x[i] - mx;
    cov += dx * (y[i] - my);
    vx += dx * dx;
  }
  if (vx === 0) return null;
  return cov / vx;
}

export function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
