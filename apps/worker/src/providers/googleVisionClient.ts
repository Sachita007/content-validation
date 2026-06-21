import type { LabelResult, SafetyLikelihood, SafetyResult } from '@media/shared';
import { PermanentProviderError, TransientProviderError, type ImageLabelProvider, type ImageSafetyProvider, type ProviderImageInput } from './types.js';
import { extractProviderErrorMessage, isRecord, readJson, throwForHttpStatus } from './http.js';

const GOOGLE_VISION_PROVIDER = 'Google Vision';
const DEFAULT_GOOGLE_VISION_ENDPOINT = 'https://vision.googleapis.com/v1/images:annotate';
const TRANSIENT_GOOGLE_STATUSES: Record<string, true> = {
  ABORTED: true,
  CANCELLED: true,
  DEADLINE_EXCEEDED: true,
  INTERNAL: true,
  RESOURCE_EXHAUSTED: true,
  UNAVAILABLE: true,
  UNKNOWN: true
};
const SAFETY_LIKELIHOODS: Record<SafetyLikelihood, true> = {
  UNKNOWN: true,
  VERY_UNLIKELY: true,
  UNLIKELY: true,
  POSSIBLE: true,
  LIKELY: true,
  VERY_LIKELY: true
};

export type GoogleVisionClientOptions = {
  apiKey: string;
  endpoint?: string | undefined;
  maxLabels?: number | undefined;
};

type GoogleVisionFeature = 'LABEL_DETECTION' | 'SAFE_SEARCH_DETECTION';

export class GoogleVisionClient implements ImageLabelProvider, ImageSafetyProvider {
  private readonly apiKey: string;
  private readonly endpoint: string;
  private readonly maxLabels: number;

  constructor(options: GoogleVisionClientOptions) {
    if (options.apiKey.length === 0) {
      throw new PermanentProviderError('Google Vision API key is required', 'provider_configuration_error');
    }

    this.apiKey = options.apiKey;
    this.endpoint = options.endpoint ?? DEFAULT_GOOGLE_VISION_ENDPOINT;
    this.maxLabels = options.maxLabels ?? 20;
  }

  static fromEnv(env: NodeJS.ProcessEnv = process.env): GoogleVisionClient {
    const apiKey = env.GOOGLE_VISION_API_KEY;
    if (!apiKey) {
      throw new PermanentProviderError('GOOGLE_VISION_API_KEY is required', 'provider_configuration_error');
    }

    const maxLabels = env.GOOGLE_VISION_MAX_LABELS ? Number.parseInt(env.GOOGLE_VISION_MAX_LABELS, 10) : undefined;
    if (maxLabels !== undefined && (!Number.isInteger(maxLabels) || maxLabels < 1)) {
      throw new PermanentProviderError('GOOGLE_VISION_MAX_LABELS must be a positive integer', 'provider_configuration_error');
    }

    return new GoogleVisionClient({
      apiKey,
      ...(env.GOOGLE_VISION_ENDPOINT ? { endpoint: env.GOOGLE_VISION_ENDPOINT } : {}),
      ...(maxLabels === undefined ? {} : { maxLabels })
    });
  }

  async detectLabels(image: ProviderImageInput): Promise<LabelResult[]> {
    const annotation = await this.annotate(image, 'LABEL_DETECTION');
    const labelAnnotations = annotation.labelAnnotations;
    if (labelAnnotations === undefined) {
      return [];
    }

    if (!Array.isArray(labelAnnotations)) {
      throw new PermanentProviderError(`${GOOGLE_VISION_PROVIDER} labelAnnotations is not an array`, 'provider_malformed_response', annotation);
    }

    return labelAnnotations.map((label): LabelResult => {
      if (!isRecord(label) || typeof label.description !== 'string') {
        throw new PermanentProviderError(`${GOOGLE_VISION_PROVIDER} returned a label without a description`, 'provider_malformed_response', label);
      }

      const score = label.score;
      if (score !== undefined && (typeof score !== 'number' || !Number.isFinite(score))) {
        throw new PermanentProviderError(`${GOOGLE_VISION_PROVIDER} returned a label with an invalid score`, 'provider_malformed_response', label);
      }

      return {
        name: label.description,
        score: score ?? null
      };
    });
  }

  async detectSafety(image: ProviderImageInput): Promise<SafetyResult> {
    const annotation = await this.annotate(image, 'SAFE_SEARCH_DETECTION');
    const safeSearch = annotation.safeSearchAnnotation;
    if (!isRecord(safeSearch)) {
      throw new PermanentProviderError(`${GOOGLE_VISION_PROVIDER} did not include safeSearchAnnotation`, 'provider_malformed_response', annotation);
    }

    return {
      adult: parseLikelihood(safeSearch.adult, 'adult', safeSearch),
      spoof: parseLikelihood(safeSearch.spoof, 'spoof', safeSearch),
      medical: parseLikelihood(safeSearch.medical, 'medical', safeSearch),
      violence: parseLikelihood(safeSearch.violence, 'violence', safeSearch),
      racy: parseLikelihood(safeSearch.racy, 'racy', safeSearch)
    };
  }

  private async annotate(image: ProviderImageInput, feature: GoogleVisionFeature): Promise<Record<string, unknown>> {
    let response: Response;
    try {
      response = await fetch(this.url(), {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          requests: [
            {
              image: { content: Buffer.from(image.bytes).toString('base64') },
              features: [{ type: feature, maxResults: this.maxLabels }]
            }
          ]
        })
      });
    } catch (error) {
      throw new TransientProviderError(`${GOOGLE_VISION_PROVIDER} request failed before receiving a response`, 'provider_fetch_failed', error);
    }

    const body = await readJson(response, GOOGLE_VISION_PROVIDER);
    if (!response.ok) {
      throwForHttpStatus(response, GOOGLE_VISION_PROVIDER, body);
    }

    if (isRecord(body) && isRecord(body.error)) {
      throw googleApiError(body.error);
    }

    if (!isRecord(body) || !Array.isArray(body.responses)) {
      throw new PermanentProviderError(`${GOOGLE_VISION_PROVIDER} returned an unexpected response shape`, 'provider_malformed_response', body);
    }

    const firstResponse = body.responses[0];
    if (!isRecord(firstResponse)) {
      throw new PermanentProviderError(`${GOOGLE_VISION_PROVIDER} did not include an annotation response`, 'provider_malformed_response', body);
    }

    if (isRecord(firstResponse.error)) {
      throw googleApiError(firstResponse.error);
    }

    return firstResponse;
  }

  private url(): string {
    const url = new URL(this.endpoint);
    url.searchParams.set('key', this.apiKey);
    return url.toString();
  }
}

function parseLikelihood(value: unknown, category: string, source: unknown): SafetyLikelihood {
  if (typeof value === 'string' && SAFETY_LIKELIHOODS[value as SafetyLikelihood]) {
    return value as SafetyLikelihood;
  }

  throw new PermanentProviderError(
    `${GOOGLE_VISION_PROVIDER} returned an invalid SafeSearch likelihood for ${category}`,
    'provider_malformed_response',
    source
  );
}

function googleApiError(error: Record<string, unknown>): PermanentProviderError | TransientProviderError {
  const status = typeof error.status === 'string' ? error.status : 'UNKNOWN';
  const message = extractProviderErrorMessage({ error }) ?? status;
  const ErrorClass = TRANSIENT_GOOGLE_STATUSES[status] ? TransientProviderError : PermanentProviderError;
  return new ErrorClass(`${GOOGLE_VISION_PROVIDER} returned an API error: ${message}`, 'provider_api_error', error);
}
