import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { MonthCount, SpeciesCount } from './api';

export function AnalyticsCharts({months,species}:{months:MonthCount[];species:SpeciesCount[]}) {
  return <div className="analytics-charts">
    <section className="card analytics-chart"><h2>Obserwacje w czasie</h2><p>Liczba wpisów w kolejnych miesiącach</p>
      <div className="chart-canvas" aria-label="Wykres liczby obserwacji w miesiącach"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={months} accessibilityLayer margin={{top:12,right:8,left:0,bottom:5}}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e3e8db" /><XAxis dataKey="month" tick={{fontSize:11}} minTickGap={20} /><YAxis allowDecimals={false} width={38} tick={{fontSize:11}} /><Tooltip /><Bar dataKey="observationCount" name="Obserwacje" fill="#668c52" radius={[4,4,0,0]} maxBarSize={42} isAnimationActive={false} /></BarChart>
      </ResponsiveContainer></div>
      <details><summary>Dane wykresu miesięcznego</summary><div className="analytics-table-wrap"><table className="analytics-table"><thead><tr><th>Miesiąc</th><th>Obserwacje</th></tr></thead><tbody>{months.map(row=><tr key={row.month}><th scope="row">{row.month}</th><td>{row.observationCount}</td></tr>)}</tbody></table></div></details>
    </section>
    <section className="card analytics-chart"><h2>Najczęściej rejestrowane gatunki</h2><p>Ranking według liczby obserwacji, niezależnie od liczby sztuk</p>
      <ol className="species-ranking">{species.slice(0,10).map((row,index)=><li key={row.speciesId}><span className="rank-number">{index+1}</span><div><strong>{row.speciesName}</strong><span className="rank-track"><span style={{width:`${100*row.observationCount/(species[0]?.observationCount || 1)}%`}} /></span></div><span className="rank-value">{row.observationCount}<small>obserwacji</small></span></li>)}</ol>
      <details><summary>Pełny ranking i liczba sztuk</summary><div className="analytics-table-wrap"><table className="analytics-table"><thead><tr><th>Gatunek</th><th>Obserwacje</th><th>Sztuki</th></tr></thead><tbody>{species.map(row=><tr key={row.speciesId}><th scope="row">{row.speciesName}</th><td>{row.observationCount}</td><td>{row.totalQuantity}</td></tr>)}</tbody></table></div></details>
    </section>
  </div>;
}
