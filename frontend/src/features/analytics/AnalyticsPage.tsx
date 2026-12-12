import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/Icon';
import { CollapsibleFilters } from '../../components/CollapsibleFilters';
import { ApiError } from '../../api/http';
import { InteractiveMap } from '../maps/InteractiveMap';
import type { Coordinates } from '../maps/ObservationForm';
import * as maps from '../maps/api';
import * as api from './api';
import { AnalyticsCharts } from './AnalyticsCharts';

const emptyFilters:maps.Filters={speciesId:'',from:'',to:''};
const count=new Intl.NumberFormat('pl-PL');
export function AnalyticsPage() {
  const {id}=useParams();
  return <AnalyticsWorkspace key={id} id={id!} />;
}
export function AnalyticsWorkspace({id}:{id:string}) {
  const client=useQueryClient();
  const map=useQuery({queryKey:['maps','detail',id],queryFn:()=>maps.getMap(id),retry:false,refetchInterval:15000});
  const species=useQuery({queryKey:['species'],queryFn:maps.species});
  const precision=map.data?.precision;
  const [filters,setFilters]=useState<maps.Filters>(emptyFilters);
  const [bbox,setBbox]=useState('');
  const [inView,setInView]=useState(false);
  const [heatmap,setHeatmap]=useState(true);
  const [picking,setPicking]=useState(false);
  const [center,setCenter]=useState<Coordinates>();
  const [focus,setFocus]=useState<Coordinates>();
  const [radius,setRadius]=useState(1000);
  const [page,setPage]=useState(0);
  const [gpsBusy,setGpsBusy]=useState(false);
  const [gpsError,setGpsError]=useState('');
  const [selectedId,setSelectedId]=useState<string>();
  const invalidDates=!!filters.from && !!filters.to && filters.from>filters.to;
  const enabled=map.isSuccess && !invalidDates;
  const stats=useQuery({queryKey:['maps',id,'analytics',precision,filters,inView ? bbox : ''],queryFn:()=>api.statistics(id,filters,inView ? bbox : ''),enabled:enabled && (!inView || !!bbox),retry:false,refetchInterval:map.data?.canEdit===false ? 15000 : false});
  const features=useQuery({queryKey:['maps',id,'geojson',precision,filters,bbox],queryFn:()=>maps.geoJson(id,filters,bbox),enabled:enabled && !!bbox,retry:false,refetchInterval:map.data?.canEdit===false ? 15000 : false});
  const nearby=useQuery({queryKey:['maps',id,'nearby',precision,filters,center,radius,page],queryFn:()=>api.nearby(id,filters,center!,radius,page),enabled:enabled && !!center,retry:false,refetchInterval:map.data?.canEdit===false ? 15000 : false});
  const accessLost=[map.error,stats.error,features.error,nearby.error].some(error=>error instanceof ApiError && error.status===404);
  useEffect(()=>{if(accessLost)client.removeQueries({predicate:query=>query.queryKey[0]==='maps' && query.queryKey[1]===id});},[accessLost,client,id]);
  function filter(value:Partial<maps.Filters>){setFilters(previous=>({...previous,...value}));setPage(0);setSelectedId(undefined);}
  function choose(point:Coordinates){setCenter(point);setPage(0);setPicking(false);setGpsError('');setSelectedId(undefined);}
  function locate(){
    setGpsError('');
    if(window.isSecureContext===false){setGpsError('Aby pobrać lokalizację, otwórz stronę przez HTTPS lub wskaż punkt na mapie.');return;}
    if(!navigator.geolocation){setGpsError('Ta przeglądarka nie obsługuje lokalizacji GPS. Wskaż punkt na mapie.');return;}
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(position=>{const point={latitude:position.coords.latitude,longitude:position.coords.longitude};choose(point);setFocus(point);setGpsBusy(false);},error=>{setGpsBusy(false);setGpsError(error.code===1 ? 'Brak zgody na lokalizację. Możesz wskazać punkt na mapie.' : 'Nie udało się pobrać lokalizacji. Spróbuj ponownie lub wskaż punkt na mapie.');},{timeout:10000,maximumAge:60000});
  }
  const failed=[map.error,species.error,stats.error,features.error,nearby.error].find(Boolean);
  if(accessLost)return <main className="session-screen"><h1>Mapa jest niedostępna</h1><p>Właściciel mógł usunąć mapę lub cofnąć Ci dostęp.</p><Link to="/app/shared" className="secondary-button">Udostępnione mi</Link><Link to="/app" className="text-button">Moje mapy</Link></main>;
  return <main className="admin-page analytics-page"><header className="admin-header"><Link className="brand admin-brand" to="/app"><Icon name="mushroom" size={30} />MycoMap</Link><Link className="secondary-button" to={`/app/maps/${id}`}>← Wróć do mapy</Link></header>
    <section className="page-heading"><div><p className="eyebrow">TWÓJ LAS W LICZBACH</p><h1>Analiza znalezisk<span>.</span></h1><p>{map.data?.name ?? 'Wczytywanie mapy…'}</p></div><span className="analytics-badge"><Icon name="chart" /> Zarejestrowane obserwacje</span></section>
    <p className="analytics-explanation">Statystyki opisują zapisane znaleziska, a nie rzeczywistą populację grzybów ani prognozę zbiorów.</p>
    {map.data?.canEdit===false && <section className="shared-access-note"><div><strong>Mapa od: {map.data.ownerUsername} · tylko odczyt</strong><p>{precision==='COARSE' ? 'Mapa pokazuje obszary o średnicy 1 km. Odległości dotyczą ich umownych środków.' : 'Analizy korzystają z dokładnych lokalizacji udostępnionych przez właściciela.'}</p></div></section>}
    <section className="card analytics-filters"><CollapsibleFilters label="Filtry analizy" activeCount={Object.values(filters).filter(Boolean).length+Number(inView)}><h2>Zakres analizy</h2><div className="filter-bar live-filters"><label>Gatunek<select value={filters.speciesId} onChange={e=>filter({speciesId:e.target.value})}><option value="">Wszystkie gatunki</option>{species.data?.map(s=><option key={s.id} value={s.id}>{s.polishName}</option>)}</select></label><label>Od<input type="date" value={filters.from} onChange={e=>filter({from:e.target.value})} /></label><label>Do<input type="date" value={filters.to} onChange={e=>filter({to:e.target.value})} /></label><button className="text-button" onClick={()=>{setFilters(emptyFilters);setInView(false);setPage(0);}}>Wyczyść filtry</button></div><label className="analytics-checkbox"><input type="checkbox" checked={inView} onChange={e=>setInView(e.target.checked)} /> Statystyki tylko dla widocznego obszaru mapy</label></CollapsibleFilters></section>
    {invalidDates && <p className="form-alert" role="alert">Data „Od” nie może być późniejsza niż data „Do”.</p>}
    {failed && <p className="form-alert" role="alert">{failed.message} <button className="text-button" onClick={()=>void client.invalidateQueries({predicate:query=>query.queryKey[0]==='maps' || query.queryKey[0]==='species'})}>Spróbuj ponownie</button></p>}
    {stats.isFetching && <p role="status">Wczytywanie statystyk…</p>}
    {inView && !bbox && <p className="stage-note">Przybliż mapę, aby wyznaczyć obszar statystyk.</p>}
    {enabled && !stats.isError && (!inView || !!bbox) && stats.data && <>
      <section className="analytics-summary" aria-label="Podsumowanie znalezisk">
        <article className="card"><Icon name="pin" /><span>Obserwacje</span><strong>{count.format(stats.data.summary.observationCount)}</strong><small>Liczba zapisanych znalezisk</small></article>
        <article className="card"><Icon name="basket" /><span>Łącznie sztuk</span><strong>{count.format(stats.data.summary.totalQuantity)}</strong><small>Według wpisów użytkownika</small></article>
        <article className="card"><Icon name="mushroom" /><span>Rozpoznane gatunki</span><strong>{count.format(stats.data.summary.speciesCount)}</strong><small>Bez pozycji „Nieznany”</small></article>
        <article className="card"><Icon name="info" /><span>Nieznany gatunek</span><strong>{count.format(stats.data.summary.unknownCount)}</strong><small>Liczba obserwacji bez oznaczenia</small></article>
      </section>
      {stats.data.summary.observationCount===0 ? <section className="card shared-empty"><Icon name="leaf" size={30} /><h2>Brak znalezisk w tym zakresie</h2><p>Zmień filtry lub dodaj obserwację na swojej mapie.</p></section> : <AnalyticsCharts months={stats.data.months} species={stats.data.species} />}
    </>}
    <section className="map-section analytics-map"><div className="map-toolbar"><div><h2>Rozmieszczenie obserwacji</h2><p className="photo-help">{precision==='COARSE' ? 'Koło obejmuje dokładne miejsce znaleziska; jego środek jest umowny.' : 'Heatmapa waży każdy wpis jednakowo, niezależnie od liczby sztuk.'}</p></div>{precision!=='COARSE' && <div className="map-mode" role="group" aria-label="Sposób prezentacji mapy"><button aria-pressed={!heatmap} onClick={()=>setHeatmap(false)}>Znaczniki</button><button aria-pressed={heatmap} onClick={()=>setHeatmap(true)}>Heatmapa</button></div>}</div>
      <InteractiveMap approximate={precision==='COARSE'} readOnly mapId={id} data={enabled && !features.isError ? features.data : undefined} heatmap={heatmap && precision!=='COARSE'} markerHint="Znaczniki zarejestrowanych obserwacji" selectedId={selectedId} focus={focus} searchCenter={center} onLocate={picking ? choose : undefined} onPick={()=>{}} onSelect={setSelectedId} onBounds={setBbox} />
      <div className="map-footer"><span>{features.isError ? 'Nie udało się wczytać obserwacji.' : features.isFetching ? 'Wczytywanie obserwacji…' : `${enabled && !features.isError ? features.data?.features.length ?? 0 : 0} obserwacji w widocznym obszarze`}</span>{heatmap && precision!=='COARSE' && <span className="heatmap-legend">Mniej <i /> Więcej obserwacji</span>}</div>
      {(!bbox || features.data?.truncated) && <p className="stage-note">Przybliż mapę. Mapa pokazuje maksymalnie 1000 obserwacji w widocznym obszarze. Statystyki liczą wszystkie pasujące wpisy.</p>}
    </section>
    <section className="card nearby-panel"><div className="section-title"><h2>Znaleziska w pobliżu</h2><span>Odległość w metrach</span></div><p className="photo-help">Wskaż środek wyszukiwania na mapie lub użyj swojej lokalizacji. Obowiązują wybrane wyżej filtry gatunku i dat; obszar widoku mapy nie ogranicza tego wyszukiwania.</p>
      <div className="nearby-controls"><button className="secondary-button" aria-pressed={picking} onClick={()=>setPicking(value=>!value)}>{picking ? 'Anuluj wskazywanie' : 'Wskaż środek na mapie'}</button><button className="secondary-button" disabled={gpsBusy} onClick={locate}>{gpsBusy ? 'Pobieranie lokalizacji…' : 'Moja lokalizacja'}</button><label>Promień<select value={radius} onChange={e=>{setRadius(Number(e.target.value));setPage(0);}}>{[100,500,1000,2000,5000,10000,25000,50000,100000].map(value=><option key={value} value={value}>{value<1000 ? `${value} m` : `${value/1000} km`}</option>)}</select></label>{center && <button className="text-button" onClick={()=>{setCenter(undefined);setPage(0);setSelectedId(undefined);}}>Wyczyść punkt</button>}</div>
      {picking && <p role="status">Kliknij wybrane miejsce na mapie powyżej.</p>}{gpsError && <p role="alert" className="form-alert">{gpsError}</p>}
      {center ? <p className="nearby-center">Środek: {center.latitude.toFixed(6)}, {center.longitude.toFixed(6)}{precision==='COARSE' ? ' · Odległości do umownych środków obszarów' : ''}</p> : <p className="nearby-center">Wybierz punkt, aby rozpocząć wyszukiwanie.</p>}
      {center && nearby.isFetching && <p role="status">Szukanie znalezisk…</p>}
      {center && enabled && !nearby.isError && nearby.data && <><p className="nearby-total">Znaleziono obserwacji: <strong>{count.format(nearby.data.total)}</strong></p>{nearby.data.total===0 && <p>Brak znalezisk w tym promieniu. Spróbuj zwiększyć promień lub zmienić filtry.</p>}<div className="findings-list">{nearby.data.items.map(({observation:o,distanceMeters})=><button className={`finding-row ${selectedId===o.id ? 'selected' : ''}`} key={o.id} onClick={()=>{setFocus(o);setSelectedId(o.id);setHeatmap(false);}}><span className="finding-icon"><Icon name="mushroom" /></span><span><strong>{o.speciesName}</strong><small>{o.observedOn} · {o.quantity} szt. · {count.format(Math.round(distanceMeters))} m{precision==='COARSE' ? ' (do środka obszaru)' : ''}</small></span><Icon name="pin" size={17} /></button>)}</div>{nearby.data.total>20 && <div className="pagination"><button disabled={page===0} onClick={()=>setPage(v=>v-1)}>Poprzednia</button><span>Strona {page+1} z {Math.ceil(nearby.data.total/20)}</span><button disabled={(page+1)*20>=nearby.data.total} onClick={()=>setPage(v=>v+1)}>Następna</button></div>}</>}
    </section>
  </main>;
}
