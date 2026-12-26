import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import type { ToastMessage } from '../../types';
import { cn } from '../../utils/cn';

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
  closeLabel: string;
}

export const ToastStack: React.FC<ToastStackProps> = ({ toasts, onDismiss, closeLabel }) => {
  if (toasts.length === 0) return null;

  const iconMap = {
    info: <Info className="h-4 w-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />,
    success: <CheckCircle2 className="h-4 w-4 text-[#059669] dark:text-[#34D399] shrink-0" />,
    warning: <AlertTriangle className="h-4 w-4 text-[#D97706] dark:text-[#FBBF24] shrink-0" />,
    error: <XCircle className="h-4 w-4 text-[#DC2626] dark:text-[#F87171] shrink-0" />,
  };

  return (
    <div
      className="fixed bottom-20 md:bottom-5 end-4 z-50 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={cn(
            'flex items-start gap-3 rounded-xl border border-[#E3E7EE] dark:border-[#232836] bg-white dark:bg-[#13161E] px-4 py-3 shadow-lg'
          )}
        >
          <div className="mt-0.5">{iconMap[toast.type]}</div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">{toast.title}</p>
            {toast.description && (
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                {toast.description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label={closeLabel}
            className="rounded p-1 text-[#64748B] hover:bg-[#F1F3F6] dark:hover:bg-[#1A1E28] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
