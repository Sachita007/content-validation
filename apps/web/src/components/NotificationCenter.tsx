import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { JobStatus, JobSummary } from '@media/shared';
import { Bell, CheckCircle2, Clock3, ShieldAlert, X } from 'lucide-react';
import { cn } from '../lib/utils';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';

export type NotificationCenterProps = {
  jobs: JobSummary[];
  onSelect(jobId: string): void;
};

type NoticeTone = 'blue' | 'amber' | 'green' | 'red';

type DashboardNotice = {
  id: string;
  jobId: string;
  title: string;
  message: string;
  createdAt: string;
  tone: NoticeTone;
  needsAttention: boolean;
};

export function NotificationCenter({ jobs, onSelect }: NotificationCenterProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
  const notices = useMemo(() => buildNotices(jobs), [jobs]);
  const attentionCount = notices.filter((notice) => notice.needsAttention).length;

  useEffect(() => {
    if (!open) {
      return;
    }

    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    window.requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLElement>('button')?.focus());

    return () => {
      (previouslyFocused ?? triggerRef.current)?.focus();
    };
  }, [open]);

  function handleDialogKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      return;
    }

    if (event.key !== 'Tab' || !dialogRef.current) {
      return;
    }

    const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex=\"-1\"])'))
      .filter((element) => !element.hasAttribute('disabled') && element.getAttribute('aria-hidden') !== 'true');
    const first = focusable[0];
    const last = focusable.at(-1);

    if (!first || !last) {
      event.preventDefault();
      return;
    }

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
      return;
    }

    if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function selectNotice(jobId: string) {
    onSelect(jobId);
    setOpen(false);
  }

  return (
    <div className="relative">
      <Button ref={triggerRef} className="relative" variant="ghost" type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}>
        <Bell className="mr-2 size-4" aria-hidden="true" />
        Notifications
        {attentionCount > 0 ? (
          <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-alert px-1.5 py-0.5 text-[0.65rem] font-bold leading-none text-white">
            {attentionCount > 9 ? '9+' : attentionCount}
          </span>
        ) : null}
      </Button>

      {open ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/30 p-4 backdrop-blur-sm" role="presentation" onMouseDown={() => setOpen(false)}>
          <section
            className="max-h-[min(42rem,calc(100vh-2rem))] w-full max-w-2xl overflow-hidden rounded-[1.4rem] border border-ink/10 bg-paper shadow-[0_32px_120px_rgb(16_24_32_/_24%)]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="notifications-title"
            ref={dialogRef}
            onKeyDown={handleDialogKeyDown}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header className="flex items-start justify-between gap-4 border-b border-ink/10 bg-white/65 p-5">
              <div>
                <p className="mb-2 font-mono text-xs font-bold uppercase tracking-[0.14em] text-signal">Review notices</p>
                <h2 id="notifications-title" className="font-display text-4xl leading-none tracking-[-0.055em]">Notification center</h2>
                <p className="mt-2 text-sm text-ink/60">Recent job outcomes and items that need review.</p>
              </div>
              <button
                className="rounded-full border border-ink/10 bg-white/70 p-2 text-ink/70 transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </header>

            <div className="max-h-[30rem] overflow-y-auto p-5">
              {notices.length === 0 ? (
                <div className="rounded-2xl border border-ink/10 bg-white/60 p-5 text-sm text-ink/65">
                  <strong className="mb-1 block text-ink">No notifications yet.</strong>
                  Upload an image and this panel will collect review progress, completed jobs, failed jobs, and flagged media.
                </div>
              ) : (
                <ul className="grid gap-3">
                  {notices.map((notice) => (
                    <li key={notice.id}>
                      <button
                        className="grid w-full grid-cols-[auto_1fr_auto] items-start gap-3 rounded-2xl border border-ink/10 bg-white/65 p-4 text-left transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
                        type="button"
                        onClick={() => selectNotice(notice.jobId)}
                      >
                        <NoticeIcon tone={notice.tone} />
                        <span className="grid gap-1">
                          <strong>{notice.title}</strong>
                          <span className="text-sm leading-5 text-ink/65">{notice.message}</span>
                          <span className="text-xs text-ink/45">{formatDate(notice.createdAt)}</span>
                        </span>
                        {notice.needsAttention ? <Badge tone="red">Review</Badge> : <Badge tone={notice.tone}>Status</Badge>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function buildNotices(jobs: JobSummary[]): DashboardNotice[] {
  return jobs
    .flatMap((job) => noticesForJob(job))
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
    .slice(0, 12);
}

function noticesForJob(job: JobSummary): DashboardNotice[] {
  if (job.flagged) {
    return [{
      id: `${job.id}:flagged`,
      jobId: job.id,
      title: 'Manual review needed',
      message: `${job.originalFilename} completed with safety flags. Open the job to review the SafeSearch signals.`,
      createdAt: job.updatedAt,
      tone: 'red',
      needsAttention: true
    }];
  }

  if (job.status === 'failed') {
    return [{
      id: `${job.id}:failed`,
      jobId: job.id,
      title: 'Retry available',
      message: `${job.originalFilename} did not finish processing. Open the job to retry it.`,
      createdAt: job.updatedAt,
      tone: 'red',
      needsAttention: true
    }];
  }

  if (job.status === 'completed') {
    return [{
      id: `${job.id}:completed`,
      jobId: job.id,
      title: 'Review complete',
      message: `${job.originalFilename} has caption, label, and safety results ready.`,
      createdAt: job.updatedAt,
      tone: 'green',
      needsAttention: false
    }];
  }

  return [{
    id: `${job.id}:${job.status}`,
    jobId: job.id,
    title: statusNoticeTitle(job.status),
    message: `${job.originalFilename} is ${statusNoticeMessage(job.status)}.`,
    createdAt: job.updatedAt,
    tone: job.status === 'processing' ? 'amber' : 'blue',
    needsAttention: false
  }];
}

function NoticeIcon({ tone }: { tone: NoticeTone }) {
  const iconClassName = 'size-5';
  const icon = tone === 'red'
    ? <ShieldAlert className={iconClassName} aria-hidden="true" />
    : tone === 'green'
      ? <CheckCircle2 className={iconClassName} aria-hidden="true" />
      : <Clock3 className={iconClassName} aria-hidden="true" />;

  return (
    <span className={cn('rounded-full p-2', tone === 'red' && 'bg-alert/10 text-alert', tone === 'green' && 'bg-emerald-700/10 text-emerald-800', tone === 'amber' && 'bg-amber/15 text-[#965606]', tone === 'blue' && 'bg-signal/10 text-signal')}>
      {icon}
    </span>
  );
}

function statusNoticeTitle(status: JobStatus): string {
  const titles: Record<JobStatus, string> = {
    pending: 'Preparing review',
    queued: 'Queued for review',
    processing: 'Processing started',
    completed: 'Review complete',
    failed: 'Retry available'
  };

  return titles[status];
}

function statusNoticeMessage(status: JobStatus): string {
  const messages: Record<JobStatus, string> = {
    pending: 'being prepared',
    queued: 'waiting for a worker',
    processing: 'being analyzed by the worker',
    completed: 'ready',
    failed: 'waiting for retry'
  };

  return messages[status];
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(value));
}
