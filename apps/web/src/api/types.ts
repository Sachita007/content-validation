import type { JobDetail, JobStatus, JobSummary } from '@media/shared';

export type User = {
  id: string;
  name: string;
  email: string;
};

export type AuthSession = {
  accessToken: string;
  user: User;
};

export type UploadedMedia = {
  mediaFileId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
  createdAt: string;
};

export type MediaUploadResponse = {
  jobId: string;
  status: JobStatus;
  mediaFile: UploadedMedia;
};

export type JobFileResponse = {
  file: {
    url: string;
    mediaFile: {
      mediaFileId: string;
      originalFilename: string;
      mimeType: string;
      sizeBytes: number;
      checksum: string | null;
      createdAt: string;
    };
  };
};

export type JobsResponse = {
  jobs: JobSummary[];
};

export type JobDetailResponse = {
  job: JobDetail;
};

export type RetryJobResponse = {
  jobId: string;
  status: JobStatus;
};
