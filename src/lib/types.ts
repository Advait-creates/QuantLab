export type Bar = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type TickerSeries = Bar[];

export type MarketDataset = {
  source: string;
  sourceUrl: string;
  attribution: string;
  simulated: boolean;
  label: string;
  startDate: string;
  endDate: string;
  fetchedAt: string;
  tickers: Record<string, TickerSeries>;
};

export type StrategyId =
  | "trend"
  | "meanReversion"
  | "pairs"
  | "riskParity";

export type ExecutionConfig = {
  slippageBps: number;
  commissionBps: number;
  volTarget: number;
  volLookback: number;
  maxLeverage: number;
  maxPosition: number;
  maxDrawdownStop: number;
  initialCapital: number;
};

export type TrendParams = {
  fastWindow: number;
  slowWindow: number;
};

export type MeanReversionParams = {
  lookback: number;
  entryZ: number;
  exitZ: number;
  trendWindow: number;
  stopLossPct: number;
};

export type PairsParams = {
  lookback: number;
  entryZ: number;
  exitZ: number;
  tickerY: string;
  tickerX: string;
};

export type RiskParityParams = {
  volLookback: number;
  rebalanceDays: number;
};

export type StrategyParams = {
  trend: TrendParams;
  meanReversion: MeanReversionParams;
  pairs: PairsParams;
  riskParity: RiskParityParams;
};

export type Trade = {
  date: string;
  ticker: string;
  side: "BUY" | "SELL";
  shares: number;
  price: number;
  notional: number;
  slippage: number;
  commission: number;
  reason: string;
};

export type EquityPoint = {
  date: string;
  equity: number;
  benchmark: number;
  drawdown: number;
  inSample: boolean;
};

export type PeriodMetrics = {
  totalReturn: number;
  cagr: number;
  annualizedVol: number;
  sharpe: number;
  sortino: number;
  calmar: number;
  maxDrawdown: number;
  maxDrawdownDuration: number;
  winRate: number;
  profitFactor: number;
  annualizedTurnover: number;
  totalFriction: number;
  alpha: number;
  beta: number;
  trades: number;
  closedTrades: number;
};

export type BacktestResult = {
  dates: string[];
  equity: EquityPoint[];
  trades: Trade[];
  weights: Record<string, number>[];
  signals: number[];
  splitDate: string;
  splitIndex: number;
  full: PeriodMetrics;
  inSample: PeriodMetrics;
  outOfSample: PeriodMetrics;
  monthlyReturns: { year: number; month: number; value: number }[];
};

export type SweepCell = {
  x: number;
  y: number;
  sharpe: number | null;
};

export type SweepResult = {
  xLabel: string;
  yLabel: string;
  xValues: number[];
  yValues: number[];
  cells: SweepCell[];
  period: "oos" | "full";
};

export const TICKERS = [
  "SPY",
  "QQQ",
  "IWM",
  "TLT",
  "GLD",
  "XLK",
  "XLF",
  "XLE",
] as const;

export const DEFAULT_EXECUTION: ExecutionConfig = {
  slippageBps: 5,
  commissionBps: 1,
  volTarget: 0.1,
  volLookback: 20,
  maxLeverage: 1,
  maxPosition: 1,
  maxDrawdownStop: 0.25,
  initialCapital: 100_000,
};

export const DEFAULT_PARAMS: StrategyParams = {
  trend: { fastWindow: 20, slowWindow: 100 },
  meanReversion: {
    lookback: 20,
    entryZ: 1.5,
    exitZ: 0.25,
    trendWindow: 100,
    stopLossPct: 0.08,
  },
  pairs: {
    lookback: 60,
    entryZ: 2,
    exitZ: 0.5,
    tickerY: "SPY",
    tickerX: "QQQ",
  },
  riskParity: { volLookback: 60, rebalanceDays: 21 },
};
