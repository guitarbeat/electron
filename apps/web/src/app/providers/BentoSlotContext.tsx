import { createContext, useContext } from "react";
import type { MainTab } from "@/shared/types";
import type {
  BentoSortChipConfig,
  BentoStatTileConfig,
  MagicToggleOption,
  SortOrder,
} from "@/components/ui";

export interface BentoSlotConfig {
  ariaLabel?: string;
  stats?: BentoStatTileConfig[];
  sorts?: BentoSortChipConfig[];
  activeSortOrder?: SortOrder;
  onSortChange?(order: SortOrder): void;
  viewModes?: MagicToggleOption<string>[];
  activeViewMode?: string;
  onViewModeChange?: (mode: string) => void;
  viewModeAriaLabel?: string;
}

export type RegisteredBentoSlotConfig = BentoSlotConfig;

export interface BentoSlotContextValue {
  activeTab: MainTab;
  registerTabConfig: (tab: MainTab, config: RegisteredBentoSlotConfig) => void;
  searchPortalEl: HTMLDivElement | null;
}

export const BentoSlotContext = createContext<BentoSlotContextValue | null>(
  null,
);

export function useBentoSlot(): BentoSlotContextValue {
  const ctx = useContext(BentoSlotContext);
  if (!ctx) {
    throw new Error("useBentoSlot must be used within AppWorkspaceShell");
  }
  return ctx;
}
