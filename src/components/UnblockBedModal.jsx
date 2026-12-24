import { useState } from 'react';
import { Unlock, X } from 'lucide-react';

export default function UnblockBedModal({ bed, onClose, onConfirm, user }) {
  const [observation, setObservation] = useState('');

  const handleSubmit = () => {
    onConfirm({ observation });
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 9999 }}>
      <div className="modal-content glass-panel" style={{ width: 'min(95vw, 550px)', border: '1px solid var(--tone-success-border)' }}>
        <div className="modal-header">
          <h3 style={{ margin: 0, color: 'var(--tone-success-text)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Unlock size={20} />
            Desbloqueo de cama
          </h3>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Cerrar desbloqueo de cama">
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: 0, marginBottom: 20, lineHeight: 1.5 }}>
            Va a volver a habilitar la cama <strong style={{ color: 'var(--text-primary)' }}>{bed.id}</strong> para que pueda recibir pacientes.
          </p>

          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
              Observación de desbloqueo (Opcional):
            </label>
            <textarea 
              className="glass-input" 
              rows={4}
              style={{ width: '100%', boxSizing: 'border-box' }}
              value={observation}
              onChange={(e) => setObservation(e.target.value)}
              placeholder="Detalles sobre la resolución del bloqueo..."
            />
          </div>

          <div className="modal-actions" style={{ marginTop: 12 }}>
            <button type="button" className="glass-button" onClick={onClose} style={{ padding: '8px 16px' }}>Cancelar</button>
            <button type="button" className="glass-button primary" onClick={handleSubmit} style={{ padding: '8px 16px', background: '#059669', borderColor: '#047857', color: '#ffffff' }}>
              Confirmar Desbloqueo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
