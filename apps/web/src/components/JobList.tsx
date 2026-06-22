import type { JobSummary } from '@media/shared';
import { RefreshCw } from 'lucide-react';
import { cn } from '../lib/utils';
import { StatusPill } from './StatusPill';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Card } from './ui/Card';

export type JobListProps = {
  jobs: JobSummary[];
  selectedJobId: string | null;
  loading: boolean;
  onSelect(jobId: string): void;
  onRefresh(): void;
};

export function JobList({ jobs, selectedJobId, loading, onSelect, onRefresh }: JobListProps) {
  return (
    <Card aria-labelledby="jobs-title">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <p className="mb-2 font-mono text-xs font-bold uppercase tracking-[0.14em] text-signal">Ledger</p>
          <h2 id="jobs-title" className="font-display text-3xl leading-none tracking-[-0.055em]">Processing jobs</h2>
        </div>
        <Button variant="ghost" type="button" onClick={onRefresh} disabled={loading}>
          <RefreshCw className={cn('mr-2 size-4', loading && 'animate-spin')} aria-hidden="true" />
          {loading ? 'Refreshing…' : 'Refresh'}
        </Button>
      </div>

      {jobs.length === 0 ? (
        <p className="rounded-2xl border border-ink/10 bg-white/50 p-4 text-sm text-ink/60">No jobs yet. Upload an image to start the first review.</p>
      ) : (
        <ul className="grid gap-3">
          {jobs.map((job) => (
            <li key={job.id}>
              <button
                className={cn(
                  'relative grid w-full grid-cols-[1fr_auto] items-center gap-3 overflow-hidden rounded-2xl border border-ink/10 bg-white/55 p-3 text-left transition hover:bg-white/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal',
                  job.id === selectedJobId && 'border-signal/65 shadow-[inset_0_0_0_1px_rgb(31_111_235_/_20%)]'
                )}
                type="button"
                onClick={() => onSelect(job.id)}
              >
                {job.id === selectedJobId ? (
                  <span className="absolute inset-y-0 -left-1/3 w-1/3 animate-[scan_2.4s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-signal/50 to-transparent" aria-hidden="true" />
                ) : null}
                <span className="relative grid gap-1">
                  <strong>{job.originalFilename}</strong>
                  <span className="text-sm text-ink/60">{formatDate(job.createdAt)} · {formatBytes(job.sizeBytes)}</span>
                </span>
                <span className="relative flex flex-col items-end gap-1.5">
                  {job.flagged ? <Badge tone="red">Flagged</Badge> : null}
                  <StatusPill status={job.status} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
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
