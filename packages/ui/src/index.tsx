import { cva, type VariantProps } from 'class-variance-authority';
import { clsx, type ClassValue } from 'clsx';
import * as React from 'react';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] focus-visible:ring-offset-2 focus-visible:ring-offset-[#080C14] disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
  {
    variants: {
      variant: {
        primary:
          'bg-[#5146CE] text-[#F8FAFC] border border-[#6366F1]/70 shadow-sm hover:bg-[#4338CA]',
        secondary:
          'bg-[#111827] text-[#F8FAFC] border border-[#364466] hover:border-[#22D3EE]/70 hover:bg-[#172136]',
        ghost: 'text-[#E2E8F0] hover:bg-[#111827] hover:text-[#F8FAFC]',
        cyan: 'bg-[#22D3EE] text-[#080C14] hover:bg-[#67E8F9]',
        outline:
          'border border-[#364466] bg-transparent text-[#F8FAFC] hover:bg-[#111827] hover:border-[#6366F1]',
      },
      size: {
        sm: 'h-9 px-3.5 text-xs',
        md: 'h-11 px-5 text-sm',
        lg: 'h-12 px-6 text-base',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  ),
);
Button.displayName = 'Button';

export const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tracking-wide',
  {
    variants: {
      variant: {
        cyan: 'border-[#22D3EE]/35 bg-[#22D3EE]/10 text-[#67E8F9]',
        indigo: 'border-[#6366F1]/45 bg-[#6366F1]/15 text-[#C7D2FE]',
        success: 'border-[#10B981]/40 bg-[#10B981]/12 text-[#6EE7B7]',
        neutral: 'border-[#364466] bg-[#111827] text-[#CBD5E1]',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'rounded-xl border border-[#243049] bg-[#111827] text-[#F8FAFC] shadow-[0_12px_36px_rgba(0,0,0,0.28)]',
        className,
      )}
      {...props}
    />
  ),
);
Card.displayName = 'Card';

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-1.5 p-6', className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn('text-lg font-semibold tracking-tight text-[#F8FAFC]', className)}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-sm leading-relaxed text-[#CBD5E1]', className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-6 pb-6', className)} {...props} />;
}

export function CardFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex items-center px-6 pb-6 pt-2', className)} {...props} />;
}

export const Label = React.forwardRef<
  HTMLLabelElement,
  React.LabelHTMLAttributes<HTMLLabelElement>
>(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn('block text-sm font-medium text-[#E2E8F0]', className)}
    {...props}
  />
));
Label.displayName = 'Label';

const fieldBaseClass =
  'flex w-full rounded-xl border border-[#33415E] bg-[#0B1220] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-[#94A3B8] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] focus-visible:border-[#22D3EE] disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-[#F87171]';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(fieldBaseClass, 'h-11', className)} {...props} />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(fieldBaseClass, 'min-h-[112px] py-3', className)} {...props} />
));
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...props }, ref) => (
  <select ref={ref} className={cn(fieldBaseClass, 'h-11', className)} {...props} />
));
Select.displayName = 'Select';

export interface SwitchProps {
  id?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  disabled?: boolean;
}

export function Switch({
  id,
  checked,
  onCheckedChange,
  disabled,
  ...ariaProps
}: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] focus-visible:ring-offset-2 focus-visible:ring-offset-[#080C14] disabled:cursor-not-allowed disabled:opacity-50',
        checked
          ? 'border-[#10B981] bg-[#10B981]'
          : 'border-[#364466] bg-[#0B1220]',
      )}
      {...ariaProps}
    >
      <span
        className={cn(
          'pointer-events-none block h-5 w-5 rounded-full bg-[#F8FAFC] shadow transition-transform motion-reduce:transition-none',
          checked ? 'translate-x-6' : 'translate-x-1',
        )}
      />
    </button>
  );
}

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'info' | 'success' | 'error';
}

export function Alert({ className, variant = 'info', ...props }: AlertProps) {
  const styles =
    variant === 'success'
      ? 'border-[#10B981]/50 bg-[#10B981]/10 text-[#A7F3D0]'
      : variant === 'error'
        ? 'border-[#F87171]/50 bg-[#7F1D1D]/30 text-[#FECACA]'
        : 'border-[#22D3EE]/35 bg-[#22D3EE]/10 text-[#CFFAFE]';

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={cn('rounded-xl border px-4 py-3 text-sm leading-relaxed', styles, className)}
      {...props}
    />
  );
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 28 28"
      className={cn('h-6 w-6 text-[#22D3EE]', className)}
      fill="none"
    >
      <path
        d="M14 2L25 14L14 26L3 14L14 2Z"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M14 8L19.5 14L14 20L8.5 14L14 8Z"
        fill="#6366F1"
      />
    </svg>
  );
}
