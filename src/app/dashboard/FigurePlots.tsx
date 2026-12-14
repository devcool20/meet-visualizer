import type { VaultChart } from '@stash/card-spec';

const format = new Intl.NumberFormat('en-US', {signDisplay:'exceptZero',minimumFractionDigits:1, maximumFractionDigits:4});
export function percent(value: number) {
  return format.format(value).replace('-', '−') + '%';
}
export function measureName(chart: VaultChart) {
  return chart.measure.replace(/\s*\((?:%|\d+-\d+)\)$/, '').replace(/^Multimodal$/i, 'Multimodal use');
}

// One shared scale keeps both the direction and size of differences comparable.
export function FigurePlots({first, second}: {first: VaultChart; second: VaultChart}) {
  const values = [...first.series, ...second.series].map(p => p.value);
  const low = Math.min(0,...values);
  const span = Math.max(0,...values) - low || 1;
  const zero = -low / span * 100;
  return <div className="figure-plots">
    {[first,second].map((chart,index) => <figure key={index} aria-label={chart.measure}>
      <figcaption>{measureName(chart)}</figcaption>
      {chart.series.map(({label,value}) => <div key={label} className="figure-row">
        <span>{label}</span><b>{percent(value)}</b>
        <div aria-hidden="true">
          <i style={{left:zero+'%'}} />
          <em style={{left:(Math.min(0,value)-low)/span*100+'%',width:Math.abs(value)/span*100+'%'}} />
        </div>
      </div>)}
    </figure>)}
  </div>;
}
