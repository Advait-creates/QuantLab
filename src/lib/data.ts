import dataset from "@/data/market-data.json";
import type { MarketDataset } from "./types";

export function loadMarketDataset(): MarketDataset {
  return dataset as MarketDataset;
}
