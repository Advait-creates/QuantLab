import { Dashboard } from "@/components/Dashboard";
import { loadMarketDataset } from "@/lib/data";

export default function Home() {
  const dataset = loadMarketDataset();
  return <Dashboard dataset={dataset} />;
}
