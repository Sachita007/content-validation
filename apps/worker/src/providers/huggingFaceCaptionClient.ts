import { Buffer } from 'node:buffer';
import { PermanentProviderError, TransientProviderError, type ImageCaptionProvider, type ProviderImageInput } from './types.js';
import { extractProviderErrorMessage, isRecord, readJson, throwForHttpStatus } from './http.js';

const HUGGING_FACE_PROVIDER = 'Hugging Face image captioning';
const DEFAULT_HUGGING_FACE_ENDPOINT = 'https://router.huggingface.co/v1/chat/completions';
const DEFAULT_HUGGING_FACE_MODEL = 'zai-org/GLM-4.6V-Flash:zai-org';
const DEFAULT_CAPTION_PROMPT = 'Write one concise factual caption for this image. Return only the caption.';
const DEFAULT_MAX_TOKENS = 512;
const DEFAULT_TEMPERATURE = 0.2;
const DEFAULT_REASONING_EFFORT = 'none';

export type HuggingFaceCaptionClientOptions = {
  apiToken: string;
  model?: string | undefined;
  endpoint?: string | undefined;
  prompt?: string | undefined;
};

export class HuggingFaceCaptionClient implements ImageCaptionProvider {
  private readonly endpoint: string;
  private readonly apiToken: string;
  private readonly model: string;
  private readonly prompt: string;

  constructor(options: HuggingFaceCaptionClientOptions) {
    if (options.apiToken.length === 0) {
      throw new PermanentProviderError('Hugging Face API token is required', 'provider_configuration_error');
    }

    this.apiToken = options.apiToken;
    this.endpoint = options.endpoint ?? DEFAULT_HUGGING_FACE_ENDPOINT;
    this.model = options.model ?? DEFAULT_HUGGING_FACE_MODEL;
    this.prompt = options.prompt ?? DEFAULT_CAPTION_PROMPT;
  }

  static fromEnv(env: NodeJS.ProcessEnv = process.env): HuggingFaceCaptionClient {
    const apiToken = env.HUGGINGFACE_API_TOKEN;
    if (!apiToken) {
      throw new PermanentProviderError('HUGGINGFACE_API_TOKEN is required', 'provider_configuration_error');
    }

    return new HuggingFaceCaptionClient({
      apiToken,
      ...(env.HUGGINGFACE_CAPTION_MODEL ? { model: env.HUGGINGFACE_CAPTION_MODEL } : {}),
      ...(env.HUGGINGFACE_CAPTION_ENDPOINT ? { endpoint: env.HUGGINGFACE_CAPTION_ENDPOINT } : {}),
      ...(env.HUGGINGFACE_CAPTION_PROMPT ? { prompt: env.HUGGINGFACE_CAPTION_PROMPT } : {})
    });
  }

  async generateCaption(image: ProviderImageInput): Promise<string | null> {
    let response: Response;
    try {
      response = await fetch(this.endpoint, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${this.apiToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: this.model,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: this.prompt },
                {
                  type: 'image_url',
                  image_url: {
                    url: `data:${image.mimeType ?? 'application/octet-stream'};base64,${encodeBase64(image.bytes)}`
                  }
                }
              ]
            }
          ],
          max_tokens: DEFAULT_MAX_TOKENS,
          temperature: DEFAULT_TEMPERATURE,
          reasoning_effort: DEFAULT_REASONING_EFFORT
        })
      });
    } catch (error) {
      throw new TransientProviderError(
        `${HUGGING_FACE_PROVIDER} request failed before receiving a response`,
        'provider_fetch_failed',
        error
      );
    }

    const body = await readJson(response, HUGGING_FACE_PROVIDER);
    if (!response.ok) {
      throwForHttpStatus(response, HUGGING_FACE_PROVIDER, body);
    }

    return parseHuggingFaceCaptionResponse(body);
  }
}

export function parseHuggingFaceCaptionResponse(body: unknown): string | null {
  if (isRecord(body) && body.error !== undefined) {
    const code = typeof body.estimated_time === 'number' ? 'provider_model_loading' : 'provider_api_error';
    const ErrorClass = code === 'provider_model_loading' ? TransientProviderError : PermanentProviderError;
    throw new ErrorClass(
      `${HUGGING_FACE_PROVIDER} returned an API error: ${extractProviderErrorMessage(body) ?? 'unknown error'}`,
      code,
      body
    );
  }

  if (!isRecord(body) || !Array.isArray(body.choices) || body.choices.length === 0) {
    throw new PermanentProviderError(
      `${HUGGING_FACE_PROVIDER} did not include caption choices`,
      'provider_malformed_response',
      body
    );
  }

  const firstChoice = body.choices[0];
  if (!isRecord(firstChoice) || !isRecord(firstChoice.message) || typeof firstChoice.message.content !== 'string') {
    throw new PermanentProviderError(
      `${HUGGING_FACE_PROVIDER} did not include message content in the caption result`,
      'provider_malformed_response',
      body
    );
  }

  const caption = firstChoice.message.content.trim();
  if (caption.length === 0) {
    throw new PermanentProviderError(
      `${HUGGING_FACE_PROVIDER} returned an empty caption`,
      'provider_malformed_response',
      body
    );
  }

  return caption;
}

function encodeBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
}
