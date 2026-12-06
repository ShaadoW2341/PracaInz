import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { PasswordResetPage } from '../features/auth/PasswordResetPage';
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
function CurrentUrl(){const location=useLocation();return <span data-testid="url">{location.pathname+location.hash}</span>;}
function show(path:string,mode:'request'|'reset') {
  render(<MemoryRouter initialEntries={[path]}><Routes><Route path={mode==='request' ? '/forgot-password' : '/reset-password'} element={<><PasswordResetPage mode={mode} /><CurrentUrl /></>} /></Routes></MemoryRouter>);
}
it('wysyła prośbę o link z CSRF i pokazuje ogólny komunikat',async()=>{
  const fetch=vi.fn(async(url:string)=>url.endsWith('/csrf') ? Response.json({token:'csrf',headerName:'X-CSRF-TOKEN'}) : Response.json({message:'Jeśli konto istnieje, wyślemy link.'}));
  vi.stubGlobal('fetch',fetch);show('/forgot-password','request');
  fireEvent.change(screen.getByLabelText('Adres e-mail konta'),{target:{value:'konto@example.com'}});
  fireEvent.submit(screen.getByRole('button',{name:'Wyślij link do zmiany hasła'}).closest('form')!);
  expect(await screen.findByRole('status')).toHaveTextContent('Jeśli konto istnieje');
  expect(fetch.mock.calls[1][0]).toBe('/api/auth/forgot-password');
});
it('usuwa token z adresu, wymaga zgodnych haseł i wysyła token wyłącznie w POST',async()=>{
  const fetch=vi.fn().mockImplementation(async(url:string)=>url.endsWith('/csrf') ? Response.json({token:'csrf',headerName:'X-CSRF-TOKEN'}) : Response.json({message:'Hasło zostało zmienione.'}));
  vi.stubGlobal('fetch',fetch);const token='A'.repeat(43);show('/reset-password#token='+token,'reset');
  await waitFor(()=>expect(screen.getByTestId('url')).toHaveTextContent(/^\/reset-password$/));
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Nowe hasło'),{target:{value:'Nowe-haslo-2026!'}});
  fireEvent.change(screen.getByLabelText('Powtórz nowe hasło'),{target:{value:'Inne-haslo-2026!'}});
  const form=screen.getByRole('button',{name:'Zapisz nowe hasło'}).closest('form')!;fireEvent.submit(form);
  expect(await screen.findByRole('alert')).toHaveTextContent('Hasła muszą być takie same');expect(fetch).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Powtórz nowe hasło'),{target:{value:'Nowe-haslo-2026!'}});fireEvent.submit(form);
  expect(await screen.findByRole('heading',{name:'Hasło zmienione'})).toBeInTheDocument();
  const [url,options]=fetch.mock.calls[1];expect(url).toBe('/api/auth/reset-password');expect(options.method).toBe('POST');
  expect(new Headers(options.headers).get('X-CSRF-TOKEN')).toBe('csrf');expect(JSON.parse(options.body)).toEqual({token,password:'Nowe-haslo-2026!'});
});
