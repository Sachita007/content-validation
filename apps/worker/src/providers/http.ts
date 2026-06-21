import { PermanentProviderError, TransientProviderError } from './types.js';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function readJson(response: Response, provider: string): Promise<unknown> {
  const bodyText = await response.text();

  try {
    return JSON.parse(bodyText) as unknown;
  } catch (error) {
    throw createNonJsonResponseError(response, provider, bodyText, error);
  }
}

export function throwForHttpStatus(response: Response, provider: string, body: unknown): never {
  const detail = extractProviderErrorMessage(body);
  const message = `${provider} request failed with HTTP ${response.status}${detail ? `: ${detail}` : ''}`;

  if (isRetryableHttpStatus(response.status)) {
    throw new TransientProviderError(message, 'provider_http_transient', body);
  }

  throw new PermanentProviderError(message, 'provider_http_permanent', body);
}

function createNonJsonResponseError(response: Response, provider: string, bodyText: string, error: unknown): PermanentProviderError | TransientProviderError {
  const cause = {
    status: response.status,
    bodyPreview: bodyText.slice(0, 512),
    error
  };

  if (response.ok) {
    return new PermanentProviderError(
      `${provider} returned a non-JSON success response`,
      'provider_malformed_response',
      cause
    );
  }

  if (isRetryableHttpStatus(response.status)) {
    return new TransientProviderError(
      `${provider} returned non-JSON HTTP ${response.status}`,
      'provider_http_transient',
      cause
    );
  }

  return new PermanentProviderError(
    `${provider} returned non-JSON HTTP ${response.status}`,
    'provider_http_permanent',
    cause
  );
}

function isRetryableHttpStatus(status: number): boolean {
  return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
}

export function extractProviderErrorMessage(body: unknown): string | null {
  if (!isRecord(body)) {
    return null;
  }

  const error = body.error;
  if (typeof error === 'string') {
    return error;
  }

  if (isRecord(error)) {
    const message = error.message;
    if (typeof message === 'string') {
      return message;
    }

    const status = error.status;
    return typeof status === 'string' ? status : null;
  }

  const message = body.message;
  return typeof message === 'string' ? message : null;
}

