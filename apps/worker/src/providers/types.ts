import type { LabelResult, SafetyResult } from '@media/shared';

export type ProviderErrorKind = 'permanent' | 'transient';

export type ProviderErrorCode =
  | 'provider_api_error'
  | 'provider_configuration_error'
  | 'provider_fetch_failed'
  | 'provider_http_permanent'
  | 'provider_http_transient'
  | 'provider_malformed_response'
  | 'provider_model_loading'
  | 'provider_non_json_response';

export type ProviderImageInput = {
  bytes: Uint8Array;
  mimeType?: string;
};

export interface ImageCaptionProvider {
  generateCaption(image: ProviderImageInput): Promise<string | null>;
}

export interface ImageLabelProvider {
  detectLabels(image: ProviderImageInput): Promise<LabelResult[]>;
}

export interface ImageSafetyProvider {
  detectSafety(image: ProviderImageInput): Promise<SafetyResult>;
}

export type ImageAnalysisProviders = {
  caption: ImageCaptionProvider;
  labels: ImageLabelProvider;
  safety: ImageSafetyProvider;
};

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly kind: ProviderErrorKind,
    readonly code: ProviderErrorCode,
    readonly cause?: unknown,
    readonly retryable: boolean = kind === 'transient'
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

export class PermanentProviderError extends ProviderError {
  constructor(message: string, code: ProviderErrorCode, cause?: unknown) {
    super(message, 'permanent', code, cause);
    this.name = 'PermanentProviderError';
  }
}

export class TransientProviderError extends ProviderError {
  constructor(message: string, code: ProviderErrorCode, cause?: unknown) {
    super(message, 'transient', code, cause);
    this.name = 'TransientProviderError';
  }
}

export function isProviderError(error: unknown): error is ProviderError {
  return error instanceof ProviderError;
}
