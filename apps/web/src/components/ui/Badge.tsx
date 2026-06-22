import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const badgeVariants = cva('inline-flex rounded-full px-2.5 py-1 font-mono text-[0.7rem] font-extrabold uppercase tracking-[0.08em]', {
  variants: {
    tone: {
      blue: 'bg-signal/10 text-[#1f4fbf]',
      amber: 'bg-amber/15 text-[#965606]',
      green: 'bg-emerald-700/15 text-emerald-800',
      red: 'bg-alert/10 text-alert',
      neutral: 'bg-ink/10 text-ink/70'
    }
  },
  defaultVariants: {
    tone: 'neutral'
  }
});

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>;

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
