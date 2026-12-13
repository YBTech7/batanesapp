import { useState } from 'react';
import type { StationId, StationWeatherBundle } from '../shared/types.ts';
import { BATANES_STATIONS, getManilaDateKey, AVIATION_COMPLIANCE_NOTICE } from '../shared/weatherMath.ts';
export const ROUTE_PRESETS = [
  'Manila (MNL) → Basco (BSO)',
  'Basco (BSO) → Manila (MNL)',
  'Clark (CRK) → Basco (BSO)',
  'Basco (BSO) → Clark (CRK)',
  'Basco (RPUO) ↔ Itbayat (RPUY)',
  'Ivana Port ↔ Sabtang Faluwa Crossing',
];

export type PublicTrip = { route: string; date: string; station: StationId };

export function PublicPlanner({ station, select, bundle, trips, update, explain, pending, retry }: {
  station: StationId;
  select: (id: StationId) => void;
  bundle: StationWeatherBundle | null;
  trips: PublicTrip[];
  update: (items: PublicTrip[]) => void;
  explain: (trip: PublicTrip) => void;
  pending: boolean;
  retry: () => void;
}) {
  const [route, setRoute] = useState(trips[0]?.route ?? ROUTE_PRESETS[0]);
  const today = getManilaDateKey(new Date());
  const [date, setDate] = useState(trips[0]?.date ?? today);
  const day = bundle?.station.id === station ? bundle.daily7d.find(d => d.dateKey === date) : undefined;
  const trip = { route, date, station };
  const control = 'block mt-2 rounded-lg border p-3 w-full bg-white dark:bg-slate-900';
  const action = 'bg-[#0F4C81] text-white px-4 py-3 rounded-lg disabled:opacity-50';
  return <section className="space-y-5 text-sm">
    <h1 className="text-2xl font-bold">Batanes trip planner</h1>
    <p>Choose a route, a Batanes weather station and a date. Details update automatically in Philippine time. No account needed.</p>
    <div className="grid gap-4 md:grid-cols-3">
      <label>Route<select className={control} value={route} onChange={e => setRoute(e.target.value)}>
        {ROUTE_PRESETS.map(r => <option key={r}>{r}</option>)}
      </select></label>
      <label>Weather station<select className={control} value={station} onChange={e => select(e.target.value as StationId)}>
        {BATANES_STATIONS.map(s => <option key={s.id} value={s.id}>{s.municipality} ({s.code})</option>)}
      </select></label>
      <label>Travel date<input type="date" className={control} min={today} value={date} onChange={e => setDate(e.target.value)} /></label>
    </div>
    <article aria-live="polite" className="rounded-xl bg-[#08243B] text-white p-6 space-y-4">
      <h2 className="font-semibold text-lg">{route} · {date}</h2>
      <p>Station forecast only · {BATANES_STATIONS.find(s => s.id === station)?.municipality} · Open-Meteo</p>
      {!date || date < today ? <p>Select today or a future date.</p> : day ? <>
        <p className="text-xl font-bold">{day.conditionLabel}</p>
        <dl className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {([['High',day.tempMaxC,'°C'],['Low',day.tempMinC,'°C'],['Peak rain chance',day.precipitationProbabilityMaxPct,'%'],['Maximum wind',day.windSpeedMaxKt,'kt'],['Peak gust',day.windGustsMaxKt,'kt']] as const).map(([label,n,unit]) =>
            <div key={label}><dt className="text-slate-300">{label}</dt><dd className="text-lg font-bold">{n == null ? 'Unavailable' : n+' '+unit}</dd></div>)}
        </dl>
      </> : <p>{pending ? 'Loading forecast…' : bundle ? 'No forecast for this date. Check the seven-day window.' : 'Station forecast unavailable.'}</p>}
      <p>{AVIATION_COMPLIANCE_NOTICE} Confirm schedules with your carrier.</p>
      <button className="underline" disabled={pending} onClick={retry}>Refresh forecast</button>
    </article>
    <div className="flex flex-wrap gap-3">
      <button className={action} disabled={!date || date < today} onClick={() => update([trip,...trips.filter(t => t.route !== route || t.date !== date || t.station !== station)])}>Keep trip in this tab</button>
      <button className={action} disabled={!day || date < today} onClick={() => explain(trip)}>Open AI travel briefing</button>
      <button className="underline" onClick={() => window.print()}>Print details</button>
    </div>
    <p>Trips clear on reload. No messages are sent. Running AI-09 shares your selected route and date with the briefing service.</p>
    {trips.map((t,i) => <div className="flex justify-between gap-4 border-b py-3" key={JSON.stringify(t)}>
      <button className="underline text-left" onClick={() => {setRoute(t.route);setDate(t.date);select(t.station)}}>{t.route} · {t.date} · {BATANES_STATIONS.find(s=>s.id===t.station)?.code}</button>
      <button onClick={() => update(trips.filter((_,j)=>i!==j))}>Remove</button>
    </div>)}
  </section>;
}
