import { isObjectStorageError } from '@media/storage';
import { isProviderError } from '../providers/types.js';

export type ProcessingFailureKind = 'permanent' | 'transient';

export type ProcessingStep =
  | 'load_job'
  | 'start_attempt'
  | 'download_media'
  | 'generate_caption'
  | 'detect_labels'
  | 'detect_safety'
  | 'save_result'
  | 'record_failure';

export type ProcessingFailureInput = {
  kind: ProcessingFailureKind;
  step: ProcessingStep;
  code: string;
  message: string;
  cause?: unknown;
};

export class ProcessingFailure extends Error {
  readonly kind: ProcessingFailureKind;
  readonly step: ProcessingStep;
  readonly code: string;
  readonly cause?: unknown;

  constructor(input: ProcessingFailureInput) {
    super(input.message);
    this.name = 'ProcessingFailure';
    this.kind = input.kind;
    this.step = input.step;
    this.code = input.code;
    this.cause = input.cause;
  }
}

export function isProcessingFailure(error: unknown): error is ProcessingFailure {
  return error instanceof ProcessingFailure;
}

export function toProcessingFailure(step: ProcessingStep, error: unknown): ProcessingFailure {
  if (isProcessingFailure(error)) {
    return error;
  }

  if (isProviderError(error)) {
    return new ProcessingFailure({
      kind: error.kind,
      step,
      code: error.code,
      message: error.message,
      cause: error
    });
  }

  if (isObjectStorageError(error)) {
    return new ProcessingFailure({
      kind: error.kind,
      step,
      code: error.code,
      message: error.message,
      cause: error
    });
  }

  return new ProcessingFailure({
    kind: 'transient',
    step,
    code: `${step}_failed`,
    message: getErrorMessage(error),
    cause: error
  });
}

export async function runProcessingStep<T>(step: ProcessingStep, operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw toProcessingFailure(step, error);
  }
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }

  if (typeof error === 'string' && error.length > 0) {
    return error;
  }

  return 'Worker processing step failed';
}
