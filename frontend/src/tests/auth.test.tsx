import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../app/App';
import type { ReactNode } from 'react';
vi.mock('../features/maps/InteractiveMap', () => ({ InteractiveMap: () => <div aria-label="Mapa Twoich znalezisk" /> }));
vi.mock('../components/EditorDialog', () => ({ EditorDialog: ({label,children}:{label:string;children:ReactNode}) => <div role="dialog" aria-label={label}>{children}</div> }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function show(path = '/app') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></QueryClientProvider>);
}

function server(role:'USER'|'ADMIN'='USER') {
  let authenticated = false;
  const user = { id: 'test-user-id', username: 'LesnyStudent', email: 'student@example.com', role };
  const mock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/me') return Response.json(authenticated ? user : { code: 'UNAUTHENTICATED' }, { status: authenticated ? 200 : 401 });
    if (url === '/api/auth/csrf') return Response.json({ token: 'test-csrf', headerName: 'X-CSRF-TOKEN' });
    if (url === '/api/health') return Response.json({ status: 'UP', application: 'MycoMap', stage: 6 });
    if (url === '/api/species') return Response.json([{id:1,polishName:'Nieznany',latinName:null}]);
    if (url.startsWith('/api/admin/users?')) return Response.json({items:[{...user,enabled:true,emailVerified:true,createdAt:'2026-10-01T10:00:00Z'}],total:1,page:0,size:20});
    if (url.startsWith('/api/admin/species?')) return Response.json({items:[{id:1,polishName:'Nieznany',latinName:null,isActive:true}],total:1,page:0,size:20});
    if (url === '/api/admin/users/test-user-id') return Response.json({code:'LAST_ADMIN',message:'Nie można odebrać dostępu ostatniemu aktywnemu administratorowi.'},{status:409});
    if (url.startsWith('/api/maps?')) return Response.json({items:[{id:'test-map',name:'Moje znaleziska',description:'',isDefault:true,observationCount:0,canEdit:true,ownerUsername:'LesnyStudent',precision:'EXACT'}],total:1,page:0,size:50});
    if (url === '/api/maps/test-map') return Response.json({id:'test-map',name:'Moje znaleziska',description:'',isDefault:true,observationCount:0,canEdit:true,ownerUsername:'LesnyStudent',precision:'EXACT'});
    if (url.startsWith('/api/maps/test-map/observations')) return Response.json({items:[],total:0,page:0,size:20});
    if (url === '/api/auth/login') {
      expect(new Headers(init?.headers).get('X-CSRF-TOKEN')).toBe('test-csrf');
      if (JSON.parse(init?.body as string).password === 'bad-password') {
        return Response.json({ code: 'INVALID_CREDENTIALS', message: 'Nieprawidłowa nazwa użytkownika lub hasło.' }, { status: 401 });
      }
      authenticated = true;
      return Response.json(user);
    }
    if (url === '/api/auth/logout') {
      expect(new Headers(init?.headers).get('X-CSRF-TOKEN')).toBe('test-csrf');
      authenticated = false;
      return new Response(null, { status: 204 });
    }
    throw new Error('Nieoczekiwane żądanie testowe: ' + url);
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

it('przekierowuje niezalogowanego użytkownika z pulpitu do logowania', async () => {
  server(); show();
  expect(await screen.findByRole('heading', { name: 'Wróć na leśną ścieżkę' })).toBeInTheDocument();
  expect(screen.queryByText('Twoje leśne ścieżki.')).not.toBeInTheDocument();
});

it('pokazuje błąd hasła, loguje do pulpitu i usuwa dane konta po wylogowaniu', async () => {
  const mock = server(); show('/login');
  fireEvent.change(await screen.findByLabelText('Nazwa użytkownika'), { target: { value: 'LesnyStudent' } });
  fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'bad-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Nieprawidłowa nazwa użytkownika lub hasło.');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Zaloguj się' })).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'Lesna-wyprawa-2026' } });
  fireEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));
  expect(await screen.findByText('LesnyStudent')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Wyloguj się' }));
  expect(await screen.findByRole('heading', { name: 'Wróć na leśną ścieżkę' }, { timeout: 5000 })).toBeInTheDocument();
  expect(screen.queryByText('LesnyStudent')).not.toBeInTheDocument();
  expect(mock.mock.calls.some(([url]) => url === '/api/auth/logout')).toBe(true);
}, 15000);

