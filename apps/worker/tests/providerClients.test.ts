import { describe, expect, it } from 'vitest';
import { PermanentProviderError, TransientProviderError } from '../src/providers/types';
import { readJson, throwForHttpStatus } from '../src/providers/http';
import { parseHuggingFaceCaptionResponse } from '../src/providers/huggingFaceCaptionClient';

describe('provider response handling', () => {
  it('classifies non-JSON permanent HTTP errors without retrying', async () => {
    const response = new Response('<html>unauthorized</html>', { status: 401 });

    await expect(readJson(response, 'Test provider')).rejects.toMatchObject({
      code: 'provider_http_permanent',
      kind: 'permanent'
    });
  });

  it('classifies non-JSON retryable HTTP errors as transient', async () => {
    const response = new Response('<html>unavailable</html>', { status: 503 });

    await expect(readJson(response, 'Test provider')).rejects.toMatchObject({
      code: 'provider_http_transient',
      kind: 'transient'
    });
  });

  it('classifies JSON retryable HTTP errors as transient with provider detail', () => {
    const body = { error: { message: 'rate limit exceeded' } };
    const response = new Response(JSON.stringify(body), { status: 429 });
    const throwStatus = () => throwForHttpStatus(response, 'Test provider', body);

    expect(throwStatus).toThrow(TransientProviderError);
    expect(throwStatus).toThrow('Test provider request failed with HTTP 429: rate limit exceeded');
  });

  it('classifies JSON non-retryable HTTP errors as permanent', () => {
    const body = { error: 'bad request' };
    const response = new Response(JSON.stringify(body), { status: 400 });
    const throwStatus = () => throwForHttpStatus(response, 'Test provider', body);

    expect(throwStatus).toThrow(PermanentProviderError);
    expect(throwStatus).toThrow('Test provider request failed with HTTP 400: bad request');
  });

  it('classifies non-JSON success responses as malformed provider responses', async () => {
    const response = new Response('not-json', { status: 200 });

    await expect(readJson(response, 'Test provider')).rejects.toMatchObject({
      code: 'provider_malformed_response',
      kind: 'permanent'
    });
  });

  it('rejects Hugging Face chat responses without choices', () => {
    expect(() => parseHuggingFaceCaptionResponse({ choices: [] })).toThrow(PermanentProviderError);
    expect(() => parseHuggingFaceCaptionResponse({ choices: [] })).toThrow('did not include caption choices');
  });

  it('normalizes Hugging Face chat completion content', () => {
    expect(
      parseHuggingFaceCaptionResponse({
        choices: [{ message: { content: '  a woman walking a dog  ' } }]
      })
    ).toBe('a woman walking a dog');
  });

  it('rejects empty Hugging Face chat completion content', () => {
    expect(() =>
      parseHuggingFaceCaptionResponse({
        choices: [{ message: { content: '   ' } }]
      })
    ).toThrow(PermanentProviderError);
  });

  it('keeps Hugging Face model-loading errors retryable', () => {
    expect(() => parseHuggingFaceCaptionResponse({ error: 'model loading', estimated_time: 2 })).toThrow(
      TransientProviderError
    );
  });
});
