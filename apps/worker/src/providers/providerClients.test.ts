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
  it('normalizes image caption responses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse([{ generated_text: '  a cat on a sofa  ' }])));

    const client = new HuggingFaceCaptionClient({ apiToken: 'token' });

    await expect(client.generateCaption(image)).resolves.toBe('a cat on a sofa');
  });

  it('classifies retryable Hugging Face HTTP failures', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ error: 'model loading' }, { status: 503 })));

    const client = new HuggingFaceCaptionClient({ apiToken: 'token' });

    await expect(client.generateCaption(image)).rejects.toBeInstanceOf(TransientProviderError);
  });

  it('rejects malformed Hugging Face success responses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse([{ text: 'missing generated_text' }])));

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
