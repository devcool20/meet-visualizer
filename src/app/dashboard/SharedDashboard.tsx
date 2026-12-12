import { useState } from 'react';
import { FieldBook } from '@/app/components/PaperScene';
import { FileText as FileSpreadsheet } from '@/app/components/InkIcons';
import { chooseVaultChart } from '@stash/card-spec';
import { VaultChartCard } from './VaultChartCard';
import './vaults.css';

const samples = [
  {
    title: 'Quarterly revenue',
    chart: chooseVaultChart(
      [{ label: 'Q1 2026', value: 112 }, { label: 'Q2 2026', value: 128 },
        { label: 'Q3 2026', value: 154 }, { label: 'Q4 2026', value: 168 }],
      'Revenue', '$k', 'auto', 'line', false,
    ),
  },
  {
    title: 'Revenue by channel',
    chart: chooseVaultChart(
      [{ label: 'Direct', value: 46 }, { label: 'Partners', value: 34 }, { label: 'Self-serve', value: 20 }],
      'Share of revenue', '%', 'auto', 'donut', true,
    ),
  },
];

export default function SharedDashboard() {
  const [selection, setSelection] = useState(0);
  const sample = samples[selection];

  return <section className="vault-workspace">
    <header className="vault-hero">
      <div><h1>Vaults</h1><p>Explore a shared sample workspace. Private uploads and meeting vaults are paused while sign-in is off.</p></div>
      <div className="w-1/4 shrink-0"><FieldBook /></div>
    </header>
    <div className="vault-grid">
      <aside className="vault-section">
        <h2>Company performance</h2>
        <p><FileSpreadsheet size={16} className="mr-1 inline" aria-hidden="true" /> Example workbook</p>
        <nav aria-label="Sample charts">
          {samples.map(({ title }, index) => <button type="button" key={title} aria-pressed={index === selection} onClick={() => setSelection(index)}>
            {title}
          </button>)}
        </nav>
      </aside>
      <section className="vault-section" aria-label="Sample chart">
        <VaultChartCard key={sample.title} chart={sample.chart} title={sample.title} />
      </section>
    </div>
  </section>;
}
