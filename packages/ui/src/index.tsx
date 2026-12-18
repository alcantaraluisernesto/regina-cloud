import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { BrandMark, DeployfinSymbol, Logo, type DeployfinSymbolProps, type LogoProps } from './Logo.js';
import { cn } from './utils.js';

export { BrandMark, cn, DeployfinSymbol, Logo };
export type { DeployfinSymbolProps, LogoProps };

export const buttonVariants = cva(
  'df-control inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[10px] font-semibold cursor-pointer focus-visible:outline-[3px] focus-visible:outline-[#E49620] focus-visible:outline-offset-4 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary:
          'bg-[#80F1CC] text-[#07191F] border border-[#80F1CC] hover:bg-[#9BF5D8]',
        cyan:
          'bg-[#80F1CC] text-[#07191F] border border-[#80F1CC] hover:bg-[#9BF5D8]',
        secondary:
          'bg-transparent text-[#F3F9F7] border border-[#71949C] hover:bg-[#173640] hover:border-[#80F1CC]',
        outline:
          'bg-[#112A32] text-[#F3F9F7] border border-[#42606A] hover:bg-[#173640] hover:border-[#71949C]',
        ghost:
          'bg-transparent text-[#BDD1D6] border border-transparent hover:bg-[#173640] hover:text-[#F3F9F7]',
        danger:
          'bg-[#451A22] text-[#FECACA] border border-[#F87171]/70 hover:bg-[#5B212C]',
      },
      size: {
        sm: 'min-h-12 px-4 text-sm',
        md: 'min-h-12 px-5 text-[15px]',
        lg: 'min-h-[52px] px-6 text-base',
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
  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-bold tracking-[0.06em] uppercase',
  {
    variants: {
      variant: {
        mint: 'border-[#80F1CC]/45 bg-[#80F1CC]/12 text-[#80F1CC]',
        cyan: 'border-[#80F1CC]/45 bg-[#80F1CC]/12 text-[#80F1CC]',
        success: 'border-[#80F1CC]/45 bg-[#80F1CC]/12 text-[#80F1CC]',
        warn: 'border-[#FFCD88]/50 bg-[#FFCD88]/12 text-[#FFCD88]',
        danger: 'border-[#F87171]/55 bg-[#451A22] text-[#FECACA]',
        indigo: 'border-[#42606A] bg-[#173640] text-[#F3F9F7]',
        neutral: 'border-[#42606A] bg-[#173640] text-[#BDD1D6]',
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
        'rounded-[18px] border border-[#42606A] bg-[#112A32] text-[#F3F9F7] shadow-[0_20px_52px_rgba(0,0,0,0.22)] max-sm:shadow-none min-w-0',
        className,
      )}
      {...props}
    />
  ),
);
Card.displayName = 'Card';

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-2 p-6', className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn('text-xl font-semibold leading-snug tracking-[-0.025em] text-[#F3F9F7]', className)}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-sm leading-relaxed text-[#BDD1D6]', className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-6 pb-6', className)} {...props} />;
}

export function CardFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex items-center gap-3 px-6 pb-6 pt-2', className)} {...props} />;
}

export const Label = React.forwardRef<
  HTMLLabelElement,
  React.LabelHTMLAttributes<HTMLLabelElement>
>(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn('block text-sm font-semibold text-[#F3F9F7]', className)}
    {...props}
  />
));
Label.displayName = 'Label';

const fieldBaseClass =
  'flex w-full rounded-[10px] border border-[#42606A] bg-[#07191F] px-4 py-3 text-[15px] text-[#F3F9F7] placeholder:text-[#8FAAB1] transition-colors motion-reduce:transition-none focus-visible:outline-[3px] focus-visible:outline-[#E49620] focus-visible:outline-offset-2 focus-visible:border-[#80F1CC] disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-[#F87171]';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(fieldBaseClass, 'min-h-12', className)} {...props} />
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
  <select ref={ref} className={cn(fieldBaseClass, 'min-h-12', className)} {...props} />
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
        'relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border transition-colors motion-reduce:transition-none focus-visible:outline-[3px] focus-visible:outline-[#E49620] focus-visible:outline-offset-4 disabled:cursor-not-allowed disabled:opacity-50',
        checked
          ? 'border-[#80F1CC] bg-[#80F1CC]'
          : 'border-[#71949C] bg-[#07191F]',
      )}
      {...ariaProps}
    >
      <span
        className={cn(
          'pointer-events-none block h-6 w-6 rounded-full shadow transition-transform motion-reduce:transition-none',
          checked ? 'translate-x-7 bg-[#07191F]' : 'translate-x-1 bg-[#F3F9F7]',
        )}
      />
    </button>
  );
}

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'info' | 'success' | 'warn' | 'error';
}

