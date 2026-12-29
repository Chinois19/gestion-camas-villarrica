import { RefreshCw, Sparkles, ShieldCheck, AlertTriangle } from 'lucide-react';

export default function AppUpdateOverlay({ updateState, onApplyNow }) {
  if (!updateState || updateState.mode === 'idle') return null;

  const { mode, currentVersion, remoteVersion, message, secondsLeft } = updateState;
  const isMaintenance = mode === 'maintenance';
  const isReloading = mode === 'reloading';
  const isManual = mode === 'manual_required';

  const progressPercent = isMaintenance || isReloading
    ? 100
    : Math.max(0, Math.min(100, (secondsLeft / 10) * 100));

  const title = isMaintenance
    ? 'Actualización del sistema en curso'
    : isReloading
      ? 'Aplicando nueva versión...'
      : isManual
        ? 'Recarga manual requerida'
        : 'Nueva versión disponible';

  const description =
    message ||
    (isMaintenance
      ? 'Estamos publicando mejoras en Gestión de Camas — Hospital Villarrica. Por favor espera unos segundos; el acceso se habilitará automáticamente sin pérdida de datos.'
      : isReloading
        ? 'Descargando los módulos actualizados y limpiando caché del navegador. En unos instantes volverás automáticamente al aplicativo.'
        : isManual
          ? 'Tu navegador o red local conservó una copia en caché de la versión anterior. Haz clic en el botón inferior o presiona Ctrl + Shift + R para cargar la versión vigente.'
          : 'Se ha publicado una actualización en producción de Gestión de Camas — Hospital Villarrica. Tus datos en la nube están seguros; actualizaremos automáticamente tu sesión para trabajar con la última versión.');

  const accentColor = isManual ? 'var(--tone-warning-text)' : 'var(--accent)';
  const accentBg = isManual ? 'var(--tone-warning-bg)' : 'var(--accent-dim)';
  const accentBorder = isManual ? 'var(--tone-warning-border)' : 'var(--accent-border)';

  return (
    <div
      className="modal-overlay"
      style={{
        zIndex: 100000,
        padding: '16px',
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-live="assertive"
        aria-labelledby="app-update-title"
        aria-describedby="app-update-desc"
        className="modal-content glass-panel"
        style={{
          width: '100%',
          maxWidth: '520px',
          background: 'var(--surface-modal)',
          borderRadius: '20px',
          border: `1.5px solid ${accentBorder}`,
          boxShadow: 'var(--shadow-high)',
          overflow: 'hidden',
          color: 'var(--text-primary)',
          textAlign: 'center',
          position: 'relative',
        }}
      >
        {/* Barra superior de progreso */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: '5px',
            backgroundColor: 'var(--surface-inset)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              height: '100%',
              width: isMaintenance || isReloading ? '45%' : `${progressPercent}%`,
              backgroundColor: accentColor,
              transition: isMaintenance || isReloading ? 'none' : 'width 1s linear',
              animation:
                isMaintenance || isReloading
                  ? 'gc-update-indeterminate 1.4s ease-in-out infinite'
                  : 'none',
            }}
          />
        </div>

        <div style={{ padding: '32px 28px 28px' }}>
          {/* Etiqueta institucional */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 12px',
              borderRadius: '999px',
              background: accentBg,
              border: `1px solid ${accentBorder}`,
              color: accentColor,
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              marginBottom: '18px',
            }}
          >
            <ShieldCheck size={14} aria-hidden="true" />
            <span>Hospital Villarrica · Control de Versión</span>
          </div>

          {/* Icono central */}
          <div
            style={{
              width: '68px',
              height: '68px',
              margin: '0 auto 16px',
              borderRadius: '50%',
              background: accentBg,
              border: `2px solid ${accentBorder}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {isManual ? (
              <AlertTriangle size={32} color={accentColor} aria-hidden="true" />
            ) : isMaintenance || isReloading ? (
              <RefreshCw
                size={32}
                color={accentColor}
                aria-hidden="true"
                style={{ animation: 'gc-update-spin 1.1s linear infinite' }}
              />
            ) : (
              <Sparkles size={32} color={accentColor} aria-hidden="true" />
            )}
          </div>

          {/* Título */}
          <h2
            id="app-update-title"
            style={{
              fontSize: '1.38rem',
              fontWeight: 800,
              margin: '0 0 10px',
              letterSpacing: '-0.02em',
              color: 'var(--text-primary)',
            }}
          >
            {title}
          </h2>

          {/* Descripción */}
          <p
            id="app-update-desc"
            style={{
              fontSize: '0.92rem',
              color: 'var(--text-secondary)',
              margin: '0 0 20px',
              lineHeight: 1.55,
            }}
          >
            {description}
          </p>

          {/* Indicador de cuenta regresiva cuando corresponde */}
          {mode === 'update_available' && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 20px',
                borderRadius: '12px',
                background: 'var(--surface-inset)',
                border: '1px solid var(--border-subtle)',
                marginBottom: '20px',
                fontSize: '0.88rem',
                color: 'var(--text-secondary)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span>Actualizando automáticamente en</span>
              <strong style={{ color: 'var(--accent)', fontSize: '1.08rem', fontWeight: 800 }}>
                {secondsLeft}s
              </strong>
            </div>
          )}

          {/* Metadatos de versión */}
          {remoteVersion && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'center',
                flexWrap: 'wrap',
                gap: '10px',
                fontSize: '0.75rem',
                color: 'var(--text-muted)',
                marginBottom: '20px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span>Actual: v{currentVersion}</span>
              <span aria-hidden="true">→</span>
              <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                Nueva: v{remoteVersion}
              </span>
            </div>
          )}

          {/* Acción inmediata */}
          {!isMaintenance && !isReloading && (
            <button
              type="button"
              onClick={() => onApplyNow(remoteVersion)}
              autoFocus
              className="glass-button primary"
              style={{
                width: '100%',
                padding: '13px 20px',
                fontSize: '0.96rem',
                fontWeight: 700,
                borderRadius: '12px',
                justifyContent: 'center',
              }}
            >
              <RefreshCw size={17} aria-hidden="true" />
              <span>{isManual ? 'Forzar Actualización Ahora' : 'Actualizar Ahora'}</span>
            </button>
          )}

          {isMaintenance && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: '10px',
                background: 'var(--surface-inset)',
                border: '1px solid var(--border-subtle)',
                fontSize: '0.8rem',
                color: 'var(--text-muted)',
              }}
            >
              No cierres esta pestaña: ingresaremos automáticamente en cuanto finalice la actualización.
            </div>
          )}
        </div>

        <style>{`
          @keyframes gc-update-spin {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
          }
          @keyframes gc-update-indeterminate {
            0% { transform: translateX(-100%); }
            100% { transform: translateX(260%); }
          }
          @media (prefers-reduced-motion: reduce) {
            [aria-labelledby="app-update-title"] * {
              animation-duration: 0.01ms !important;
              transition-duration: 0.01ms !important;
            }
          }
        `}</style>
      </div>
    </div>
  );
}
