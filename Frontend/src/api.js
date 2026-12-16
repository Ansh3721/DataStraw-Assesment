const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL
  || (import.meta.env.DEV ? 'http://localhost:3000/api' : '/api'))
  .replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, status, code, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiRequest(path, options = {}) {
  if (!API_BASE_URL) {
    throw new ApiError(
      'VITE_API_BASE_URL is missing. Set it to your deployed backend URL ending in /api, then redeploy the frontend.',
      0,
      'API_URL_NOT_CONFIGURED',
    );
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
  } catch (error) {
    throw new ApiError(
      `Could not reach the API at ${API_BASE_URL}. Check the deployed backend URL, backend status, and CORS allowlist.`,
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
    );
  }
  return body;
}

export const getData = async (path) => (await apiRequest(path)).data;

export function listQuery(params = {}) {
  const query = new URLSearchParams({ page: '1', pageSize: '100', ...params });
  return `?${query.toString()}`;
}
