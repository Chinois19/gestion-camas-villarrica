import { useState } from 'react';
import { Lock, X } from 'lucide-react';
import { toast } from 'sonner';

export default function BlockBedModal({ bed, onClose, onConfirm, user }) {
  const [reason, setReason] = useState('');
  const [observation, setObservation] = useState('');

  const reasons = [
    'Recursos Humanos',
    'Equipamiento Médico',
    'Infraestructura',
    'Causales asociadas al paciente Salud Mental',
    'Infecciones Asociadas a la Atención de la Salud'
  ];

  const handleSubmit = () => {
    if (!reason) {
      toast.error('Debe seleccionar un motivo de bloqueo.');
      return;
    }
    onConfirm({ reason, observation });
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 9999 }}>
      <div className="modal-content glass-panel" style={{ width: 'min(95vw, 550px)', border: '1px solid var(--tone-danger-border)' }}>
        <div className="modal-header">
          <h3 style={{ margin: 0, color: 'var(--tone-danger-text)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Lock size={20} />
            Bloqueo de cama
          </h3>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Cerrar bloqueo de cama">
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: 0, marginBottom: 20, lineHeight: 1.5 }}>
            Va a inhabilitar la cama <strong style={{ color: 'var(--text-primary)' }}>{bed.id}</strong>. Esta cama no podrá ser utilizada hasta que sea desbloqueada.
          </p>

          <div style={{ marginBottom: 18 }}>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
              Bloqueo de camas asociado a:
            </label>
            <select 
              className="glass-input" 
              style={{ width: '100%', boxSizing: 'border-box' }}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              <option value="">-- Seleccione una causal --</option>
              {reasons.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>

          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
              Glosa de observación (Opcional):
            </label>
            <textarea 
              className="glass-input" 
              rows={4}
              style={{ width: '100%', boxSizing: 'border-box' }}
              value={observation}
              onChange={(e) => setObservation(e.target.value)}
              placeholder="Detalles adicionales sobre el bloqueo..."
            />
          </div>

          <div className="modal-actions" style={{ marginTop: 12 }}>
            <button type="button" className="glass-button" onClick={onClose} style={{ padding: '8px 16px' }}>Cancelar</button>
            <button type="button" className="glass-button primary" onClick={handleSubmit} style={{ padding: '8px 16px', background: '#dc2626', borderColor: '#b91c1c', color: '#ffffff' }}>
              Confirmar Bloqueo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
