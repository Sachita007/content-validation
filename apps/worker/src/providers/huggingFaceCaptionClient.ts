import { PermanentProviderError, TransientProviderError, type ImageCaptionProvider, type ProviderImageInput } from './types.js';
import { extractProviderErrorMessage, isRecord, readJson, throwForHttpStatus } from './http.js';

const HUGGING_FACE_PROVIDER = 'Hugging Face image captioning';
const DEFAULT_HUGGING_FACE_MODEL = 'Salesforce/blip-image-captioning-base';

export type HuggingFaceCaptionClientOptions = {
  apiToken: string;
  model?: string | undefined;
  endpoint?: string | undefined;
};

export class HuggingFaceCaptionClient implements ImageCaptionProvider {
  private readonly endpoint: string;
  private readonly apiToken: string;

  constructor(options: HuggingFaceCaptionClientOptions) {
    if (options.apiToken.length === 0) {
      throw new PermanentProviderError('Hugging Face API token is required', 'provider_configuration_error');
    }

    this.apiToken = options.apiToken;
    this.endpoint = options.endpoint ?? `https://api-inference.huggingface.co/models/${options.model ?? DEFAULT_HUGGING_FACE_MODEL}`;
  }

  static fromEnv(env: NodeJS.ProcessEnv = process.env): HuggingFaceCaptionClient {
    const apiToken = env.HUGGINGFACE_API_TOKEN;
    if (!apiToken) {
      throw new PermanentProviderError('HUGGINGFACE_API_TOKEN is required', 'provider_configuration_error');
    }

    return new HuggingFaceCaptionClient({
      apiToken,
      ...(env.HUGGINGFACE_IMAGE_CAPTION_MODEL ? { model: env.HUGGINGFACE_IMAGE_CAPTION_MODEL } : {}),
      ...(env.HUGGINGFACE_IMAGE_CAPTION_ENDPOINT ? { endpoint: env.HUGGINGFACE_IMAGE_CAPTION_ENDPOINT } : {})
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
          ...(image.mimeType ? { 'Content-Type': image.mimeType } : {})
        },
        body: image.bytes as unknown as BodyInit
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
  if (isRecord(body) && typeof body.error === 'string') {
    const code = typeof body.estimated_time === 'number' ? 'provider_model_loading' : 'provider_api_error';
    const ErrorClass = code === 'provider_model_loading' ? TransientProviderError : PermanentProviderError;
    throw new ErrorClass(`${HUGGING_FACE_PROVIDER} returned an API error: ${extractProviderErrorMessage(body) ?? body.error}`, code, body);
  }

  if (Array.isArray(body) && body.length === 0) {
    throw new PermanentProviderError(
      `${HUGGING_FACE_PROVIDER} returned no caption results`,
      'provider_malformed_response',
      body
    );
  }

  const captionResult = Array.isArray(body) ? body[0] : body;

  if (!isRecord(captionResult) || typeof captionResult.generated_text !== 'string') {
    throw new PermanentProviderError(
      `${HUGGING_FACE_PROVIDER} did not include generated_text in the caption result`,
      'provider_malformed_response',
      body
    );
  }

  const caption = captionResult.generated_text.trim();
  return caption.length > 0 ? caption : null;
}