export function Alert({ className, variant = 'info', ...props }: AlertProps) {
  const styles =
    variant === 'success'
      ? 'border-[#80F1CC]/50 bg-[#80F1CC]/10 text-[#F3F9F7]'
      : variant === 'warn'
        ? 'border-[#FFCD88]/55 bg-[#FFCD88]/10 text-[#FFCD88]'
        : variant === 'error'
          ? 'border-[#F87171]/60 bg-[#451A22] text-[#FECACA]'
          : 'border-[#42606A] bg-[#173640] text-[#F3F9F7]';

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={cn('rounded-[10px] border px-4 py-3 text-sm leading-relaxed', styles, className)}
      {...props}
    />
  );
}

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Dialog({ open, onClose, title, description, children, footer }: DialogProps) {
  const titleId = React.useId();
  const descId = React.useId();
  const panelRef = React.useRef<HTMLDivElement>(null);
  const previousFocusRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const frame = window.requestAnimationFrame(() => {
      panelRef.current?.focus();
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.cancelAnimationFrame(frame);
      previousFocusRef.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030B0E]/80 p-4 backdrop-blur-xs"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className="df-panel-enter w-full max-w-lg rounded-[18px] border border-[#42606A] bg-[#112A32] p-6 text-[#F3F9F7] shadow-[0_24px_64px_rgba(0,0,0,0.45)] focus:outline-none"
      >
        <div className="space-y-2">
          <h2 id={titleId} className="text-xl font-bold tracking-[-0.03em] text-[#F3F9F7]">
            {title}
          </h2>
          {description ? (
            <p id={descId} className="text-sm leading-relaxed text-[#BDD1D6]">
              {description}
            </p>
          ) : null}
        </div>
        <div className="mt-5 space-y-4">{children}</div>
        {footer ? (
          <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-[#335058] pt-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export interface PricingCardProps {
  name: string;
  tagline?: string;
  badge?: string;
  badgeVariant?: 'mint' | 'warn' | 'neutral';
  priceLabel: string;
  priceSuffix?: string;
  summaryRows: Array<{ label: string; value: string }>;
  totalNote?: string;
  highlighted?: boolean;
  action?: React.ReactNode;
  className?: string;
}

/**
 * Unified Deployfin pricing card enforcing Gestalt proximity:
 * 8px label-value separation, 16px row separation, enclosed cost region, tabular numbers.
 */
export function PricingCard({
  name,
  tagline,
  badge,
  badgeVariant = 'neutral',
  priceLabel,
  priceSuffix = '/ month',
  summaryRows,
  totalNote,
  highlighted = false,
  action,
  className,
}: PricingCardProps) {
  return (
    <Card
      className={cn(
        'flex h-full flex-col justify-between p-6',
        highlighted ? 'border-[#80F1CC]/70 bg-[#14323C]' : '',
        className,
      )}
    >
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xl font-bold tracking-[-0.03em] text-[#F3F9F7]">{name}</h3>
            {badge ? <Badge variant={badgeVariant}>{badge}</Badge> : null}
          </div>
          {tagline ? <p className="text-sm text-[#BDD1D6]">{tagline}</p> : null}
        </div>

        <div className="rounded-[12px] border border-[#335058] bg-[#07191F]/80 p-4">
          <div className="df-tabular flex items-baseline gap-2">
            <span className="text-3xl font-bold tracking-[-0.04em] text-[#F3F9F7]">
              {priceLabel}
            </span>
            <span className="text-sm text-[#BDD1D6]">{priceSuffix}</span>
          </div>
          {totalNote ? <p className="mt-2 text-xs text-[#BDD1D6]">{totalNote}</p> : null}
        </div>

        <dl className="space-y-4">
          {summaryRows.map((row) => (
            <div
              key={row.label}
              className="flex items-baseline justify-between gap-2 border-t border-[#335058] pt-3 text-sm"
            >
              <dt className="text-[#BDD1D6]">{row.label}</dt>
              <dd className="df-tabular text-right font-semibold text-[#F3F9F7]">{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {action ? <div className="mt-8">{action}</div> : null}
    </Card>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-[10px] bg-[#173640]', className)}
    />
  );
}

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-start gap-4 rounded-[18px] border border-dashed border-[#42606A] bg-[#0B2027] p-6',
        className,
      )}
    >
      <div className="space-y-1.5">
        <h3 className="text-base font-semibold text-[#F3F9F7]">{title}</h3>
        <p className="df-measure text-sm text-[#BDD1D6]">{description}</p>
      </div>
      {action}
    </div>
  );
}
