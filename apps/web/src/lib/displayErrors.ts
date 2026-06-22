import { ApiError } from '../api/client';

export type ErrorIntent = 'auth' | 'upload' | 'jobs' | 'file' | 'retry' | 'stream' | 'request';

const ERROR_MESSAGES: Record<string, string> = {
  email_already_registered: 'An account already exists for this email. Sign in instead.',
  invalid_credentials: 'Email or password does not match.',
  invalid_refresh_token: 'Your session expired. Sign in again.',
  invalid_access_token: 'Your session expired. Sign in again.',
  missing_refresh_token: 'Your session expired. Sign in again.',
  unauthenticated: 'Sign in to continue.',
  user_not_found: 'We could not find that account. Sign in again.',
  missing_file: 'Choose an image before uploading.',
  empty_file: 'Choose an image that is not empty.',
  file_too_large: 'Choose an image that is 5MB or smaller.',
  unsupported_file_type: 'Use a JPG, PNG, or WebP image.',
  unsupported_file_extension: 'Use a .jpg, .jpeg, .png, or .webp file.',
  file_type_mismatch: 'The file extension and file type do not match. Choose a valid image.',
  invalid_image_signature: 'The selected file does not look like a valid JPG, PNG, or WebP image.',
  file_signature_mismatch: 'The file contents do not match the selected image type.',
  multipart_upload_error: 'The image upload could not be read. Choose the file again and retry.',
  queue_enqueue_failed: 'Processing could not start right now. Try again in a moment.',
  media_metadata_failed: 'The upload could not be saved. Try again.',
  job_not_found: 'That review is no longer available.',
  job_result_not_found: 'Results are not ready yet.',
  job_not_retryable: 'Only failed reviews can be retried.',
  job_updates_failed: 'Live updates paused. Refresh the queue to get the latest status.',
  job_updates_unavailable: 'This browser cannot stream live updates. Refresh the queue to check progress.',
  request_failed: 'The request could not be completed. Try again.'
};

const FALLBACK_BY_INTENT: Record<ErrorIntent, string> = {
  auth: 'Sign-in could not be completed. Check your details and try again.',
  upload: 'The upload could not be completed. Check the image and try again.',
  jobs: 'The review queue could not be refreshed. Try again.',
  file: 'The source image link could not be prepared. Try again.',
  retry: 'The retry could not be queued. Try again in a moment.',
  stream: 'Live updates paused. Refresh the queue to get the latest status.',
  request: 'The request could not be completed. Try again.'
};

const SAFE_PROCESSING_CODES: Record<string, true> = {
  provider_api_error: true,
  provider_configuration_error: true,
  provider_fetch_failed: true,
  provider_http_permanent: true,
  provider_http_transient: true,
  provider_malformed_response: true,
  provider_model_loading: true,
  provider_non_json_response: true,
  storage_access_denied: true,
  storage_download_failed: true,
  storage_empty_body: true,
  storage_object_not_found: true,
  storage_request_rejected: true,
  storage_unsupported_body: true,
  download_media_failed: true,
  generate_caption_failed: true,
  detect_labels_failed: true,
  detect_safety_failed: true,
  save_result_failed: true,
  record_failure_failed: true
};

export type ProcessingIssue = {
  title: string;
  message: string;
  supportCode: string | null;
};

export function toDisplayError(error: unknown, intent: ErrorIntent = 'request'): string {
  if (error instanceof ApiError) {
    return apiErrorMessage(error, intent);
  }

  if (error instanceof DOMException && error.name === 'AbortError') {
    return FALLBACK_BY_INTENT.stream;
  }

  if (error instanceof TypeError) {
    return 'We could not reach the service. Check your connection and try again.';
  }

  return FALLBACK_BY_INTENT[intent];
}

export function toProcessingIssue(errorCode: string | null): ProcessingIssue {
  if (!errorCode) {
    return {
      title: 'Processing stopped',
      message: 'The worker could not finish this review. Retry the job or upload a different image.',
      supportCode: null
    };
  }

  const supportCode = SAFE_PROCESSING_CODES[errorCode] ? errorCode : 'processing_unknown';

  if (errorCode === 'provider_model_loading' || errorCode === 'provider_fetch_failed') {
    return {
      title: 'AI provider temporarily unavailable',
      message: 'The review stopped while contacting an AI provider. Retry after a short wait.',
      supportCode
    };
  }

  if (errorCode === 'provider_api_error') {
    return {
      title: 'AI provider could not process this image',
      message: 'The provider rejected or rate-limited the request. Retry once, or upload a clearer image if it fails again.',
      supportCode
    };
  }

  if (errorCode === 'provider_malformed_response') {
    return {
      title: 'AI provider returned an unexpected result',
      message: 'The review result could not be trusted. Retry the job to request a fresh provider response.',
      supportCode
    };
  }

  if (errorCode === 'provider_configuration_error') {
    return {
      title: 'Processing service needs configuration',
      message: 'The worker is missing provider configuration. This needs an operator fix before retrying.',
      supportCode
    };
  }

  if (errorCode.includes('storage') || errorCode.includes('download')) {
    return {
      title: 'Source image could not be read',
      message: 'The worker could not read the original image. Retry, or upload the image again if it keeps failing.',
      supportCode
    };
  }

  return {
    title: 'Processing stopped',
    message: 'The worker could not finish this review. Retry the job or upload a different image.',
    supportCode
  };
}

function apiErrorMessage(error: ApiError, intent: ErrorIntent): string {
  const knownMessage = ERROR_MESSAGES[error.code];
  if (knownMessage) {
    return knownMessage;
  }

  if (error.status === 0) {
    return 'We could not reach the service. Check your connection and try again.';
  }

  if (error.status === 401) {
    return 'Your session expired. Sign in again.';
  }

  if (error.status === 403) {
    return 'You do not have access to that action.';
  }

  if (error.status === 404) {
    return 'That item is no longer available.';
  }

  if (error.status === 409) {
    return 'This action is not available for the current job state.';
  }

  if (error.status === 413) {
    return 'Choose an image that is 5MB or smaller.';
  }

  if (error.status === 429) {
    return 'Too many requests right now. Wait a minute, then try again.';
  }

  if (error.status >= 500) {
    return 'The service had a temporary problem. Try again in a moment.';
  }

  return FALLBACK_BY_INTENT[intent];
}
