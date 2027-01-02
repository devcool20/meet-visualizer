import { expect, it } from 'vitest';
import { chooseVaultChart } from '@stash/card-spec';
import { chartInsight } from './chartSummary';

function compare(values: number[], measure = 'Operating loss', unit = '$', labels = ['Jul','Aug','Sep'], composition = false) {
  return chartInsight(chooseVaultChart(values.map((value,i) => ({ value, label:labels[i] })), measure, unit, 'auto', 'bar', composition));
}

it('compares the first and last period, including signed losses', () => {
  expect(compare([16000,9000,4000])).toEqual({
    measure: 'Operating loss', headline:'75% decrease', detail:'From $16,000 in Jul to $4,000 in Sep, $12,000 less.',
  });
  expect(compare([-4000,-16000,-9000], 'Operating profit', '$', ['Sep','Jul','Aug'])).toEqual(compare([16000,9000,4000]));
  expect(compare([42,51,61],'Revenue').headline).toBe('45.24% increase');
});

it('handles zeros, signs, flat series, and rates without spurious relative changes', () => {
  expect(compare([0,5,10], 'Sales').headline).toBe('$10 increase');
  expect(compare([-5,0,5], 'Profit').headline).toBe('$10 increase');
  expect(compare([0,0,0]).headline).toBe('No difference');
  expect(compare([12,8,12]).headline).toBe('No net change');
  expect(compare([15,12,10], 'Margin', '%').headline).toBe('Down 5 points');
});

it('compares categories without implying a time trend', () => {
  expect(compare([20,80], 'Sales', '$', ['Retail','Online']).headline).toBe('$60 gap');
  expect(compare([20,80], 'Sales', '$', ['Retail','Online'], true).headline).toBe('80% share');
});

it('infers $M currency scaling when the measure names $M and unit is M', () => {
  const insight = compare([2.45, 3.2, 4.1, 5.35], 'Quarterly Revenue ($M)', 'M', ['Q1 2026', 'Q2 2026', 'Q3 2026', 'Q4 2026']);
  expect(insight.headline).toBe('118.37% increase');
  expect(insight.detail).toContain('$2.45M');
  expect(insight.detail).toContain('$5.35M');
  expect(insight.detail).toContain('$2.9M more');
});
