import { describe, expect, it } from 'vitest';
import type { FigureArtifact, TableSchema } from './artifacts.js';
import { buildChartFromFigure, buildChartFromProseText, executeTableQuery, inferChartPreferenceFromQuestion } from './data-engine.js';

describe('universal data-engine', () => {
  it('infers explicit chart types from natural language unless pinned', () => {
    expect(inferChartPreferenceFromQuestion('draw this as a pie chart', 'auto')).toBe('pie');
    expect(inferChartPreferenceFromQuestion('plot horizontal bars', 'auto')).toBe('horizontal');
    expect(inferChartPreferenceFromQuestion('show a line trend', 'auto')).toBe('line');
    expect(inferChartPreferenceFromQuestion('show a radar profile across dimensions', 'auto')).toBe('radar');
    expect(inferChartPreferenceFromQuestion('draw a spider chart of capabilities', 'auto')).toBe('radar');
    expect(inferChartPreferenceFromQuestion('display radial progress rings', 'auto')).toBe('radial');
    expect(inferChartPreferenceFromQuestion('show a combo bar and line chart', 'auto')).toBe('composed');
    expect(inferChartPreferenceFromQuestion('make a composed chart of revenue and margin', 'auto')).toBe('composed');
    expect(inferChartPreferenceFromQuestion('make a pie chart', 'bar')).toBe('bar');
  });

  it('builds grouped multi-series charts and companion charts from aligned FigureArtifacts', () => {
    const figure: FigureArtifact = {
      figureId: 'Figure 2',
      title: 'Model Accuracy vs Latency',
      kind: 'grouped_bar',
      pageNumber: 4,
      pageKey: 'doc/pages/4.jpg',
      unit: '%',
      confidence: 'high',
      caption: 'Benchmark across three categories.',
      series: [
        {
          name: '2025 Baseline',
          unit: '%',
          points: [
            { label: 'Reasoning', value: 71.2 },
            { label: 'Coding', value: 68.5 },
            { label: 'Vision', value: 74.0 },
          ],
        },
        {
          name: '2026 Model',
          unit: '%',
          points: [
            { label: 'Reasoning', value: 89.4 },
            { label: 'Coding', value: 87.1 },
            { label: 'Vision', value: 91.8 },
          ],
        },
      ],
    };

    const result = buildChartFromFigure(figure, 'Compare 2025 vs 2026 model accuracy', 'auto', undefined, 'Paper.pdf');
    expect(result).not.toBeNull();
    expect(result?.visualization.seriesGroups).toHaveLength(2);
    expect(result?.companion).toBeUndefined();
    expect(result?.visualization.insight?.headline).toContain('Largest gap');

    const mixedUnits: FigureArtifact = {
      ...figure,
      figureId: 'Figure 2B',
      unit: undefined,
      series: [
        { ...figure.series[0], name: 'Revenue', unit: '$' },
        { ...figure.series[1], name: 'Margin', unit: '%' },
      ],
    };
    const dual = buildChartFromFigure(mixedUnits, 'Compare revenue vs margin', 'auto', undefined, 'Paper.pdf');
    expect(dual?.companion?.series).toHaveLength(3);
  });

  it('respects valid 8-slice pie compositions totaling ~100%', () => {
    const figure: FigureArtifact = {
      figureId: 'Figure 7',
      title: 'Budget Allocation Across 8 Departments',
      kind: 'pie',
      pageNumber: 7,
      pageKey: 'doc/pages/7.jpg',
      unit: '%',
      confidence: 'high',
      caption: 'Share of annual spend.',
      series: [
        {
          name: 'Allocation',
          unit: '%',
          points: [
            { label: 'Engineering', value: 28 },
            { label: 'Sales', value: 18 },
            { label: 'Infrastructure', value: 15 },
            { label: 'Research', value: 12 },
            { label: 'Operations', value: 9 },
            { label: 'Marketing', value: 8 },
            { label: 'Support', value: 6 },
            { label: 'Legal', value: 4 },
          ],
        },
      ],
    };

    const result = buildChartFromFigure(figure, 'Show budget share as a pie chart', 'auto');
    expect(result?.visualization.type).toBe('pie');
    expect(result?.visualization.series).toHaveLength(8);
  });

  it('executes sorting, topN, filtering, and percentage formatting on tall and wide tables', () => {
    const regionalTable: TableSchema = {
      title: 'Regional Sales',
      location: 'Page 2 · Table 1',
      headers: ['Region', 'Segment', 'Revenue'],
      units: { Revenue: '$' },
      rows: [
        { Region: 'North America', Segment: 'Enterprise', Revenue: 420000 },
        { Region: 'Europe', Segment: 'Enterprise', Revenue: 310000 },
        { Region: 'APAC', Segment: 'Enterprise', Revenue: 510000 },
        { Region: 'LATAM', Segment: 'SMB', Revenue: 95000 },
      ],
    };

    const topTwo = executeTableQuery(
      regionalTable,
      {
        orientation: 'rows',
        labelColumn: 'Region',
        valueColumns: ['Revenue'],
        filters: [{ column: 'Segment', match: 'Enterprise' }],
        sort: 'desc',
        topN: 2,
        chartType: 'bar',
      },
      'Top 2 enterprise regions by revenue',
      'auto',
    );
    expect(topTwo?.visualization?.series).toEqual([
      { label: 'APAC', value: 510000 },
      { label: 'North America', value: 420000 },
    ]);

    const avg = executeTableQuery(
      regionalTable,
      {
        orientation: 'rows',
        labelColumn: 'Region',
        valueColumns: ['Revenue'],
        filters: [{ column: 'Segment', match: 'Enterprise' }],
        operation: 'avg',
      },
      'What is average enterprise revenue?',
      'auto',
    );
    expect(avg?.card.blocks[0]).toMatchObject({
      kind: 'metric_row',
      items: [{ label: 'Avg Revenue', value: '$413,333.33' }],
    });
  });

  it('normalizes singleton-per-bar Vision series arrays into a single vertical bar chart', () => {
    const singletonFig: FigureArtifact = {
      figureId: 'Figure 4',
      title: 'Level-1 Task Representation in Gemini Interactions',
      caption: 'Task breakdown weighted by cluster.',
      kind: 'bar',
      pageNumber: 14,
      pageKey: 'doc/pages/14.jpg',
      unit: 'percentage',
      confidence: 'high',
      series: [
        { name: 'Analyze quantitative data', points: [{ label: 'Analyze quantitative data', value: 42.5 }] },
        { name: 'Communicate findings', points: [{ label: 'Communicate findings', value: 14.0 }] },
        { name: 'Develop prototypes', points: [{ label: 'Develop prototypes', value: 11.4 }] },
        { name: 'Conduct experiments', points: [{ label: 'Conduct experiments', value: 9.8 }] },
        { name: 'Teach and train staff', points: [{ label: 'Teach and train staff', value: 6.4 }] },
        { name: 'Manage research projects', points: [{ label: 'Manage research projects', value: 3.9 }] },
      ],
    };

    const result = buildChartFromFigure(
      singletonFig,
      'Can you draw the bar graph of task representation in Gemini interactions?',
      'auto',
    );
    expect(result).not.toBeNull();
    expect(result?.visualization.type).toBe('bar');
    expect(result?.visualization.unit).toBe('%');
    expect(result?.visualization.series).toHaveLength(6);
    expect(result?.visualization.series[0]).toEqual({ label: 'Analyze quantitative data', value: 42.5 });
  });

  it('synthesizes inline percentage breakdowns from prose instead of falling back to a full page', () => {
    const built = buildChartFromProseText(
      'The top 10 OpenAlex fields for specialized AI models include Computer Science (31.8%), Medicine (13.3%), Biochemistry, Genetics and Molecular Biology (10.4%), Engineering (7.7%), and Earth and Planetary Sciences (3.4%).',
      'Percentage of models in bar graph',
      'auto',
      'Top 10 OpenAlex Fields (Specialized Models)',
      'AI-in-Science.pdf',
      'Page 15',
    );
    expect(built).not.toBeNull();
    expect(built?.visualization.type).toBe('bar');
    expect(built?.visualization.unit).toBe('%');
    expect(built?.visualization.series).toHaveLength(5);
    expect(built?.visualization.series[0]).toEqual({ label: 'Computer Science', value: 31.8 });
    expect(built?.visualization.series[4]).toEqual({ label: 'Earth and Planetary Sciences', value: 3.4 });
  });
});
