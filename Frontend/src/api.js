const isLocalDevelopmentHost = typeof window !== 'undefined'
  && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

const API_BASE_URL = (import.meta.env.DEV && isLocalDevelopmentHost
  ? (import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api')
  : '/api')
  .replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, status, code, details, requestId) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export async function apiRequest(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      credentials: 'include',
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
  } catch (error) {
    throw new ApiError(
      `Could not reach the API at ${API_BASE_URL}. Check that the backend is running and the /api route is configured.`,
      0,
      'API_UNREACHABLE',
      error,
    );
  }

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const apiError = body?.error;
    throw new ApiError(
      apiError?.message || `Request failed with status ${response.status}.`,
      response.status,
      apiError?.code,
      apiError?.details,
      apiError?.requestId,
    );
  }
  return body;
}

export const getData = async (path) => (await apiRequest(path)).data;

export function listQuery(params = {}) {
  const query = new URLSearchParams({ page: '1', pageSize: '100', ...params });
  return `?${query.toString()}`;
}
