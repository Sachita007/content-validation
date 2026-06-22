import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex min-h-10 items-center justify-center rounded-full border px-4 py-2 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal disabled:pointer-events-none disabled:opacity-55',
  {
    variants: {
      variant: {
        primary: 'border-signal bg-signal text-white shadow-[0_16px_40px_rgb(31_111_235_/_22%)] hover:bg-[#185fc9]',
        secondary: 'border-ink bg-ink text-white hover:bg-[#1d2a35]',
        ghost: 'border-ink/15 bg-white/55 text-ink hover:bg-white/80'
      }
    },
    defaultVariants: {
      variant: 'primary'
    }
  }
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ className, variant, ...props }, ref) {
  return <button ref={ref} className={cn(buttonVariants({ variant }), className)} {...props} />;
});

export { buttonVariants };
