import type { InputHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export function Input({ className, ...props }: InputProps) {
  return (
    <input
      className={cn(
        'rounded-xl border border-ink/15 bg-white px-3.5 py-3 text-ink shadow-sm outline-none transition placeholder:text-ink/35 focus:border-signal focus:ring-4 focus:ring-signal/15',
        className
      )}
      {...props}
    />
  );
}
