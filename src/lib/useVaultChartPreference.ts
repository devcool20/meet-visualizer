import { useMemo, useState } from 'react';
import { vaultChartPreferenceSchema, type VaultChartPreference } from '@stash/card-spec';

export function useVaultChartPreference(owner?: string) {
  // Remember only the explicit display choice, never questions or vault contents.
  const preferenceKey = owner ? 'orumi.chart.' + owner : null;
  const [choice, setChoice] = useState<{key:string|null; value:VaultChartPreference}>();
  const chartPreference = useMemo(() => {
    if (!preferenceKey) return 'auto';
    if (choice?.key === preferenceKey) return choice.value;
    try {
      const saved = vaultChartPreferenceSchema.safeParse(localStorage.getItem(preferenceKey));
      return saved.success ? saved.data : 'auto';
    } catch { return 'auto'; }
  }, [preferenceKey,choice]);
  const setChartPreference = (value: VaultChartPreference) => {
    setChoice({key:preferenceKey,value});
    if (!preferenceKey) return;
    try {
      if (value === 'auto') localStorage.removeItem(preferenceKey);
      else localStorage.setItem(preferenceKey,value);
    } catch { /* retain in memory when storage is disabled */ }
  };
  return [chartPreference,setChartPreference] as const;
}
