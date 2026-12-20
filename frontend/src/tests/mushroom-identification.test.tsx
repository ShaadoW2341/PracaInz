import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { MushroomIdentificationPage } from '../features/maps/MushroomIdentification';

vi.mock('../features/auth/AuthProvider', () => ({useAuth:()=>({user:{role:'USER'}})}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('wysyła kilka ujęć na żądanie i pokazuje nazwy oraz podobne gatunki dla poszczególnych sugestii', async () => {
  const files = ['cap.jpg','stem.jpg'].map(name=>new File(['image'],name,{type:'image/jpeg'}));
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/species') return Response.json([{id:2,polishName:'Borowik szlachetny',latinName:'Boletus edulis'}]);
    if (path === '/api/auth/csrf') return Response.json({token:'test',headerName:'X-CSRF-TOKEN'});
    expect(path).toBe('/api/photos/identify');
    expect((init?.body as FormData).getAll('photo')).toEqual(files);
    return Response.json([
      {scientificName:'Boletus edulis',score:0.91,edibility:'choice'},
      {scientificName:'Amanita muscaria',polishName:'Muchomor czerwony',score:0.07,edibility:'poisonous'},
      {scientificName:'Boletus sp.',score:0.02},
    ]);
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>
    <MushroomIdentificationPage />
  </MemoryRouter></QueryClientProvider>);
  fireEvent.change(screen.getByLabelText('Zdjęcia do rozpoznania'),{target:{files}});
  expect(fetchMock.mock.calls.some(([path])=>path==='/api/photos/identify')).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'Zaproponuj gatunek ze zdjęć'}));
  expect(await screen.findByText('Muchomor czerwony', {selector:'.mushroom-suggestions strong'})).toBeInTheDocument();
  const bolete = screen.getByText('Boletus edulis', {selector:'.mushroom-suggestions i'}).closest('li')!;
  expect(within(bolete).getByText(/Jadalność sugerowanego gatunku \(Kindwise\): Jadalny/)).toBeVisible();
  expect(screen.getByText(/Kindwise\): Trujący/)).toBeVisible();
  expect(screen.getByText(/Nie potwierdzają jadalności okazu ze zdjęcia/)).toBeVisible();
  fireEvent.click(within(bolete).getByText('Z czym można pomylić ten gatunek?'));
  expect(within(bolete).getByText(/Goryczak żółciowy/)).toBeVisible();
  expect(within(bolete).queryByText(/Muchomor plamisty/)).not.toBeInTheDocument();
  const unknown = screen.getByText('Brak polskiej nazwy w źródłach').closest('li')!;
  expect(within(unknown).getByText(/Brak informacji o jadalności/)).toBeVisible();
  fireEvent.click(within(unknown).getByText('Z czym można pomylić ten gatunek?'));
  expect(within(unknown).getByText(/nie zawiera porównań/)).toBeVisible();
  expect(screen.getByRole('heading',{name:'Atlas wybranych grzybów'})).toBeInTheDocument();
  const atlasCard = (name:string) => screen.getByRole('heading',{name}).closest('article')!;
  expect(within(atlasCard('Borowik szlachetny')).getByText('Sugestia modelu')).toBeVisible();
  expect(within(atlasCard('Muchomor czerwony')).getByText('Sugestia modelu')).toBeVisible();
  expect(within(atlasCard('Lisówka pomarańczowa')).queryByText('Sugestia modelu')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Usuń z wyboru cap.jpg'}));
  expect(screen.queryByText('Sugestia modelu')).not.toBeInTheDocument();
});
