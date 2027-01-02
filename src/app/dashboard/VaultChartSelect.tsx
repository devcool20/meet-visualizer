import { Choice } from "@/app/components/Choice";
import { vaultChartTypes, type VaultChartPreference } from '@stash/card-spec';

export const chartFormatNames: Record<VaultChartPreference, string> = {
  auto: 'Auto',
  bar: 'Vertical bars',
  horizontal: 'Horizontal bars',
  line: 'Line',
  area: 'Area',
  donut: 'Donut',
  pie: 'Pie',
  radar: 'Radar',
  radial: 'Radial rings',
  composed: 'Combo (bar + line)',
  table: 'Table',
};
export function VaultChartSelect({ value, onChange }: { value: VaultChartPreference; onChange: (value: VaultChartPreference) => void }) {
  return <label className="vault-chart-preference">Chart format
    <Choice aria-label="Chart format" value={value} onValueChange={next => onChange(next as VaultChartPreference)}>
      {(['auto', ...vaultChartTypes] as const).map(type => <option key={type} value={type}>{chartFormatNames[type]}</option>)}
    </Choice>
  </label>;
}
