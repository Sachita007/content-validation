import type { JobDetail } from '@media/shared';
import { ExternalLink, RotateCcw } from 'lucide-react';
import type { JobFileResponse } from '../api/types';
import { buttonVariants, Button } from './ui/Button';
import { Card } from './ui/Card';
import { JobRail, StatusPill } from './StatusPill';
import { cn } from '../lib/utils';
import { toProcessingIssue } from '../lib/displayErrors';

export type JobDetailPanelProps = {
  job: JobDetail | null;
  file: JobFileResponse['file'] | null;
  loading: boolean;
  fileLoading: boolean;
  retrying: boolean;
  streamError: string | null;
  onOpenFile(): Promise<void>;
  onRetry(): Promise<void>;
};

export function JobDetailPanel({
  job,
  file,
  loading,
  fileLoading,
  retrying,
  streamError,
  onOpenFile,
  onRetry
}: JobDetailPanelProps) {
  if (!job) {
    return (
      <Card className="grid min-h-[34rem] place-items-center text-center" aria-labelledby="detail-title">
        <div className="max-w-md">
          <p className="mb-2 font-mono text-xs font-bold uppercase tracking-[0.14em] text-signal">Review</p>
          {streamError ? (
            <>
              <h2 id="detail-title" className="font-display text-4xl leading-none tracking-[-0.055em]">Review unavailable</h2>
              <p className="mt-3 rounded-xl border border-alert/20 bg-alert/10 p-3 text-sm text-alert">{streamError}</p>
            </>
          ) : loading ? (
            <>
              <h2 id="detail-title" className="font-display text-4xl leading-none tracking-[-0.055em]">Loading review</h2>
              <p className="mt-3 text-ink/60">Fetching the latest job details…</p>
            </>
          ) : (
            <>
              <h2 id="detail-title" className="font-display text-4xl leading-none tracking-[-0.055em]">Select a job</h2>
              <p className="mt-3 text-ink/60">Choose a processing job to inspect labels, safety signals, attempts, and source access.</p>
            </>
          )}
        </div>
      </Card>
    );
  }

  return (
    <Card className="min-h-[34rem]" aria-labelledby="detail-title">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="mb-2 font-mono text-xs font-bold uppercase tracking-[0.14em] text-signal">Review</p>
          <h2 id="detail-title" className="font-display text-4xl leading-none tracking-[-0.055em]">{job.originalFilename}</h2>
          <p className="mt-2 text-sm text-ink/60">{formatBytes(job.sizeBytes)} · {job.mimeType} · {job.attemptCount} attempt{job.attemptCount === 1 ? '' : 's'}</p>
        </div>
        <StatusPill status={job.status} />
      </div>

      <JobRail status={job.status} />

      {loading ? <p className="text-sm text-ink/60">Loading job details…</p> : null}
      {streamError ? <p className="rounded-xl border border-alert/20 bg-alert/10 p-3 text-sm text-alert">{streamError}</p> : null}

      {job.status === 'failed' ? <ProcessingIssueBanner errorCode={job.lastErrorCode} /> : null}

      <div className="my-4 flex flex-wrap gap-3">
        <Button variant="ghost" type="button" onClick={onOpenFile} disabled={fileLoading}>
          <ExternalLink className="mr-2 size-4" aria-hidden="true" />
          {fileLoading ? 'Preparing link…' : file ? 'Refresh source link' : 'Get source link'}
        </Button>
        {file ? (
          <a className={cn(buttonVariants({ variant: 'secondary' }))} href={file.url} target="_blank" rel="noreferrer">
            Open source image
          </a>
        ) : null}
        <Button variant="secondary" type="button" onClick={onRetry} disabled={job.status !== 'failed' || retrying}>
          <RotateCcw className="mr-2 size-4" aria-hidden="true" />
          {retrying ? 'Retrying…' : 'Retry failed job'}
        </Button>
      </div>

      {job.result ? <ResultPanel job={job} /> : <p className="rounded-2xl border border-ink/10 bg-white/50 p-4 text-sm text-ink/60">{job.status === 'failed' ? 'Retry this failed review to request a fresh analysis.' : 'Results will appear here when processing completes.'}</p>}
    </Card>
  );
}

function ResultPanel({ job }: { job: JobDetail }) {
  const result = job.result;

  if (!result) {
    return null;
  }

  return (
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      <article className="grid gap-3 rounded-2xl border border-ink/10 bg-white/55 p-4 md:col-span-2">
        <span className="text-sm text-ink/60">Caption</span>
        <strong className="font-display text-3xl leading-tight tracking-[-0.04em]">{result.caption || 'No caption returned'}</strong>
      </article>

      <article className="grid gap-3 rounded-2xl border border-ink/10 bg-white/55 p-4">
        <span className="text-sm text-ink/60">SafeSearch</span>
        {result.flagged ? (
          <strong className="text-alert">Flagged: {result.flaggedCategories.join(', ')}</strong>
        ) : (
          <strong>Clear</strong>
        )}
        {result.safety ? (
          <dl className="grid gap-2">
            {Object.entries(result.safety).map(([category, likelihood]) => (
              <div className="flex justify-between border-t border-ink/10 pt-2" key={category}>
                <dt className="capitalize">{category}</dt>
                <dd className="font-mono text-sm">{likelihood}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </article>

      <article className="grid gap-3 rounded-2xl border border-ink/10 bg-white/55 p-4">
        <span className="text-sm text-ink/60">Labels</span>
        {result.labels.length === 0 ? (
          <p>No labels returned.</p>
        ) : (
          <ul className="grid gap-2">
            {result.labels.map((label) => (
              <li className="flex justify-between border-t border-ink/10 pt-2" key={label.name}>
                <span>{label.name}</span>
                <strong>{label.score === null ? '—' : `${Math.round(label.score * 100)}%`}</strong>
              </li>
            ))}
          </ul>
        )}
      </article>
    </div>
  );
}

function ProcessingIssueBanner({ errorCode }: { errorCode: string | null }) {
  const issue = toProcessingIssue(errorCode);

  return (
    <div className="my-4 grid gap-2 rounded-xl border border-alert/20 bg-alert/10 p-4 text-sm text-alert">
      <strong>{issue.title}</strong>
      <span>{issue.message}</span>
      {issue.supportCode ? <span className="font-mono text-xs uppercase tracking-[0.08em] text-alert/70">Reference: {issue.supportCode}</span> : null}
    </div>
  );
}

function formatBytes(value: number): string {
  return value >= 1024 * 1024 ? `${(value / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(value / 1024))} KB`;
}
