'use client';

import React, { createContext, useCallback, useContext, useState } from 'react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

type ToastInput = string | { title: string; description?: string; variant?: ToastVariant };

interface DialogState {
  kind: 'confirm' | 'prompt';
  message: string;
  inputValue: string;
  resolve: (value: boolean | string | null) => void;
}

let globalToastListener: ((input: ToastInput) => void) | null = null;
let globalDialogListener: ((state: DialogState) => void) | null = null;

export function emitToast(input: ToastInput): void {
  if (globalToastListener) {
    globalToastListener(input);
  }
}

export function requestConfirm(message: string): Promise<boolean> {
  if (!globalDialogListener) return Promise.resolve(false);
  return new Promise<boolean>(resolve => {
    globalDialogListener?.({
      kind: 'confirm',
      message,
      inputValue: '',
      resolve: val => resolve(Boolean(val))
    });
  });
}

export function requestPrompt(message: string, defaultValue = ''): Promise<string | null> {
  if (!globalDialogListener) return Promise.resolve(null);
  return new Promise<string | null>(resolve => {
    globalDialogListener?.({
      kind: 'prompt',
      message,
      inputValue: defaultValue,
      resolve: val => resolve(typeof val === 'string' ? val : null)
    });
  });
}

interface ToastContextValue {
  notify: (message: ToastInput) => void;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue>({
  notify: () => {},
  dismiss: () => {}
});

function inferVariant(text: string): ToastVariant {
  const lower = text.toLowerCase();
  if (lower.includes('erro') || lower.includes('falha') || lower.includes('rejeitad') || lower.includes('bloquead')) {
    return 'error';
  }
  if (lower.includes('aviso') || lower.includes('atenção') || lower.includes('pendente') || lower.includes('aprovação')) {
    return 'warning';
  }
  if (
    lower.includes('sucesso') ||
    lower.includes('concluíd') ||
    lower.includes('activad') ||
    lower.includes('guardad') ||
    lower.includes('criad') ||
    lower.includes('aprovad') ||
    lower.includes('finalizad')
  ) {
    return 'success';
  }
  return 'info';
}

const VARIANT_STYLES: Record<ToastVariant, React.CSSProperties> = {
  success: {
    background: 'rgba(8, 22, 20, 0.92)',
    border: '1px solid rgba(16, 185, 129, 0.32)',
    borderLeft: '3px solid #10b981',
    color: '#d1fae5',
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)'
  },
  error: {
    background: 'rgba(28, 10, 18, 0.92)',
    border: '1px solid rgba(244, 63, 94, 0.36)',
    borderLeft: '3px solid #f43f5e',
    color: '#ffe4e6',
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)'
  },
  warning: {
    background: 'rgba(26, 19, 6, 0.92)',
    border: '1px solid rgba(245, 158, 11, 0.36)',
    borderLeft: '3px solid #f59e0b',
    color: '#fef3c7',
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)'
  },
  info: {
    background: 'rgba(9, 15, 32, 0.92)',
    border: '1px solid rgba(56, 189, 248, 0.34)',
    borderLeft: '3px solid #38bdf8',
    color: '#e0f2fe',
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)'
  }
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [dialog, setDialog] = useState<DialogState | null>(null);

  const dismiss = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const notify = useCallback((input: ToastInput) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const msg: ToastMessage =
      typeof input === 'string'
        ? { id, title: input, variant: inferVariant(input) }
        : {
            id,
            title: input.title,
            description: input.description,
            variant: input.variant || inferVariant(input.title)
          };
    setToasts(prev => [msg, ...prev].slice(0, 5));
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 5000);
  }, []);

  React.useEffect(() => {
    globalToastListener = notify;
    globalDialogListener = setDialog;
    return () => {
      if (globalToastListener === notify) globalToastListener = null;
      if (globalDialogListener === setDialog) globalDialogListener = null;
    };
  }, [notify]);

  const closeDialog = (result: boolean | string | null) => {
    if (dialog) {
      dialog.resolve(result);
      setDialog(null);
    }
  };

  return (
    <ToastContext.Provider value={{ notify, dismiss }}>
      {children}

      {/* Toast stack — pure inline styles (no Tailwind dependency) */}
      <div
        aria-live="polite"
        style={{
          position: 'fixed',
          top: '16px',
          right: '16px',
          zIndex: 99999,
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          maxWidth: '380px',
          width: 'calc(100vw - 32px)',
          pointerEvents: 'none'
        }}
      >
        {toasts.map(toast => (
          <div
            key={toast.id}
            role="status"
            style={{
              ...VARIANT_STYLES[toast.variant],
              pointerEvents: 'auto',
              borderRadius: '12px',
              padding: '13px 16px',
              fontSize: '0.83rem',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '12px',
              boxShadow: '0 14px 36px rgba(0, 0, 0, 0.42)'
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, lineHeight: 1.35, wordBreak: 'break-word' }}>{toast.title}</div>
              {toast.description && (
                <div style={{ fontSize: '0.76rem', opacity: 0.9, marginTop: '3px', wordBreak: 'break-word' }}>
                  {toast.description}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Fechar notificação"
              style={{
                background: 'transparent',
                border: 'none',
                color: 'inherit',
                fontSize: '1.1rem',
                fontWeight: 700,
                lineHeight: 1,
                opacity: 0.7,
                cursor: 'pointer',
                padding: '0 2px',
                flexShrink: 0
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>

      {/* Confirm / Prompt modal — pure inline styles (no Tailwind dependency) */}
      {dialog && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => closeDialog(dialog.kind === 'confirm' ? false : null)}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 100000,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#ffffff',
              color: '#0f172a',
              borderRadius: '14px',
              border: '1px solid #cbd5e1',
              padding: '22px',
              maxWidth: '460px',
              width: '100%',
              boxShadow: '0 24px 48px rgba(0, 0, 0, 0.35)',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px'
            }}
          >
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
              {dialog.kind === 'confirm' ? 'Confirmação Necessária' : 'Entrada de Dados'}
            </h3>
            <p style={{ margin: 0, fontSize: '0.86rem', color: '#334155', lineHeight: 1.5 }}>
              {dialog.message}
            </p>
            {dialog.kind === 'prompt' && (
              <input
                type="text"
                autoFocus
                value={dialog.inputValue}
                onChange={e => setDialog(prev => (prev ? { ...prev, inputValue: e.target.value } : prev))}
                onKeyDown={e => {
                  if (e.key === 'Enter') closeDialog(dialog.inputValue.trim() || null);
                  if (e.key === 'Escape') closeDialog(null);
                }}
                placeholder="Escreva aqui..."
                style={{
                  width: '100%',
                  borderRadius: '8px',
                  border: '1px solid #94a3b8',
                  padding: '10px 12px',
                  fontSize: '0.88rem',
                  color: '#0f172a',
                  background: '#f8fafc',
                  outline: 'none'
                }}
              />
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '4px' }}>
              <button
                type="button"
                onClick={() => closeDialog(dialog.kind === 'confirm' ? false : null)}
                style={{
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  background: '#f1f5f9',
                  color: '#334155',
                  cursor: 'pointer'
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => closeDialog(dialog.kind === 'confirm' ? true : dialog.inputValue.trim() || null)}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  background: '#2563eb',
                  color: '#ffffff',
                  cursor: 'pointer'
                }}
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
