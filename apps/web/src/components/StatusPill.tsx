import type { JobStatus } from '@media/shared';
import { Badge } from './ui/Badge';
import { cn } from '../lib/utils';

const STATUS_LABELS: Record<JobStatus, string> = {
  pending: 'Pending',
  queued: 'Queued',
  processing: 'Processing',
  completed: 'Completed',
  failed: 'Failed'
};

const STATUS_TONES: Record<JobStatus, 'blue' | 'amber' | 'green' | 'red' | 'neutral'> = {
  pending: 'blue',
  queued: 'blue',
  processing: 'amber',
  completed: 'green',
  failed: 'red'
};

export function StatusPill({ status }: { status: JobStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>;
}

export function JobRail({ status }: { status: JobStatus }) {
  const steps: JobStatus[] = ['pending', 'queued', 'processing', status === 'failed' ? 'failed' : 'completed'];
  const activeIndex = Math.max(steps.indexOf(status), status === 'completed' || status === 'failed' ? 3 : 0);

  return (
    <ol className="my-5 grid grid-cols-4 gap-3" aria-label="Processing progress">
      {steps.map((step, index) => (
        <li className={cn('grid gap-1.5 font-mono text-[0.7rem] uppercase tracking-[0.08em] text-ink/45', index <= activeIndex && 'text-ink')} key={`${step}-${index}`}>
          <span className={cn('h-1.5 rounded-full bg-ink/15', index <= activeIndex && 'bg-signal')} />
          <span>{STATUS_LABELS[step]}</span>
        </li>
      ))}
    </ol>
  );
}
