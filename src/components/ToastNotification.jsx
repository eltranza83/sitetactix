import React, { useEffect, useRef } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

/** How long a message stays: longer messages get more reading time (3.5 to 8 seconds). */
export function toastDuration(message) {
  return Math.min(8000, Math.max(3500, String(message || '').length * 45));
}

export default function ToastNotification({ message, type = 'success', onClose, duration }) {
  // The timer restarts only for a new message, not every time the screen updates
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const shownFor = duration || toastDuration(message);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => {
      onCloseRef.current?.();
    }, shownFor);
    return () => clearTimeout(timer);
  }, [message, shownFor]);

  if (!message) return null;

  const isSuccess = type === 'success';

  return (
    <div style={{
      position: 'fixed',
      top: '76px',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: 9999,
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      padding: '10px 16px',
      borderRadius: '999px',
      backgroundColor: 'var(--st-panel-elevated)',
      border: isSuccess ? '1.5px solid var(--st-gold-border)' : '1.5px solid var(--st-red-border)',
      backdropFilter: 'blur(24px)',
      WebkitBackdropFilter: 'blur(24px)',
      boxShadow: 'var(--shadow-lg)',
      color: isSuccess ? 'var(--st-text)' : 'var(--st-red)',
      fontSize: '0.84rem',
      fontWeight: 700,
      maxWidth: '90vw',
      width: 'max-content',
      animation: 'toastSlideDown 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards'
    }}>
      {isSuccess ? (
        <div style={{
          backgroundColor: 'var(--st-gold-bg)',
          borderRadius: '50%',
          padding: '4px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0
        }}>
          <CheckCircle2 size={16} style={{ color: 'var(--st-gold)' }} />
        </div>
      ) : (
        <div style={{
          backgroundColor: 'var(--st-redbg)',
          borderRadius: '50%',
          padding: '4px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0
        }}>
          <AlertCircle size={16} style={{ color: 'var(--st-red)' }} />
        </div>
      )}
      <span style={{ whiteSpace: 'normal', lineHeight: 1.35, wordBreak: 'break-word', letterSpacing: '0.01em' }}>
        {message}
      </span>
      <button
        type="button"
        onClick={onClose}
        style={{
          background: 'var(--st-soft)',
          border: 'none',
          color: 'var(--st-muted)',
          cursor: 'pointer',
          padding: '4px',
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginLeft: '4px'
        }}
      >
        <X size={13} />
      </button>
    </div>
  );
}
