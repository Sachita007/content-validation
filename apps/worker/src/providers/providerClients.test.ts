import { describe, expect, it, vi } from 'vitest';
import type { ImageCaptionProvider, ImageLabelProvider, ImageSafetyProvider } from './types.js';
import { PermanentProviderError, TransientProviderError } from './types.js';
import { GoogleVisionClient } from './googleVisionClient.js';
import { HuggingFaceCaptionClient } from './huggingFaceCaptionClient.js';

const image = { bytes: new Uint8Array([1, 2, 3]), mimeType: 'image/png' };

describe('provider contracts', () => {
  it('allows fake providers in processing tests', async () => {
    const caption: ImageCaptionProvider = { generateCaption: async () => 'a cat' };
    const labels: ImageLabelProvider = { detectLabels: async () => [{ name: 'Cat', score: 0.9 }] };
    const safety: ImageSafetyProvider = {
      detectSafety: async () => ({
        adult: 'VERY_UNLIKELY',
        spoof: 'UNKNOWN',
        medical: 'UNLIKELY',
        violence: 'VERY_UNLIKELY',
        racy: 'POSSIBLE'
      })
    };

    await expect(caption.generateCaption(image)).resolves.toBe('a cat');
    await expect(labels.detectLabels(image)).resolves.toEqual([{ name: 'Cat', score: 0.9 }]);
    await expect(safety.detectSafety(image)).resolves.toMatchObject({ adult: 'VERY_UNLIKELY' });
  });
});

describe('HuggingFaceCaptionClient', () => {
  it('sends images through Hugging Face chat completions and normalizes captions', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      jsonResponse({
        choices: [{ message: { content: '  a cat on a sofa  ' } }]
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const client = new HuggingFaceCaptionClient({ apiToken: 'token' });

    await expect(client.generateCaption(image)).resolves.toBe('a cat on a sofa');

    const requestInit = fetchMock.mock.calls[0]?.[1];
    if (!requestInit) {
      throw new Error('Hugging Face request init was not captured');
    }
    expect(fetchMock).toHaveBeenCalledWith(
      'https://router.huggingface.co/v1/chat/completions',
      expect.objectContaining({ method: 'POST' })
    );
    expect(requestInit.headers).toMatchObject({
      Accept: 'application/json',
      Authorization: 'Bearer token',
      'Content-Type': 'application/json'
    });

    const payload = JSON.parse(String(requestInit.body)) as Record<string, unknown>;
    expect(payload).toMatchObject({
      model: 'zai-org/GLM-4.6V-Flash:zai-org',
      max_tokens: 512,
      temperature: 0.2,
      reasoning_effort: 'none'
    });
    expect(JSON.stringify(payload)).toContain('data:image/png;base64,AQID');
  });

  it('classifies retryable Hugging Face HTTP failures', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ error: { message: 'temporarily unavailable' } }, { status: 503 })));

    const client = new HuggingFaceCaptionClient({ apiToken: 'token' });

    await expect(client.generateCaption(image)).rejects.toBeInstanceOf(TransientProviderError);
  });

  it('rejects malformed Hugging Face success responses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ choices: [{ message: {} }] })));

    const client = new HuggingFaceCaptionClient({ apiToken: 'token' });

    await expect(client.generateCaption(image)).rejects.toBeInstanceOf(PermanentProviderError);
  });
});

describe('GoogleVisionClient', () => {
  it('normalizes label responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          responses: [
            {
              labelAnnotations: [
                { description: 'Cat', score: 0.98 },
                { description: 'Pet' }
              ]
            }
          ]
        })
      )
    );

    const client = new GoogleVisionClient({ apiKey: 'key' });

    await expect(client.detectLabels(image)).resolves.toEqual([
      { name: 'Cat', score: 0.98 },
      { name: 'Pet', score: null }
    ]);
  });

  it('normalizes SafeSearch responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          responses: [
            {
              safeSearchAnnotation: {
                adult: 'VERY_UNLIKELY',
                spoof: 'UNKNOWN',
                medical: 'UNLIKELY',
                violence: 'VERY_UNLIKELY',
                racy: 'POSSIBLE'
              }
            }
          ]
        })
      )
    );

    const client = new GoogleVisionClient({ apiKey: 'key' });

    await expect(client.detectSafety(image)).resolves.toEqual({
      adult: 'VERY_UNLIKELY',
      spoof: 'UNKNOWN',
      medical: 'UNLIKELY',
      violence: 'VERY_UNLIKELY',
      racy: 'POSSIBLE'
    });
  });

  it('rejects malformed Google Vision label scores', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          responses: [{ labelAnnotations: [{ description: 'Cat', score: 'high' }] }]
        })
      )
    );

    const client = new GoogleVisionClient({ apiKey: 'key' });

    await expect(client.detectLabels(image)).rejects.toBeInstanceOf(PermanentProviderError);
  });
});

function jsonResponse(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init
  });
}
