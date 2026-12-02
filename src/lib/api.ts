const LOCAL_TOKEN_KEY = 'scholardecision.token'
const SESSION_TOKEN_KEY = 'scholardecision.session-token'

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(LOCAL_TOKEN_KEY) ?? sessionStorage.getItem(SESSION_TOKEN_KEY)
  } catch {
    return null
  }
}

export function setAuthToken(token: string, remember: boolean) {
  try {
    localStorage.removeItem(LOCAL_TOKEN_KEY)
    sessionStorage.removeItem(SESSION_TOKEN_KEY)
    if (remember) localStorage.setItem(LOCAL_TOKEN_KEY, token)
    else sessionStorage.setItem(SESSION_TOKEN_KEY, token)
  } catch {
    // Abaikan jika browser memblokir storage.
  }
}

export function clearAuthToken() {
  try {
    localStorage.removeItem(LOCAL_TOKEN_KEY)
    sessionStorage.removeItem(SESSION_TOKEN_KEY)
  } catch {
    // Abaikan jika browser memblokir storage.
  }
}

export class HttpError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAuthToken()
  const headers = new Headers(init.headers)
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(path, { ...init, headers })
  const text = await response.text()
  let parsed: unknown = null
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = null
    }
  }

  if (!response.ok) {
    const message = (parsed && typeof parsed === 'object' && 'message' in parsed && typeof parsed.message === 'string')
      ? parsed.message
      : `Permintaan gagal (${response.status}).`
    throw new HttpError(response.status, message)
  }

  return parsed as T
}
