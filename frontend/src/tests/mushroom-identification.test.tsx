import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { MushroomIdentification } from '../features/maps/MushroomIdentification';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('wysyła jedno zdjęcie po kliknięciu i ustawia gatunek dopiero po wyborze sugestii', async () => {
  const file = new File(['image'], 'grzyb.png', {type:'image/png'});
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/auth/csrf') return Response.json({token:'test',headerName:'X-CSRF-TOKEN'});
    expect(path).toBe('/api/photos/identify');
    expect((init?.body as FormData).get('photo')).toEqual(file);
    return Response.json([{ scientificName:'Boletus edulis', score:0.91 }]);
  });
  vi.stubGlobal('fetch', fetchMock);
  const onSelect = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}>
    <MushroomIdentification file={file} species={[{id:2,polishName:'Borowik szlachetny',latinName:'Boletus edulis'}]}
      onSelect={onSelect} disabled={false} />
  </QueryClientProvider>);
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Zaproponuj gatunek ze zdjęcia'}));
  const select = await screen.findByRole('button',{name:'Wybierz Borowik szlachetny'});
  expect(onSelect).not.toHaveBeenCalled();
  fireEvent.click(select);
  expect(onSelect).toHaveBeenCalledWith(2);
});
