import React, { useEffect } from 'react';
import { Clock, ShieldAlert, ArrowRight, LogOut } from 'lucide-react';

export default function InactivityModal({ secondsRemaining, onKeepAlive, onLogout }) {
  const minutes = Math.floor(secondsRemaining / 60);
  const seconds = secondsRemaining % 60;
  const formattedTime = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  // Porcentaje del tiempo restante de la advertencia (de 120s a 0s)
  const percent = Math.min(100, Math.max(0, (secondsRemaining / 120) * 100));

  // Escuchar tecla Enter o Escape para confirmar de inmediato
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onKeepAlive();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onKeepAlive]);

  return (
    <div
      className="modal-overlay"
      style={{
        zIndex: 99999,
        padding: '16px'
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="inactivity-title"
        className="modal-content glass-panel"
        style={{
          width: '100%',
          maxWidth: '500px',
          background: 'var(--surface-modal)',
          borderRadius: '20px',
          border: '1.5px solid var(--tone-warning-border)',
          boxShadow: 'var(--shadow-high)',
          overflow: 'hidden',
          color: 'var(--text-primary)',
          textAlign: 'center',
          position: 'relative'
        }}
      >
        <div style={{ padding: '32px 28px', position: 'relative' }}>
        {/* Barra de progreso de advertencia superior */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: '5px',
            backgroundColor: 'var(--surface-inset)'
          }}
        >
          <div
            style={{
              height: '100%',
              width: `${percent}%`,
              backgroundColor: percent < 30 ? 'var(--tone-danger-text)' : 'var(--tone-warning-text)',
              transition: 'width 1s linear, background-color 0.5s ease'
            }}
          />
        </div>

        {/* Icono */}
        <div
          style={{
            width: '68px',
            height: '68px',
            margin: '0 auto 16px',
            borderRadius: '50%',
            background: percent < 30 ? 'var(--tone-danger-bg)' : 'var(--tone-warning-bg)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: `2px solid ${percent < 30 ? 'var(--tone-danger-border)' : 'var(--tone-warning-border)'}`
          }}
        >
          <Clock size={34} color={percent < 30 ? 'var(--tone-danger-text)' : 'var(--tone-warning-text)'} />
        </div>

        {/* Título */}
        <h2
          id="inactivity-title"
          style={{
            fontSize: '1.45rem',
            fontWeight: 800,
            margin: '0 0 8px',
            letterSpacing: '-0.02em',
            color: 'var(--text-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px'
          }}
        >
          <span>¿Sigues ahí?</span>
        </h2>

        {/* Subtítulo clínico */}
        <p
          style={{
            fontSize: '0.92rem',
            color: 'var(--text-secondary)',
            margin: '0 0 20px',
            lineHeight: 1.5
          }}
        >
          Por seguridad de los datos clínicos y ahorro de recursos del sistema, tu sesión se cerrará automáticamente en:
        </p>

        {/* Cuenta Regresiva Destacada */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '12px 32px',
            borderRadius: '16px',
            background: percent < 30 ? 'var(--tone-danger-bg)' : 'var(--tone-warning-bg)',
            border: `1.5px solid ${percent < 30 ? 'var(--tone-danger-border)' : 'var(--tone-warning-border)'}`,
            marginBottom: '24px'
          }}
        >
          <span
            style={{
              fontFamily: 'monospace',
              fontSize: '2.5rem',
              fontWeight: 800,
              letterSpacing: '2px',
              fontVariantNumeric: 'tabular-nums',
              color: percent < 30 ? 'var(--tone-danger-text)' : 'var(--tone-warning-text)'
            }}
          >
            {formattedTime}
          </span>
        </div>

        {/* Botones de acción */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <button
            type="button"
            onClick={onKeepAlive}
            autoFocus
            className="glass-button primary"
            style={{
              width: '100%',
              padding: '13px 20px',
              fontSize: '1rem',
              fontWeight: 700,
              borderRadius: '12px'
            }}
          >
            <span>Continuar Trabajando</span>
            <ArrowRight size={18} />
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="glass-button"
            style={{
              width: '100%',
              padding: '10px 16px',
              fontSize: '0.85rem',
              fontWeight: 600,
              color: 'var(--tone-danger-text)',
              borderColor: 'var(--tone-danger-border)',
              background: 'var(--tone-danger-bg)',
              borderRadius: '10px'
            }}
          >
            <LogOut size={15} />
            <span>Cerrar Sesión Ahora</span>
          </button>
        </div>

        <div style={{ marginTop: '16px', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
          Tip: Presiona <kbd style={{ padding: '2px 6px', background: 'var(--surface-inset)', border: '1px solid var(--border-subtle)', borderRadius: '4px', color: 'var(--text-primary)' }}>Espacio</kbd> o <kbd style={{ padding: '2px 6px', background: 'var(--surface-inset)', border: '1px solid var(--border-subtle)', borderRadius: '4px', color: 'var(--text-primary)' }}>Enter</kbd> para mantener la sesión.
        </div>
        </div>
      </div>
    </div>
  );
}
