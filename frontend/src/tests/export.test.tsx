import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ExportButtons } from '../features/maps/ExportButtons';
import * as http from '../api/http';
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
it('przekazuje filtry i bbox, blokuje równoległy eksport oraz pokazuje błąd serwera',async()=>{
  let reject!:(error:Error)=>void;
  const request=vi.spyOn(http,'requestBlob').mockReturnValue(new Promise((_resolve,failure)=>{reject=failure;}));
  render(<ExportButtons mapId="map" filters={{speciesId:'2',from:'2026-01-01',to:''}} bbox="23,52,24,53" />);
  fireEvent.click(screen.getByRole('button',{name:'Pobierz CSV'}));
  expect(screen.getByRole('button',{name:'Pobierz GeoJSON'})).toBeDisabled();
  expect(request).toHaveBeenCalledWith('/api/maps/map/export?format=csv&speciesId=2&from=2026-01-01&bbox=23%2C52%2C24%2C53');
  reject(new Error('Cofnięto dostęp do mapy.'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Cofnięto dostęp');
});