it('nie wysyła rejestracji, jeżeli potwierdzenie hasła jest inne', async () => {
  const mock = server(); show('/register');
  fireEvent.change(await screen.findByLabelText('Nazwa użytkownika'), { target: { value: 'NowyStudent' } });
  fireEvent.change(screen.getByLabelText('Adres e-mail'), { target: { value: 'new@example.com' } });
  fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'Lesna-wyprawa-2026' } });
  fireEvent.change(screen.getByLabelText('Powtórz hasło'), { target: { value: 'Inne-haslo-2026' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Utwórz konto' }).closest('form')!);
  expect(await screen.findByText('Hasła muszą być takie same.')).toBeInTheDocument();
  expect(mock.mock.calls.some(([url]) => url === '/api/auth/register')).toBe(false);
});

it('potwierdza adres dopiero po kliknięciu użytkownika i wysyła token w treści POST', async () => {
  const mock = server();
  const original = mock.getMockImplementation()!;
  const token = 'A'.repeat(43);
  mock.mockImplementation(async (url, init) => {
    if (url === '/api/auth/verify-email') {
      expect(JSON.parse(init?.body as string)).toEqual({ token });
      expect(new Headers(init?.headers).get('X-CSRF-TOKEN')).toBe('test-csrf');
      return Response.json({ message: 'Adres e-mail został potwierdzony.' });
    }
    return original(url, init);
  });
  show('/verify-email#token=' + token);
  const confirm = await screen.findByRole('button', { name: 'Potwierdź adres' });
  expect(mock.mock.calls.some(([url]) => url === '/api/auth/verify-email')).toBe(false);
  fireEvent.click(confirm);
  expect(await screen.findByRole('heading', { name: 'Adres potwierdzony' })).toBeInTheDocument();
});

it('po wygaśnięciu linku pozwala poprosić o nowy', async () => {
  const mock = server();
  const original = mock.getMockImplementation()!;
  mock.mockImplementation(async (url, init) => {
    if (url === '/api/auth/verify-email') return Response.json({ code: 'VERIFICATION_INVALID', message: 'Link wygasł. Poproś o nowy.' }, { status: 400 });
    if (url === '/api/auth/resend-verification') return Response.json({ message: 'Jeśli konto wymaga potwierdzenia, wysłaliśmy link.' });
    return original(url, init);
  });
  show('/verify-email#token=' + 'A'.repeat(43));
  fireEvent.click(await screen.findByRole('button', { name: 'Potwierdź adres' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Link wygasł.');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Wyślij nowy link' })).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Adres e-mail konta'), { target: { value: 'student@example.com' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Wyślij nowy link' }).closest('form')!);
  expect(await screen.findByRole('status')).toHaveTextContent('wysłaliśmy link');
});

async function logInFromForm() {
  fireEvent.change(await screen.findByLabelText('Nazwa użytkownika'), { target: { value: 'LesnyStudent' } });
  fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'Lesna-wyprawa-2026' } });
  fireEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));
}

it('zwykły użytkownik nie otwiera administracji nawet przez bezpośredni adres', async () => {
  const mock = server('USER'); show('/app/admin');
  await logInFromForm();
  expect(await screen.findByRole('heading', { name: 'Twoje leśne ścieżki.' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Administracja' })).not.toBeInTheDocument();
  expect(mock.mock.calls.some(([url]) => url.startsWith('/api/admin/'))).toBe(false);
});

it('administrator ma panel i widzi odmowę odebrania dostępu ostatniemu administratorowi', async () => {
  server('ADMIN'); show('/login'); await logInFromForm();
  fireEvent.click(await screen.findByRole('link', { name: 'Administracja' }));
  expect(await screen.findByRole('heading', { name: 'Administracja.' })).toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Uprawnienia' }));
  fireEvent.change(screen.getByLabelText('Rola'), { target: { value: 'USER' } });
  fireEvent.click(screen.getByRole('button', { name: 'Zapisz uprawnienia' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('ostatniemu aktywnemu administratorowi');
  fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }));
  fireEvent.click(screen.getByRole('button', { name: 'Słownik gatunków' }));
  expect(await screen.findByRole('button', { name: 'Edytuj' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Dodaj gatunek' })).toBeEnabled();
});

it('po błędzie połączenia pozwala ponownie otworzyć ekran logowania', async () => {
  const mock = server();
  mock.mockResolvedValueOnce(new Response('Bad Gateway', {status:502}));
  show('/app');
  expect(await screen.findByRole('alert')).toHaveTextContent('Sprawdź połączenie');
  fireEvent.click(screen.getByRole('button',{name:'Spróbuj ponownie'}));
  expect(await screen.findByRole('heading',{name:'Wróć na leśną ścieżkę'})).toBeInTheDocument();
});
