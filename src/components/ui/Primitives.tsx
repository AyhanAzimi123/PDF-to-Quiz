import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';

// --- Button ---
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  className,
  type = 'button',
  ...props
}) => {
  const variants = {
    primary:
      'bg-[#1D4ED8] text-white hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:text-[#0B0D12] dark:hover:bg-[#60A5FA] disabled:opacity-50',
    secondary:
      'bg-white text-[#0F172A] border border-[#E3E7EE] hover:bg-[#F1F3F6] dark:bg-[#13161E] dark:text-[#F1F5F9] dark:border-[#232836] dark:hover:bg-[#1A1E28] disabled:opacity-50',
    ghost:
      'bg-transparent text-[#475569] hover:text-[#0F172A] hover:bg-[#E8ECF2]/70 dark:text-[#94A3B8] dark:hover:text-[#F1F5F9] dark:hover:bg-[#1A1E28] disabled:opacity-50',
    danger:
      'bg-[#DC2626] text-white hover:bg-[#B91C1C] dark:bg-[#EF4444] dark:text-white dark:hover:bg-[#DC2626] disabled:opacity-50',
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs gap-1.5 min-h-[34px]',
    md: 'px-4 py-2 text-sm gap-2 min-h-[40px]',
    lg: 'px-5 py-2.5 text-sm font-semibold gap-2 min-h-[44px]',
  };
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center rounded-lg font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
};

// --- Card (Single-elevation surface, thin hairline border) ---
export const Card: React.FC<
  React.HTMLAttributes<HTMLDivElement> & { padded?: boolean; subtle?: boolean }
> = ({ padded = true, subtle = false, className, ...props }) => (
  <div
    className={cn(
      'rounded-xl border border-[#E3E7EE] dark:border-[#232836]',
      subtle
        ? 'bg-[#F1F3F6]/70 dark:bg-[#1A1E28]/60'
        : 'bg-white dark:bg-[#13161E]',
      padded && 'p-5',
      className
    )}
    {...props}
  />
);

// --- Inputs ---
export const Input: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({
  className,
  ...props
}) => (
  <input
    className={cn(
      'w-full rounded-lg border border-[#D8DEE8] dark:border-[#2B3142] bg-white dark:bg-[#0F1218] px-3.5 py-2 text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none min-h-[40px]',
      className
    )}
    {...props}
  />
);

export const Textarea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({
  className,
  ...props
}) => (
  <textarea
    className={cn(
      'w-full rounded-lg border border-[#D8DEE8] dark:border-[#2B3142] bg-white dark:bg-[#0F1218] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none',
      className
    )}
    {...props}
  />
);

export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({
  className,
  ...props
}) => (
  <select
    className={cn(
      'w-full rounded-lg border border-[#D8DEE8] dark:border-[#2B3142] bg-white dark:bg-[#0F1218] px-3 py-2 text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none min-h-[40px]',
      className
    )}
    {...props}
  />
);

// --- ProgressBar ---
export const ProgressBar: React.FC<{
  value: number; // 0..100
  label?: string;
  className?: string;
  tone?: 'accent' | 'success' | 'warning' | 'danger';
}> = ({ value, label, className, tone = 'accent' }) => {
  const clamped = Math.max(0, Math.min(100, value));
  const colors = {
    accent: 'bg-[#1D4ED8] dark:bg-[#3B82F6]',
    success: 'bg-[#059669] dark:bg-[#10B981]',
    warning: 'bg-[#D97706] dark:bg-[#F59E0B]',
    danger: 'bg-[#DC2626] dark:bg-[#EF4444]',
  };
  return (
    <div
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-[#E3E7EE] dark:bg-[#232836]', className)}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-300', colors[tone])}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
};

// --- Accessible Dialog ---
export const Dialog: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
  closeLabel?: string;
}> = ({ open, onClose, title, description, children, maxWidth = 'max-w-lg', closeLabel = 'Close' }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          'w-full rounded-2xl border border-[#E3E7EE] dark:border-[#232836] bg-white dark:bg-[#13161E] p-6 shadow-xl',
          maxWidth
        )}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="dialog-title" className="text-lg font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F3F6] hover:text-[#0F172A] dark:hover:bg-[#1A1E28] dark:hover:text-[#F1F5F9] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-5">{children}</div>
      </div>
    </div>
  );
};

// --- EmptyState ---
export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  actions?: React.ReactNode;
  className?: string;
}> = ({ icon, title, description, actions, className }) => (
  <div
    className={cn(
      'flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D8DEE8] dark:border-[#2B3142] bg-white/60 dark:bg-[#13161E]/60 px-6 py-14 text-center',
      className
    )}
  >
    {icon && (
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#F1F3F6] dark:bg-[#1A1E28] text-[#475569] dark:text-[#94A3B8]">
        {icon}
      </div>
    )}
    <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9] text-balance">
      {title}
    </h3>
    <p className="mt-2 max-w-md text-sm text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
      {description}
    </p>
    {actions && <div className="mt-6 flex flex-wrap items-center justify-center gap-3">{actions}</div>}
  </div>
);

// --- Safe Mixed-Direction & Inline Math Text Renderer (no dangerouslySetInnerHTML) ---
export const BidiText: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
  // Splits `$...$` inline math segments and isolates them LTR with monospace math serif styling
  const parts = text.split(/(\$[^$\n]+\$)/g);
  return (
    <span dir="auto" className={className}>
      {parts.map((part, idx) => {
        if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
          const expr = part.slice(1, -1);
          return (
            <bdi
              key={idx}
              dir="ltr"
              className="font-mono-tabular inline-block rounded px-1 py-0.5 text-[0.94em] bg-[#F1F3F6] dark:bg-[#1A1E28] text-[#0F172A] dark:text-[#F1F5F9] mx-0.5"
            >
              {expr}
            </bdi>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
};
