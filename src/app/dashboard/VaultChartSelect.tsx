import { vaultChartTypes, type VaultChartPreference } from '@stash/card-spec';

export const chartFormatNames: Record<VaultChartPreference, string> = {
  auto: 'Auto', bar: 'Vertical bars', horizontal: 'Horizontal bars', line: 'Line', area: 'Area',
  donut: 'Donut', pie: 'Pie', table: 'Table',
};
export function VaultChartSelect({ value, onChange }: { value: VaultChartPreference; onChange: (value: VaultChartPreference) => void }) {
  return <label className="vault-chart-preference">Chart format
    <select aria-label="Chart format" value={value} onChange={event => onChange(event.target.value as VaultChartPreference)}>
      {(['auto', ...vaultChartTypes] as const).map(type => <option key={type} value={type}>{chartFormatNames[type]}</option>)}
    </select>
  </label>;
}
