import { useEffect, useState } from 'react';
import type { JobDetail, JobSummary } from '@media/shared';
import { ApiError, getJob, getJobFile, listJobs, login, logout, refreshSession, retryJob, signup, uploadMedia, type LoginInput, type SignupInput } from '../api/client';
import { streamJobUpdates } from '../api/jobUpdates';
import type { AuthSession, JobFileResponse } from '../api/types';

export function useMediaWorkbench() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [booting, setBooting] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [selectedJob, setSelectedJob] = useState<JobDetail | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [jobFile, setJobFile] = useState<JobFileResponse['file'] | null>(null);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [fileLoading, setFileLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  const accessToken = session?.accessToken ?? null;

  useEffect(() => {
    void (async () => {
      try {
        setSession(await refreshSession());
      } catch {
        setSession(null);
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!accessToken) {
      setJobs([]);
      setSelectedJob(null);
      setSelectedJobId(null);
      return;
    }

    void loadJobs(accessToken);
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken || !selectedJobId) {
      return;
    }

    void loadJobDetail(accessToken, selectedJobId);
  }, [accessToken, selectedJobId]);

  useEffect(() => {
    if (!accessToken || !selectedJob || selectedJob.status === 'completed' || selectedJob.status === 'failed') {
      return;
    }

    const controller = new AbortController();
    setStreamError(null);

    void streamJobUpdates(accessToken, selectedJob.id, {
      signal: controller.signal,
      onUpdate(job) {
        setSelectedJob(job);
        upsertJobSummary(job);
      },
      onError(error) {
        setStreamError(toDisplayError(error));
      }
    });

    return () => controller.abort();
  }, [accessToken, selectedJob?.id, selectedJob?.status]);

  async function handleLogin(input: LoginInput) {
    setAuthLoading(true);
    setAuthError(null);

    try {
      setSession(await login(input));
    } catch (error) {
      setAuthError(toDisplayError(error));
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSignup(input: SignupInput) {
    setAuthLoading(true);
    setAuthError(null);

    try {
      setSession(await signup(input));
    } catch (error) {
      setAuthError(toDisplayError(error));
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogout() {
    try {
      await logout();
    } finally {
      setSession(null);
      setJobs([]);
      setSelectedJob(null);
      setSelectedJobId(null);
    }
  }

  async function handleUpload(file: File) {
    if (!accessToken) {
      return;
    }

    setUploadLoading(true);
    setUploadError(null);

    try {
      const uploaded = await uploadMedia(accessToken, file);
      await loadJobs(accessToken, uploaded.jobId);
      setSelectedJobId(uploaded.jobId);
    } catch (error) {
      setUploadError(toDisplayError(error));
    } finally {
      setUploadLoading(false);
    }
  }

  async function handleOpenFile() {
    if (!accessToken || !selectedJob) {
      return;
    }

    setFileLoading(true);

    try {
      const response = await getJobFile(accessToken, selectedJob.id);
      setJobFile(response.file);
    } catch (error) {
      setStreamError(toDisplayError(error));
    } finally {
      setFileLoading(false);
    }
  }

  async function handleRetry() {
    if (!accessToken || !selectedJob) {
      return;
    }

    setRetrying(true);
    setStreamError(null);

    try {
      await retryJob(accessToken, selectedJob.id);
      await loadJobDetail(accessToken, selectedJob.id);
      await loadJobs(accessToken, selectedJob.id);
    } catch (error) {
      setStreamError(toDisplayError(error));
    } finally {
      setRetrying(false);
    }
  }

  function selectJob(jobId: string) {
    setSelectedJobId(jobId);
    setSelectedJob(null);
    setJobFile(null);
    setStreamError(null);
  }

  async function refreshJobs() {
    if (accessToken) {
      await loadJobs(accessToken);
    }
  }

  async function loadJobs(token: string, nextSelectedJobId = selectedJobId) {
    setJobsLoading(true);

    try {
      const response = await listJobs(token);
      setJobs(response.jobs);
      if (!nextSelectedJobId && response.jobs[0]) {
        setSelectedJobId(response.jobs[0].id);
      }
    } catch (error) {
      if (isUnauthorized(error)) {
        setSession(null);
      }
    } finally {
      setJobsLoading(false);
    }
  }

  async function loadJobDetail(token: string, jobId: string) {
    setDetailLoading(true);
    setJobFile(null);

    try {
      const response = await getJob(token, jobId);
      setSelectedJob(response.job);
      upsertJobSummary(response.job);
    } catch (error) {
      setStreamError(toDisplayError(error));
    } finally {
      setDetailLoading(false);
    }
  }

  function upsertJobSummary(job: JobDetail) {
    const summary: JobSummary = {
      id: job.id,
      status: job.status,
      originalFilename: job.originalFilename,
      mimeType: job.mimeType,
      sizeBytes: job.sizeBytes,
      flagged: job.flagged,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt
    };

    setJobs((current) => {
      if (!current.some((item) => item.id === job.id)) {
        return [summary, ...current];
      }

      return current.map((item) => (item.id === job.id ? summary : item));
    });
  }

  return {
    session,
    booting,
    authError,
    authLoading,
    jobs,
    selectedJob,
    selectedJobId,
    jobFile,
    jobsLoading,
    detailLoading,
    uploadLoading,
    fileLoading,
    retrying,
    uploadError,
    streamError,
    handleLogin,
    handleSignup,
    handleLogout,
    handleUpload,
    handleOpenFile,
    handleRetry,
    selectJob,
    refreshJobs
  };
}

function toDisplayError(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }

  return error instanceof Error ? error.message : 'Request failed';
}

function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}
