"use client";

import type { QueryClient } from "@tanstack/react-query";
import {
  CAMPAIGN_WIZARD_STORAGE_PREFIX,
  useCampaignWizardStore,
} from "@/stores/campaign-wizard-store";

function clearCampaignWizardStorage() {
  if (typeof window === "undefined") return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (
        key === CAMPAIGN_WIZARD_STORAGE_PREFIX ||
        key.startsWith(`${CAMPAIGN_WIZARD_STORAGE_PREFIX}:`)
      ) {
        keys.push(key);
      }
    }
    for (const key of keys) {
      localStorage.removeItem(key);
    }
  } catch {
  }
}

async function clearPropertyIntelligenceBrowserCache() {
  if (typeof window === "undefined") return;
  try {
    const {
      getDefaultBrowserCacheStorage,
      resetBrowserCacheStorageSingleton,
    } = await import("@/lib/property-intelligence/browser/storage");
    const { storage } = await getDefaultBrowserCacheStorage();
    await storage.clear();
    resetBrowserCacheStorageSingleton();
  } catch {
  }
}

export async function clearPrivateClientState(
  queryClient?: QueryClient
): Promise<void> {
  queryClient?.clear();
  useCampaignWizardStore.getState().reset();
  clearCampaignWizardStorage();
  await clearPropertyIntelligenceBrowserCache();
}
