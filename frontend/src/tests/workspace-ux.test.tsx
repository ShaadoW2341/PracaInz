import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { MapsWorkspace } from '../features/maps/MapsWorkspace';
import * as maps from '../features/maps/api';

vi.mock('../features/auth/AuthProvider',()=>({useAuth:()=>({user:{username:'Tester',role:'USER'},logout:async()=>{}})}));
vi.mock('../features/maps/InteractiveMap',()=>({InteractiveMap:()=> <div data-testid="map" />}));
vi.mock('../features/photos/PhotoGallery',()=>({PhotoGallery:()=> <div>Zdjęcia znaleziska</div>}));
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
const map:maps.MushroomMap={id:'map',name:'Las',description:'',isDefault:true,observationCount:1,canEdit:true,ownerUsername:'Tester',precision:'EXACT'};
const observation:maps.Observation={id:'finding',mapId:'map',speciesId:2,speciesName:'Borowik',latinName:null,quantity:2,observedOn:'2026-10-01',description:'W lesie',latitude:52,longitude:23};
function show(){
  vi.spyOn(maps,'maps').mockResolvedValue({items:[map],total:1,page:0,size:50});
  vi.spyOn(maps,'getMap').mockResolvedValue(map);
  vi.spyOn(maps,'species').mockResolvedValue([{id:2,polishName:'Borowik',latinName:null}]);
  const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/app/maps/map']}><Routes><Route path="/app/maps/:id" element={<MapsWorkspace />} /></Routes></MemoryRouter></QueryClientProvider>);
}
it('nie wysyła zapytań dla odwróconego zakresu dat i usuwa nieaktualną listę',async()=>{
  const list=vi.spyOn(maps,'observations').mockResolvedValue({items:[observation],total:1,page:0,size:20});
  show();await screen.findByRole('button',{name:/Borowik/});
  fireEvent.change(screen.getByLabelText('Do'),{target:{value:'2026-01-01'}});
  await waitFor(()=>expect(list).toHaveBeenLastCalledWith('map',{speciesId:'',from:'',to:'2026-01-01'},0));
  const calls=list.mock.calls.length;
  fireEvent.change(screen.getByLabelText('Od'),{target:{value:'2026-03-01'}});
  expect(await screen.findByRole('alert')).toHaveTextContent('Data „Od” nie może być późniejsza');
  expect(list).toHaveBeenCalledTimes(calls);
  expect(screen.queryByRole('button',{name:/Borowik/})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Wyczyść'}));
  expect(await screen.findByRole('button',{name:/Borowik/})).toBeInTheDocument();
});
it('pokazuje ładowanie szczegółów, a po wczytaniu przewija je do widoku na telefonie',async()=>{
  vi.spyOn(maps,'observations').mockResolvedValue({items:[observation],total:1,page:0,size:20});
  let resolve!:(value:maps.Observation)=>void;
  vi.spyOn(maps,'getObservation').mockReturnValue(new Promise(value=>{resolve=value;}));
  const scroll=vi.fn();
  Object.defineProperty(HTMLElement.prototype,'scrollIntoView',{configurable:true,value:scroll});
  vi.stubGlobal('matchMedia',vi.fn((query:string)=>({matches:query.includes('960px')})));
  show();fireEvent.click(await screen.findByRole('button',{name:/Borowik/}));
  expect(await screen.findByText('Wczytywanie szczegółów znaleziska…')).toBeInTheDocument();
  expect(screen.queryByText('Każde odkrycie ma historię')).not.toBeInTheDocument();
  resolve(observation);
  expect(await screen.findByText('W lesie')).toBeInTheDocument();
  await waitFor(()=>expect(scroll).toHaveBeenCalledWith({block:'start',behavior:'smooth'}));
  delete (HTMLElement.prototype as {scrollIntoView?:unknown}).scrollIntoView;
});
it('odróżnia pustą mapę od braku wyników dla wybranych filtrów',async()=>{
  vi.spyOn(maps,'observations').mockResolvedValue({items:[],total:0,page:0,size:20});
  show();expect(await screen.findByRole('heading',{name:'Jeszcze pusto na tej ścieżce'})).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Gatunek'),{target:{value:'2'}});
  expect(await screen.findByRole('heading',{name:'Brak znalezisk dla tych filtrów'})).toBeInTheDocument();
});
it('zwijanie filtrów zachowuje wybór i pokazuje liczbę aktywnych filtrów',async()=>{
  const list=vi.spyOn(maps,'observations').mockResolvedValue({items:[],total:0,page:0,size:20});
  show();await screen.findByRole('heading',{name:'Jeszcze pusto na tej ścieżce'});
  const toggle=screen.getByRole('button',{name:'Filtry'});
  expect(toggle).toHaveAttribute('aria-expanded','false');
  fireEvent.click(toggle);
  fireEvent.change(screen.getByLabelText('Gatunek'),{target:{value:'2'}});
  await waitFor(()=>expect(list).toHaveBeenLastCalledWith('map',{speciesId:'2',from:'',to:''},0));
  expect(toggle).toHaveAccessibleName('Filtry (1)');
  fireEvent.click(toggle);expect(toggle).toHaveAttribute('aria-expanded','false');
  fireEvent.click(toggle);expect(screen.getByLabelText('Gatunek')).toHaveValue('2');
  fireEvent.click(screen.getByRole('button',{name:'Wyczyść'}));
  expect(toggle).toHaveAccessibleName('Filtry');
  expect(screen.getByLabelText('Gatunek')).toHaveValue('');
});
