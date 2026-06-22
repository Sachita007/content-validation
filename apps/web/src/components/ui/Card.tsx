import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export function Card({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={cn('rounded-[1.4rem] border border-ink/10 bg-white/75 p-5 shadow-[0_24px_80px_rgb(16_24_32_/_10%)] backdrop-blur', className)}
      {...props}
    />
  );
}
