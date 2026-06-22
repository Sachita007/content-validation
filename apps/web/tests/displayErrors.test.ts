import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api/client';
import { toDisplayError, toProcessingIssue } from '../src/lib/displayErrors';

describe('display error mapping', () => {
  it('shows safe upload validation messages instead of raw backend text', () => {
    const error = new ApiError(400, 'invalid_image_signature', 'File content is not a supported image');

    expect(toDisplayError(error, 'upload')).toBe('The selected file does not look like a valid JPG, PNG, or WebP image.');
  });

  it('falls back to status-based copy for unknown server errors', () => {
    const error = new ApiError(503, 'unexpected_provider_burst', 'provider stack trace and raw response');

    expect(toDisplayError(error, 'jobs')).toBe('The service had a temporary problem. Try again in a moment.');
  });

  it('uses wait-and-retry copy for rate limits', () => {
    const error = new ApiError(429, 'rate_limited', 'raw provider quota text');

    expect(toDisplayError(error, 'upload')).toBe('Too many requests right now. Wait a minute, then try again.');
  });

  it('does not expose provider error messages in processing issue copy', () => {
    expect(toProcessingIssue('provider_api_error')).toEqual({
      title: 'AI provider could not process this image',
      message: 'The provider rejected or rate-limited the request. Retry once, or upload a clearer image if it fails again.',
      supportCode: 'provider_api_error'
    });
  });

  it('does not expose unknown processing codes as support references', () => {
    expect(toProcessingIssue('provider raw url and stack')).toMatchObject({
      title: 'Processing stopped',
      supportCode: 'processing_unknown'
    });
  });
});
