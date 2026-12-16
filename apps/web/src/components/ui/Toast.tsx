'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Icon } from '../icons';
import { cn } from './cn';

type Tone = 'success' | 'error';
interface ToastItem {
  id: number;
  tone: Tone;
  message: string;
}

const ToastContext = createContext<((message: string, tone?: Tone) => void) | null>(null);

/** Short messages after an action ("Saved"), announced to screen readers, gone after a few seconds. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const show = useCallback((message: string, tone: Tone = 'success') => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current.slice(-2), { id, tone, message }]);
    setTimeout(
      () => setItems((current) => current.filter((item) => item.id !== id)),
      tone === 'error' ? 7000 : 3500,
    );
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-50 mx-auto flex w-[min(28rem,calc(100%-2rem))] flex-col gap-2"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.tone === 'error' ? 'alert' : 'status'}
            className={cn(
              'pointer-events-auto flex items-start gap-2 rounded-lg px-4 py-3 text-sm shadow-lg',
              item.tone === 'error' ? 'bg-danger text-white' : 'bg-ink text-white',
            )}
          >
            <Icon name={item.tone === 'error' ? 'alert' : 'check'} size={16} className="mt-0.5 shrink-0" />
            <span>{item.message}</span>
          </div>
        ))}
      </div>
    </ToastContext>
  );
}

export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast outside ToastProvider');
  return show;
}
