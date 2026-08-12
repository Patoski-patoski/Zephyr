import { create } from "zustand";
import { persist } from "zustand/middleware";

interface DefaultRiskState {
  maxDrawdownPct: string;
  maxTradeSizePct: string;
  maxLossPct: string;
  takeProfitPct: string;
  slippagePct: string;
  setFromSettings: (params: {
    maxDrawdownPct: string;
    maxTradeSizePct: string;
    maxLossPct: string;
    takeProfitPct: string;
    slippagePct: string;
  }) => void;
}

export const useDefaultRiskStore = create<DefaultRiskState>()(
  persist(
    (set) => ({
      maxDrawdownPct: "20",
      maxTradeSizePct: "5",
      maxLossPct: "10",
      takeProfitPct: "20",
      slippagePct: "0.5%",
      setFromSettings: (params) => set(params),
    }),
    {
      name: "zephyr-default-risk-v2",
    },
  ),
);
