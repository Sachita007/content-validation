export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp'
] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export type JobStatus = 'pending' | 'queued' | 'processing' | 'completed' | 'failed';

export type AttemptStatus = 'started' | 'succeeded' | 'failed';

export type NotificationType = 'job_flagged' | 'job_failed' | 'job_completed';

export type SafetyLikelihood =
  | 'UNKNOWN'
  | 'VERY_UNLIKELY'
  | 'UNLIKELY'
  | 'POSSIBLE'
  | 'LIKELY'
  | 'VERY_LIKELY';

export type SafetyCategory = 'adult' | 'spoof' | 'medical' | 'violence' | 'racy';

export type SafetyResult = Record<SafetyCategory, SafetyLikelihood>;

export type LabelResult = {
  name: string;
  score: number | null;
};

export type JobResult = {
  jobId: string;
  caption: string | null;
  labels: LabelResult[];
  safety: SafetyResult | null;
  flagged: boolean;
  flaggedCategories: SafetyCategory[];
};

export type JobSummary = {
  id: string;
  status: JobStatus;
  originalFilename: string;
  mimeType: AllowedImageMimeType;
  sizeBytes: number;
  flagged: boolean;
  createdAt: string;
  updatedAt: string;
};

export type JobDetail = JobSummary & {
  result: JobResult | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  attemptCount: number;
};

export function isFlaggedLikelihood(value: SafetyLikelihood): boolean {
  return value === 'LIKELY' || value === 'VERY_LIKELY';
}

export function getFlaggedCategories(result: SafetyResult): SafetyCategory[] {
  return (Object.entries(result) as Array<[SafetyCategory, SafetyLikelihood]>)
    .filter(([, likelihood]) => isFlaggedLikelihood(likelihood))
    .map(([category]) => category);
}

export function isAllowedImageMimeType(value: string): value is AllowedImageMimeType {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(value);
}
