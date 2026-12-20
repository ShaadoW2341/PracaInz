import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { MushroomIdentificationPage } from '../features/maps/MushroomIdentification';

vi.mock('../features/auth/AuthProvider', () => ({useAuth:()=>({user:{role:'USER'}})}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('wysyła kilka ujęć na żądanie i pokazuje polskie nazwy oraz brak nazwy', async () => {
  const files = ['cap.jpg','stem.jpg'].map(name=>new File(['image'],name,{type:'image/jpeg'}));
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/species') return Response.json([{id:2,polishName:'Borowik szlachetny',latinName:'Boletus edulis'}]);
    if (path === '/api/auth/csrf') return Response.json({token:'test',headerName:'X-CSRF-TOKEN'});
    expect(path).toBe('/api/photos/identify');
    expect((init?.body as FormData).getAll('photo')).toEqual(files);
    return Response.json([
      {scientificName:'Boletus edulis',score:0.91},
      {scientificName:'Amanita muscaria',polishName:'Muchomor czerwony',score:0.07},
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
  expect(await screen.findByText('Muchomor czerwony')).toBeInTheDocument();
  expect(screen.getByText('Brak polskiej nazwy w źródłach')).toBeInTheDocument();
  expect(screen.getByRole('heading',{name:'Atlas wybranych grzybów'})).toBeInTheDocument();
});
