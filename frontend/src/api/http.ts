export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public fieldErrors: Record<string, string> = {}) {
    super(message);
  }
}

async function responseFor(path: string, options: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, { ...options, credentials: 'same-origin', signal: options.signal ?? AbortSignal.timeout(10000) });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Nie można połączyć się z serwerem. Sprawdź połączenie i spróbuj ponownie.');
  }
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/api/auth/')) window.dispatchEvent(new Event('mycomap:session-expired'));
    if (response.status >= 500) throw new ApiError(response.status, 'SERVICE_UNAVAILABLE', 'MycoMap jest chwilowo niedostępna. Spróbuj ponownie za chwilę.');
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, body?.code ?? 'HTTP_ERROR', typeof body?.code === 'string' && typeof body.message === 'string' ? body.message : 'Nie udało się wykonać tej czynności. Spróbuj ponownie.', body?.fieldErrors ?? {});
  }
  return response;
}
export async function request<T>(path:string, options:RequestInit={}):Promise<T> {
  const response=await responseFor(path,options);
  if(response.status===204)return undefined as T;
  try { return await response.json() as T; }
  catch { throw new ApiError(response.status, 'INVALID_RESPONSE', 'Nie udało się odczytać danych. Odśwież stronę i spróbuj ponownie.'); }
}

export async function mutate<T>(path: string, body?: unknown, method: 'POST' | 'PATCH' | 'DELETE' = 'POST'): Promise<T> {
  // Token jest pobierany przed każdą mutacją, również po zmianie sesji i po CSRF_INVALID.
  // Nie ponawiamy automatycznie POST — operacja mogła zostać już wykonana przed błędem sieci.
  const csrf = await request<{ token: string; headerName: string }>('/api/auth/csrf');
  return request<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json', [csrf.headerName]: csrf.token },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
