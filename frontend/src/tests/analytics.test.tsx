import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { AnalyticsWorkspace } from '../features/analytics/AnalyticsPage';
import { ApiError } from '../api/http';
import * as maps from '../features/maps/api';
import * as api from '../features/analytics/api';

vi.mock('../features/analytics/AnalyticsCharts',()=>({AnalyticsCharts:()=> <p>Wykresy obserwacji</p>}));
vi.mock('../features/maps/InteractiveMap',()=>({InteractiveMap:({heatmap,approximate,onLocate,onBounds}:{approximate:boolean;heatmap:boolean;onLocate?: (p:{latitude:number;longitude:number})=>void;onBounds:(bbox:string)=>void})=><div data-testid="map" data-approximate={String(approximate)} data-heatmap={String(heatmap)}><button onClick={()=>onBounds('23,52,24,53')}>Ustaw obszar mapy</button>{onLocate && <button onClick={()=>onLocate({latitude:52.7,longitude:23.8})}>Kliknij punkt kontrolny</button>}</div>}));
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
const map:maps.MushroomMap={id:'map',name:'Las testowy',description:'',isDefault:false,observationCount:3,canEdit:false,ownerUsername:'Właściciel',precision:'COARSE'};
const stats:api.Stats={summary:{observationCount:3,totalQuantity:12,speciesCount:2,unknownCount:1,firstObservedOn:'2026-01-01',lastObservedOn:'2026-03-01'},months:[],species:[]};
function show(){
  vi.spyOn(maps,'species').mockResolvedValue([{id:2,polishName:'Borowik',latinName:null}]);
  vi.spyOn(maps,'geoJson').mockResolvedValue({type:'FeatureCollection',features:[],truncated:false,limit:1000});
  const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});
  render(<QueryClientProvider client={client}><MemoryRouter><AnalyticsWorkspace id="map" /></MemoryRouter></QueryClientProvider>);
  return client;
}
it('filtry i obszar trafiają do statystyk; wyszukiwanie promienia czeka na wskazanie środka',async()=>{
  vi.spyOn(maps,'getMap').mockResolvedValue(map);
  const statistics=vi.spyOn(api,'statistics').mockResolvedValue(stats);
  const nearby=vi.spyOn(api,'nearby').mockResolvedValue({items:[],total:0,page:0,size:20});
  show();
  expect(await screen.findByRole('region',{name:'Podsumowanie znalezisk'})).toHaveTextContent('12');
  expect(screen.getByText(/Mapa pokazuje obszary/)).toBeInTheDocument();
  expect(nearby).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Ustaw obszar mapy'}));
  fireEvent.change(screen.getByLabelText('Gatunek'),{target:{value:'2'}});
  fireEvent.click(screen.getByLabelText('Statystyki tylko dla widocznego obszaru mapy'));
  await waitFor(()=>expect(statistics).toHaveBeenLastCalledWith('map',{speciesId:'2',from:'',to:''},'23,52,24,53'));
  fireEvent.click(screen.getByRole('button',{name:'Wskaż środek na mapie'}));
  fireEvent.click(screen.getByRole('button',{name:'Kliknij punkt kontrolny'}));
  await waitFor(()=>expect(nearby).toHaveBeenCalledWith('map',{speciesId:'2',from:'',to:''},{latitude:52.7,longitude:23.8},1000,0));
  fireEvent.change(screen.getByLabelText('Promień'),{target:{value:'5000'}});
  await waitFor(()=>expect(nearby).toHaveBeenLastCalledWith('map',{speciesId:'2',from:'',to:''},{latitude:52.7,longitude:23.8},5000,0));
  expect(screen.queryByRole('button',{name:'Znaczniki'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Heatmapa'})).not.toBeInTheDocument();
  expect(screen.getByTestId('map')).toHaveAttribute('data-approximate','true');
  expect(screen.getByTestId('map')).toHaveAttribute('data-heatmap','false');
});
it('cofnięcie dostępu usuwa statystyki z widoku i pamięci zapytań',async()=>{
  let revoked=false;
  vi.spyOn(maps,'getMap').mockImplementation(async()=>{if(revoked)throw new ApiError(404,'NOT_FOUND','Cofnięto dostęp');return map;});
  vi.spyOn(api,'statistics').mockResolvedValue(stats);
  const client=show();
  expect(await screen.findByText('Wykresy obserwacji')).toBeInTheDocument();
  revoked=true;
  await act(async()=>{await client.invalidateQueries({queryKey:['maps','detail','map']});});
  expect(await screen.findByRole('heading',{name:'Mapa jest niedostępna'})).toBeInTheDocument();
  expect(screen.queryByText('Wykresy obserwacji')).not.toBeInTheDocument();
  expect(client.getQueriesData({queryKey:['maps','map','analytics']})).toHaveLength(0);
});
it('odmowa GPS ma czytelny komunikat i pozostawia wybór punktu na mapie',async()=>{
  vi.spyOn(maps,'getMap').mockResolvedValue(map);
  vi.spyOn(api,'statistics').mockResolvedValue(stats);
  vi.stubGlobal('navigator',{geolocation:{getCurrentPosition:vi.fn((_success,error)=>error({code:1}))}});
  show();
  await screen.findByText('Wykresy obserwacji');
  fireEvent.click(screen.getByRole('button',{name:'Moja lokalizacja'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Brak zgody na lokalizację');
  expect(screen.getByRole('button',{name:'Wskaż środek na mapie'})).toBeEnabled();
});
