import { type VaultChart } from '@stash/card-spec';
import { EvilVaultChart } from '@/app/components/charts/EvilVaultChart';

export function VaultChartCard({ chart, title, compact = false }: { chart: VaultChart; title?: string; compact?: boolean }) {
  return <EvilVaultChart chart={chart} title={title} compact={compact} />;
}
