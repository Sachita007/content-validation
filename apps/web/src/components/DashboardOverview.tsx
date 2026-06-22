import type { JobStatus, JobSummary } from '@media/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Clock3, Image as ImageIcon, ShieldAlert } from 'lucide-react';
import type { JobFileResponse } from '../api/types';
import { Card } from './ui/Card';
import { Badge } from './ui/Badge';

export type DashboardOverviewProps = {
  jobs: JobSummary[];
  selectedJobId: string | null;
  previewFile: JobFileResponse['file'] | null;
  previewLoading: boolean;
  previewError: string | null;
};

const IN_FLIGHT_STATUSES: Record<JobStatus, boolean> = {
  pending: true,
  queued: true,
  processing: true,
  completed: false,
  failed: false
};

export function DashboardOverview({ jobs, selectedJobId, previewFile, previewLoading, previewError }: DashboardOverviewProps) {
  const total = jobs.length;
  const inFlight = jobs.filter((job) => IN_FLIGHT_STATUSES[job.status]).length;
  const completed = jobs.filter((job) => job.status === 'completed').length;
  const failed = jobs.filter((job) => job.status === 'failed').length;
  const flagged = jobs.filter((job) => job.flagged).length;
  const selectedJob = jobs.find((job) => job.id === selectedJobId) ?? jobs[0] ?? null;
  const previewUrl = previewFile?.url ?? null;
  return (
    <section className="mx-auto mb-5 grid max-w-[86rem] gap-4 xl:grid-cols-[1.05fr_0.95fr]" aria-label="Review dashboard summary">
      <Card className="relative overflow-hidden p-0">
        <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)] lg:items-end">
          <div>
            <p className="mb-2 font-mono text-xs font-bold uppercase tracking-[0.14em] text-signal">Operations dashboard</p>
            <h2 className="font-display text-4xl leading-none tracking-[-0.055em] sm:text-5xl">Review queue health</h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/65">
              A single view for active processing, flagged media, completed reviews, and retry work.
            </p>
          </div>
          <CurrentReviewPreview job={selectedJob} previewUrl={previewUrl} previewLoading={previewLoading} previewError={previewError} />
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        <MetricCard icon={<Activity className="size-5" aria-hidden="true" />} label="Total reviews" value={total} note="All uploaded media jobs" tone="blue" />
        <MetricCard icon={<Clock3 className="size-5" aria-hidden="true" />} label="In flight" value={inFlight} note="Pending, queued, or processing" tone="amber" />
        <MetricCard icon={<ShieldAlert className="size-5" aria-hidden="true" />} label="Flagged" value={flagged} note="Needs manual attention" tone={flagged > 0 ? 'red' : 'green'} />
        <MetricCard
          icon={failed > 0 ? <AlertTriangle className="size-5" aria-hidden="true" /> : <CheckCircle2 className="size-5" aria-hidden="true" />}
          label="Completed / failed"
          value={`${completed}/${failed}`}
          note={failed > 0 ? 'Retries available for failed jobs' : 'No failed jobs in the queue'}
          tone={failed > 0 ? 'red' : 'green'}
        />
      </div>
    </section>
  );
}

type MetricCardProps = {
  icon: ReactNode;
  label: string;
  value: number | string;
  note: string;
  tone: 'blue' | 'amber' | 'green' | 'red';
};

function MetricCard({ icon, label, value, note, tone }: MetricCardProps) {
  return (
    <article className="rounded-[1.2rem] border border-ink/10 bg-white/70 p-4 shadow-[0_16px_50px_rgb(16_24_32_/_8%)] backdrop-blur">
      <div className="mb-4 flex items-center justify-between gap-3">
        <span className="rounded-full bg-ink/5 p-2 text-ink/70">{icon}</span>
        <Badge tone={tone}>{label}</Badge>
      </div>
      <strong className="font-display text-4xl leading-none tracking-[-0.05em]">{value}</strong>
      <p className="mt-2 text-sm text-ink/60">{note}</p>
    </article>
  );
}

type CurrentReviewPreviewProps = {
  job: JobSummary | null;
  previewUrl: string | null;
  previewLoading: boolean;
  previewError: string | null;
};

function CurrentReviewPreview({ job, previewUrl, previewLoading, previewError }: CurrentReviewPreviewProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(previewUrl && job && !imageFailed);

  useEffect(() => {
    setImageFailed(false);
  }, [previewUrl]);

  return (
    <div className="rounded-2xl border border-ink/10 bg-white/60 p-3 shadow-[0_16px_50px_rgb(16_24_32_/_8%)]">
      <div className="relative mb-3 aspect-[4/3] overflow-hidden rounded-xl border border-ink/10 bg-ink/5">
        {showImage && previewUrl && job ? (
          <img key={previewUrl} className="h-full w-full object-cover" src={previewUrl} alt={`Preview of ${job.originalFilename}`} decoding="async" onError={() => setImageFailed(true)} />
        ) : (
          <div className="grid h-full place-items-center p-4 text-center text-sm text-ink/55">
            <span>
              <ImageIcon className="mx-auto mb-2 size-8 text-ink/35" aria-hidden="true" />
              {previewFallbackCopy(job, previewError, imageFailed)}
            </span>
          </div>
        )}
        {previewLoading && job ? (
          <span className="absolute inset-x-3 bottom-3 rounded-full bg-paper/90 px-3 py-2 text-center font-mono text-[0.65rem] font-bold uppercase tracking-[0.12em] text-signal shadow-sm">
            Loading secure preview…
          </span>
        ) : null}
      </div>
      <span className="text-sm text-ink/60">Current focus</span>
      <strong className="mt-1 block max-w-[22rem] truncate text-lg">{job?.originalFilename ?? 'No active review'}</strong>
      <span className="mt-2 block text-sm text-ink/60">{job ? `${formatBytes(job.sizeBytes)} · updated ${formatDate(job.updatedAt)}` : 'Upload an image to start the first review.'}</span>
    </div>
  );
}

function previewFallbackCopy(job: JobSummary | null, previewError: string | null, imageFailed: boolean): string {
  if (!job) {
    return 'Upload an image to preview it here.';
  }

  if (previewError || imageFailed) {
    return 'Preview is unavailable. Open the source image from the review panel.';
  }

  return 'Secure preview is loading for the selected image.';
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(value));
}

function formatBytes(value: number): string {
  return value >= 1024 * 1024 ? `${(value / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(value / 1024))} KB`;
}
