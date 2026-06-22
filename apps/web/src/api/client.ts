import { API_BASE_URL } from '../config';
import type {
  AuthSession,
  JobDetailResponse,
  JobFileResponse,
  JobsResponse,
  MediaUploadResponse,
  RetryJobResponse
} from './types';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type RequestOptions = {
  method?: string;
  body?: BodyInit;
  accessToken?: string;
  headers?: Record<string, string>;
};

export type SignupInput = {
  name: string;
  email: string;
  password: string;
};

export type LoginInput = {
  email: string;
  password: string;
};

export async function signup(input: SignupInput): Promise<AuthSession> {
  return request<AuthSession>('/auth/signup', {
    method: 'POST',
    body: JSON.stringify(input),
    headers: { 'Content-Type': 'application/json' }
  });
}

export async function login(input: LoginInput): Promise<AuthSession> {
  return request<AuthSession>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
    headers: { 'Content-Type': 'application/json' }
  });
}

export async function refreshSession(): Promise<AuthSession> {
  return request<AuthSession>('/auth/refresh', { method: 'POST' });
}

export async function logout(): Promise<void> {
  await request<void>('/auth/logout', { method: 'POST' });
}

export async function uploadMedia(accessToken: string, file: File): Promise<MediaUploadResponse> {
  const form = new FormData();
  form.append('file', file);

  return request<MediaUploadResponse>('/media/upload', {
    method: 'POST',
    accessToken,
    body: form
  });
}

export async function listJobs(accessToken: string): Promise<JobsResponse> {
  return request<JobsResponse>('/jobs', { accessToken });
}

export async function getJob(accessToken: string, jobId: string): Promise<JobDetailResponse> {
  return request<JobDetailResponse>(`/jobs/${jobId}`, { accessToken });
}

export async function getJobFile(accessToken: string, jobId: string): Promise<JobFileResponse> {
  return request<JobFileResponse>(`/jobs/${jobId}/file`, { accessToken });
}

export async function retryJob(accessToken: string, jobId: string): Promise<RetryJobResponse> {
  return request<RetryJobResponse>(`/jobs/${jobId}/retry`, {
    method: 'POST',
    accessToken
  });
}

export function getJobUpdatesUrl(jobId: string): string {
  return toUrl(`/jobs/${jobId}/events`);
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const init: RequestInit = {
    method: options.method ?? 'GET',
    credentials: 'include',
    headers: buildHeaders(options),
    ...(options.body ? { body: options.body } : {})
  };
  const response = await fetch(toUrl(path), init);

  if (!response.ok) {
    throw await toApiError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

function buildHeaders(options: RequestOptions): Record<string, string> {
  const headers = { ...options.headers };

  if (options.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  }

  return headers;
}

export function toUrl(path: string): string {
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

async function toApiError(response: Response): Promise<ApiError> {
  const body = await response.json().catch(() => null) as unknown;

  if (isErrorBody(body)) {
    return new ApiError(response.status, body.error.code, body.error.message);
  }

  return new ApiError(response.status, 'request_failed', `Request failed with HTTP ${response.status}`);
}

function isErrorBody(value: unknown): value is { error: { code: string; message: string } } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'error' in value &&
    typeof value.error === 'object' &&
    value.error !== null &&
    'code' in value.error &&
    typeof value.error.code === 'string' &&
    'message' in value.error &&
    typeof value.error.message === 'string'
  );
}
