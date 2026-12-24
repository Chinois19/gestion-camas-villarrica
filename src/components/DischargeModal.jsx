import { useState, useMemo } from 'react';
import {
  X, LogOut, HeartPulse, UserMinus, CheckSquare, Square,
  ArrowRightLeft, RotateCcw, BedDouble, Plus, Trash2, Clock, FileText, Check
} from 'lucide-react';
import { toast } from 'sonner';
import {
  INTERMEDIATE_SECTORS,
  normalizePostDischargeUnits,
  extractAvailableDeisBeds,
  formatMonitoringDuration
} from '../utils/postDischargeService';
import { getPermissions } from '../utils/permissions';

const ESTABLECIMIENTOS_RED = {
  'Alta Complejidad': ['Hospital Dr. Hernán Henríquez Aravena (Temuco)'],
  'Hospitales Nodos (Mediana Complejidad)': [
    'Hospital de Villarrica', 'Hospital de Pitrufquén',
    'Hospital de Nueva Imperial', 'Hospital de Lautaro',
    'Complejo Asistencial de Padre las Casas'
  ],
  'Hospitales de Familia y Comunidad': [
    'Hospital de Loncoche', 'Hospital de Cunco', 'Hospital de Galvarino',
    'Hospital de Carahue', 'Hospital de Saavedra', 'Hospital de Toltén',
    'Hospital de Gorbea', 'Hospital de Vilcún'
  ]
};

const DESTINOS = [
  { id: 'Domicilio',                      label: 'Domicilio',                      icon: '🏠' },
  { id: 'Hospitalización domiciliaria',   label: 'Hospitalización domiciliaria',   icon: '🏥' },
  { id: 'Otro establecimiento',           label: 'Otro establecimiento',           icon: '🏨' },
  { id: 'Red Privada',                    label: 'Red Privada',                    icon: '🏢' },
  { id: 'Alta administrativa',            label: 'Alta administrativa',            icon: '📋' },
  { id: 'Fuga',                           label: 'Fuga',                           icon: '🚶' },
  { id: 'Fallecido',                      label: 'Fallecido',                      icon: '✝️' },
];

const HODOM_TERAPIA = [
  { n: 1, requisito: 'Criterios de Ingreso', condicion: 'El paciente cumple con criterios de ingreso HODOM por ubicación y acompañamiento 24/7' }
];

function HodomModal({ bed, onConfirm, onClose }) {
  const now = new Date();
  const initialChecks = {};
  HODOM_TERAPIA.forEach((_, i) => { initialChecks[i] = false; });

  const [checks, setChecks] = useState(initialChecks);
  const [extraData, setExtraData] = useState({
    profesionalRequiere: '',
    direccion: '',
    observaciones: '',
  });

  const toggle = (key) => setChecks(prev => ({ ...prev, [key]: !prev[key] }));
  const checkedCount = Object.values(checks).filter(Boolean).length;
  const total = HODOM_TERAPIA.length;

  const handleConfirm = () => {
    if (!extraData.profesionalRequiere || !extraData.direccion) return;
    onConfirm({
      id: `HODOM-${Date.now()}`,
      estado: 'pendiente',
      solicitadaAt: now.toISOString(),
      fecha: now.toLocaleDateString('es-CL'),
      hora: now.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }),
      patientName: bed.patient,
      rut: bed.rut || '—',
      edad: bed.age || bed.edad || '—',
      sexo: bed.sex || bed.sexo || '—',
      prevision: bed.prevision || '—',
      diagnostico: bed.diagnosis,
      roomId: bed.roomId,
      bedId: bed.id || bed.bedId,
      profesionalRequiere: extraData.profesionalRequiere,
      direccion: extraData.direccion,
      hodomObservaciones: extraData.observaciones,
      hodomChecks: checks,
      cumplidos: checkedCount,
      total,
    });
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 4500 }}>
      <div className="glass-panel modal-content" style={{ width: 'min(95vw, 720px)', maxHeight: '92vh', overflowY: 'auto', padding: 0 }}>
        <div className="modal-header" style={{ position: 'sticky', top: 0, zIndex: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div className="avatar" style={{ background: 'var(--tone-success-bg)', color: 'var(--tone-success-text)', border: '1px solid var(--tone-success-border)' }}>
              <HeartPulse size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                Formulario de Ingreso HODOM
              </h2>
              <p style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '2px', marginBottom: 0 }}>
                Hospitalización Domiciliaria · {checkedCount}/{total} requisitos marcados
              </p>
            </div>
          </div>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Cerrar formulario HODOM"><X size={20} /></button>
        </div>

        <div className="modal-body">
          <div style={{ marginBottom: '20px' }}>
            <div style={{ height: '6px', background: 'var(--surface-inset)', border: '1px solid var(--border-subtle)', borderRadius: '4px', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${(checkedCount / total) * 100}%`, background: 'var(--status-available)', transition: 'width 0.3s ease' }} />
            </div>
          </div>

          <div className="assignment-fields">
            <div>
              <h3 className="section-title" style={{ color: 'var(--tone-success-text)', borderColor: 'var(--tone-success-border)' }}>
                👤 1. Datos del Paciente
              </h3>
              <div style={{ background: 'var(--surface-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '16px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                {[
                  { label: 'Nombre', value: bed.patient },
                  { label: 'RUT', value: bed.rut || '—' },
                  { label: 'Edad', value: bed.age ? `${bed.age} años` : (bed.edad ? `${bed.edad} años` : '—') },
                  { label: 'Sexo', value: bed.sex || bed.sexo || '—' },
                  { label: 'Previsión', value: bed.prevision || '—' },
                  { label: 'Diagnóstico Ingreso', value: Array.isArray(bed.diagnosis) ? bed.diagnosis.join(' | ') : (bed.diagnosis || '—') },
                ].map(({ label, value }) => (
                  <div key={label} style={label === 'Diagnóstico Ingreso' ? { gridColumn: '1 / -1' } : {}}>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '3px', fontWeight: 700 }}>{label}</div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)' }}>{value}</div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="section-title" style={{ color: 'var(--tone-success-text)', borderColor: 'var(--tone-success-border)' }}>
                🏠 2. Datos Domiciliarios y Solicitante
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                  <label>Dirección del Paciente *</label>
                  <input
                    type="text"
                    className="glass-input"
                    autoComplete="off"
                    placeholder="Ej: Av. Valentín Letelier 123, Villarrica"
                    required
                    value={extraData.direccion}
                    onChange={e => setExtraData(p => ({ ...p, direccion: e.target.value }))}
                  />
                </div>
                <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                  <label>Profesional que Requiere HODOM *</label>
                  <input
                    type="text"
                    className="glass-input"
                    autoComplete="off"
                    placeholder="Nombre del médico / enfermero(a) solicitante"
                    required
                    value={extraData.profesionalRequiere}
                    onChange={e => setExtraData(p => ({ ...p, profesionalRequiere: e.target.value }))}
                  />
                </div>
              </div>
            </div>

            <div>
              <h3 className="section-title" style={{ color: 'var(--tone-success-text)', borderColor: 'var(--tone-success-border)' }}>
                ✅ 3. Verificación de Requisitos HODOM
              </h3>
              <div style={{ border: '1px solid var(--border-subtle)', background: 'var(--surface-card)', borderRadius: '12px', overflow: 'hidden' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '28px 1fr 1.4fr 72px', padding: '9px 16px', background: 'var(--surface-inset)', borderBottom: '1px solid var(--border-subtle)', fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  <span>#</span><span>Requisito</span><span>Condición</span><span style={{ textAlign: 'center' }}>Cumple</span>
                </div>
                {HODOM_TERAPIA.map((item, i) => (
                  <div
                    key={i}
                    onClick={() => toggle(i)}
                    style={{ display: 'grid', gridTemplateColumns: '28px 1fr 1.4fr 72px', padding: '13px 16px', borderBottom: i < HODOM_TERAPIA.length - 1 ? '1px solid var(--border-subtle)' : 'none', cursor: 'pointer', background: checks[i] ? 'var(--tone-success-bg)' : 'transparent', transition: 'background-color 0.16s ease', alignItems: 'center' }}
                  >
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 700 }}>{item.n}</span>
                    <span style={{ fontSize: '0.84rem', color: 'var(--text-primary)', fontWeight: 600, paddingRight: '12px', lineHeight: 1.4 }}>{item.requisito}</span>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', paddingRight: '12px', lineHeight: 1.4 }}>{item.condicion}</span>
                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                      {checks[i]
                        ? <CheckSquare size={20} style={{ color: 'var(--tone-success-text)' }} />
                        : <Square size={20} style={{ color: 'var(--text-muted)' }} />}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="section-title" style={{ color: 'var(--tone-success-text)', borderColor: 'var(--tone-success-border)' }}>
                📝 4. Observaciones (Opcional)
              </h3>
              <div className="form-group">
                <textarea
                  className="glass-input"
                  rows={3}
                  placeholder="Cuidador, instrucciones especiales, contacto..."
                  value={extraData.observaciones}
                  onChange={e => setExtraData(p => ({ ...p, observaciones: e.target.value }))}
                />
              </div>
            </div>

            <div className="modal-actions">
              <button type="button" className="glass-button" onClick={onClose}>Cancelar</button>
              <button
                type="button"
                className="glass-button primary"
                disabled={!extraData.profesionalRequiere || !extraData.direccion}
                onClick={handleConfirm}
                style={{ background: 'var(--status-available)', borderColor: 'var(--status-available)', color: '#ffffff' }}
              >
                <HeartPulse size={16} /> Enviar Solicitud HODOM ({checkedCount}/{total})
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DischargeModal({
  bed,
  isWaiting = false,
  egresoOnly = false,
  bedsData = {},
  onConfirm,
  onMovementConfirm,
  onRequestAssignDeisBed,
  onAddNote,
  onDeleteNote,
  onClose,
  user,
  postDischargeUnits = []
}) {
  const isWaitingMode = Boolean(isWaiting || bed?.isWaiting || bed?.roomId === 'Espera');
  const perms = getPermissions(user);
  const isSuperAdmin = perms.manage_users_roles;
  const canMoveIntermediate = isWaitingMode ? perms.move_waiting_to_intermediate : perms.move_inpatient_to_intermediate;
  const canReturnIntermediate = perms.return_from_intermediate;
  const canAssignDeis = perms.assign_bed_deis;
  const canAddNote = perms.note_intermediate_log;
  const canDischarge = isWaitingMode ? perms.discharge_waiting_list : perms.discharge_inpatient;
  const canEditRetroactive = perms.discharge_retroactive;
  const showMovementsSection = !egresoOnly && (canMoveIntermediate || canReturnIntermediate || (isWaitingMode && canAssignDeis));
  const normalizedUnits = useMemo(() => normalizePostDischargeUnits(postDischargeUnits), [postDischargeUnits]);

  const origPatient = isWaitingMode ? (bed?.originalWaitingRequest || bed) : bed;
  const currentIntermediate = isWaitingMode
    ? (origPatient?.ubicacionIntermedia || bed?.ubicacionIntermedia || null)
    : (bed?.ubicacionIntermedia || null);

  // Buscar el cupo vivo actual del paciente para reflejar notas en tiempo real
  const liveUnit = useMemo(() => {
    if (!currentIntermediate?.unitId) return null;
    return normalizedUnits.find(u => u.id === currentIntermediate.unitId) || null;
  }, [normalizedUnits, currentIntermediate]);

  const existingNotes = useMemo(() => {
    const fromWaiting = Array.isArray(origPatient?.notasIntermedias) ? origPatient.notasIntermedias : [];
    const fromUnit = Array.isArray(liveUnit?.patient?.notasIntermedias) ? liveUnit.patient.notasIntermedias : [];
    const merged = new Map();
    [...fromUnit, ...fromWaiting].forEach(n => {
      if (n?.id) merged.set(n.id, n);
    });
    return Array.from(merged.values()).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  }, [origPatient, liveUnit]);

  const [localNotes, setLocalNotes] = useState(null);
  const displayedNotes = localNotes ?? existingNotes;

  const [newNoteText, setNewNoteText] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [notesTouched, setNotesTouched] = useState(false);

  const availableDeisBeds = useMemo(
    () => extractAvailableDeisBeds(bedsData, origPatient?.bedTypeRequired || bed?.bedTypeRequired || ''),
    [bedsData, origPatient, bed]
  );

  const getInitialDischargeDT = () => {
    const d = new Date();
    const pad = (num) => String(num).padStart(2, '0');
    return {
      date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      time: `${pad(d.getHours())}:${pad(d.getMinutes())}`
    };
  };

  const initialDT = getInitialDischargeDT();
  const [customDate, setCustomDate] = useState(initialDT.date);
  const [customTime, setCustomTime] = useState(initialDT.time);

  // Estado para Sección 2 (Movimientos intermedios: SAIP / Pabellón-Recuperación / Acueste DEIS / Retorno Urgencia)
  const [movementSector, setMovementSector] = useState(''); // '' | 'SAIP' | 'Pabellón / Recuperación' | 'ASSIGN_DEIS' | 'CLEAR'
  const [movementUnitId, setMovementUnitId] = useState('');
  const [selectedDeisBedKey, setSelectedDeisBedKey] = useState('');

  // Estado para Sección 3 (Egreso / Alta)
  const [formData, setFormData] = useState({
    destino: '',
    establecimientoRed: '',
    otroEstablecimientoDetalle: '',
    redPrivadaDetalle: '',
    observaciones: '',
    hodomData: null,
  });
  const [showHodom, setShowHodom] = useState(false);

  const isMovementAction = showMovementsSection && Boolean(movementSector);
  const isEgresoAction = Boolean(formData.destino);

  const handleSelectMovementSector = (sector) => {
    setFormData(prev => ({
      ...prev,
      destino: '',
      establecimientoRed: '',
      otroEstablecimientoDetalle: '',
      redPrivadaDetalle: '',
      hodomData: null
    }));

    if (sector === 'CLEAR') {
      setMovementSector('CLEAR');
      setMovementUnitId('');
      setSelectedDeisBedKey('');
      return;
    }

    if (sector === 'ASSIGN_DEIS') {
      setMovementSector('ASSIGN_DEIS');
      setMovementUnitId('');
      setSelectedDeisBedKey(availableDeisBeds[0]?.key || '');
      return;
    }

    setMovementSector(sector);
    setSelectedDeisBedKey('');
    const firstFree = normalizedUnits.find(u => u.sector === sector && u.status === 'available');
    setMovementUnitId(firstFree ? firstFree.id : '');
  };

  const handleQuickSelectUnit = (unit) => {
    if (unit.status === 'occupied') return;
    setFormData(prev => ({
      ...prev,
      destino: '',
      establecimientoRed: '',
      otroEstablecimientoDetalle: '',
      redPrivadaDetalle: '',
      hodomData: null
    }));
    setSelectedDeisBedKey('');
    setMovementSector(unit.sector);
    setMovementUnitId(unit.id);
  };

  const handleSelectDestino = (id) => {
    setMovementSector('');
    setMovementUnitId('');
    setSelectedDeisBedKey('');
    setFormData(prev => ({ ...prev, destino: id }));
    if (id === 'Hospitalización domiciliaria') setShowHodom(true);
  };

  const handleHodomConfirm = (hodomData) => {
    setFormData(prev => ({ ...prev, destino: 'Hospitalización domiciliaria', hodomData }));
    setShowHodom(false);
  };

  const handleHodomClose = () => {
    if (!formData.hodomData) {
      setFormData(prev => ({ ...prev, destino: '' }));
    }
    setShowHodom(false);
  };

  const handleAddClinicalNote = async () => {
    const text = newNoteText.trim();
    if (!text || !onAddNote) return null;
    setIsSavingNote(true);
    try {
      const savedNote = await onAddNote(origPatient, text);
      if (savedNote) {
        setLocalNotes([savedNote, ...displayedNotes]);
        setNotesTouched(true);
        toast.success('Anotación guardada en la bitácora del caso.');
      }
      setNewNoteText('');
      return savedNote;
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleRemoveClinicalNote = async (noteId) => {
    if (!onDeleteNote) return;
    if (!window.confirm('¿Eliminar esta anotación clínica propia?')) return;
    await onDeleteNote(origPatient, noteId);
    setLocalNotes(displayedNotes.filter(n => n.id !== noteId));
    setNotesTouched(true);
    toast.success('Anotación eliminada del historial.');
  };

  const isOnlyNoteAction = showMovementsSection && !isMovementAction && !isEgresoAction && (Boolean(newNoteText.trim()) || notesTouched);

  const canSubmit = isMovementAction
    ? (movementSector === 'CLEAR' || (movementSector === 'ASSIGN_DEIS' ? Boolean(selectedDeisBedKey) : Boolean(movementUnitId)))
    : isEgresoAction
      ? (formData.destino !== 'Hospitalización domiciliaria' || Boolean(formData.hodomData))
      : isOnlyNoteAction;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;

    // Si el usuario solo registró anotaciones en la bitácora (sin mover ni egresar al paciente)
    if (isOnlyNoteAction) {
      if (newNoteText.trim()) {
        await handleAddClinicalNote();
      }
      onClose();
      return;
    }

    if (isMovementAction) {
      if (movementSector === 'ASSIGN_DEIS') {
        const chosen = availableDeisBeds.find(b => b.key === selectedDeisBedKey);
        if (chosen && onRequestAssignDeisBed) {
          onRequestAssignDeisBed(origPatient, chosen);
        }
        return;
      }

      if (onMovementConfirm) {
        onMovementConfirm({
          action: movementSector === 'CLEAR' ? 'clear' : 'move',
          sector: movementSector === 'CLEAR' ? null : movementSector,
          unitId: movementSector === 'CLEAR' ? null : movementUnitId,
          observaciones: formData.observaciones || ''
        });
      }
      return;
    }

    let effectiveDischargeDate = new Date();
    if (canEditRetroactive && customDate && customTime) {
      const parsed = new Date(`${customDate}T${customTime}:00`);
      if (!isNaN(parsed.getTime())) {
        effectiveDischargeDate = parsed;
      }
    }

    onConfirm({
      ...formData,
      bedId: bed.id,
      roomId: bed.roomId,
      patientName: bed.patient,
      fechaAlta: effectiveDischargeDate.toISOString()
    });
  };

  // Mostrar cuadrícula de SAIP y Pabellón inmediatamente si el paciente ya está en una unidad intermedia o si el usuario eligió SAIP/Pabellón
  const showUnitsGrid = showMovementsSection && (
    Boolean(currentIntermediate) ||
    movementSector === INTERMEDIATE_SECTORS.SAIP ||
    movementSector === INTERMEDIATE_SECTORS.PABELLON
  );

  const saipUnits = normalizedUnits.filter(u => u.sector === INTERMEDIATE_SECTORS.SAIP);
  const pabellonUnits = normalizedUnits.filter(u => u.sector === INTERMEDIATE_SECTORS.PABELLON);

  const renderUnitGridGroup = (title, units, colorAccent) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ fontSize: '0.7rem', fontWeight: 700, color: colorAccent, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
        {title}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
        {units.map(unit => {
          const isCurrent = currentIntermediate?.unitId === unit.id;
          const occupiedByOther = unit.status === 'occupied' && !isCurrent;
          const isSelected = movementUnitId === unit.id;
          return (
            <button
              key={unit.id}
              type="button"
              disabled={occupiedByOther || isCurrent}
              onClick={() => handleQuickSelectUnit(unit)}
              style={{
                padding: '8px 10px',
                borderRadius: '9px',
                textAlign: 'left',
                cursor: (occupiedByOther || isCurrent) ? 'default' : 'pointer',
                opacity: occupiedByOther ? 0.55 : 1,
                border: `1.5px solid ${
                  isSelected
                    ? 'var(--tone-violet-text)'
                    : isCurrent
                      ? 'var(--tone-info-text)'
                      : occupiedByOther
                        ? 'var(--tone-danger-border)'
                        : 'var(--tone-success-border)'
                }`,
                background: isSelected
                  ? 'var(--tone-violet-bg)'
                  : isCurrent
                    ? 'var(--tone-info-bg)'
                    : occupiedByOther
                      ? 'var(--tone-danger-bg)'
                      : 'var(--tone-success-bg)',
                color: 'var(--text-primary)',
                transition: 'border-color 0.16s ease, background-color 0.16s ease'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' }}>
                <span style={{ fontWeight: 700, fontSize: '0.78rem' }}>{unit.label}</span>
                {isCurrent && (
                  <span style={{ fontSize: '0.6rem', fontWeight: 800, color: 'var(--tone-info-text)', textTransform: 'uppercase' }}>Actual</span>
                )}
                {isSelected && (
                  <span style={{ fontSize: '0.6rem', fontWeight: 800, color: 'var(--tone-violet-text)', textTransform: 'uppercase' }}>Destino</span>
                )}
              </div>
              <div style={{ fontSize: '0.68rem', fontWeight: 600, color: isCurrent ? 'var(--tone-info-text)' : (occupiedByOther ? 'var(--tone-danger-text)' : 'var(--tone-success-text)'), marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {isCurrent
                  ? 'Ubicación actual del paciente'
                  : occupiedByOther
                    ? `Ocupado: ${unit.patient?.nombre || 'Paciente'}`
                    : 'Disponible (clic para mover)'}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
      {showHodom && (
        <HodomModal bed={bed} onConfirm={handleHodomConfirm} onClose={handleHodomClose} />
      )}

      <div className="modal-overlay" style={{ zIndex: 3500 }}>
        <div className="glass-panel modal-content" style={{ width: 'min(96vw, 1020px)', maxHeight: '92vh', overflowY: 'auto', padding: 0 }}>

          {/* Header */}
          <div className="modal-header discharge-modal-header" style={{ position: 'sticky', top: 0, zIndex: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div className="avatar header-avatar">
                {showMovementsSection ? <ArrowRightLeft size={20} /> : <LogOut size={20} style={{ transform: 'rotate(180deg)' }} />}
              </div>
              <div>
                <h2 className="header-title" style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>
                  {egresoOnly
                    ? (isWaitingMode ? 'Egreso de Lista de Espera' : 'Alta Médica')
                    : isWaitingMode
                      ? 'Movimiento / Egreso'
                      : 'Movimiento / Alta Médica'}
                </h2>
                <p className="header-subtitle" style={{ fontSize: '0.75rem', marginTop: '2px', marginBottom: 0 }}>
                  {egresoOnly
                    ? (isWaitingMode
                        ? 'Egreso definitivo de lista de espera (libera automáticamente el cupo intermedio y guarda trazabilidad)'
                        : 'Finalización definitiva de hospitalización en cama DEIS (libera automáticamente el cupo intermedio)')
                    : isWaitingMode
                      ? 'Gestión de espera intermedia (SAIP / Pabellón-Recuperación), acueste en cama DEIS o egreso definitivo'
                      : 'Derivación temporal a SAIP / Pabellón-Recuperación (conserva cama DEIS y estadía) o Alta Médica definitiva'}
                </p>
              </div>
            </div>
            <button className="close-btn" onClick={onClose}><X size={20} /></button>
          </div>

          <div className="modal-body">
            <form onSubmit={handleSubmit} autoComplete="off" className="assignment-fields">

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', alignItems: 'start' }}>

                {/* Columna Izquierda */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

                  {/* 1. Datos del Paciente */}
                  <div>
                    <h3 className="section-title" style={{ color: 'var(--accent)', borderColor: 'var(--border-subtle)', margin: 0, paddingBottom: '8px' }}>
                      👤 1. Datos del Paciente
                    </h3>
                    <div style={{ background: 'var(--surface-card)', padding: '12px', borderRadius: '12px', border: '1px solid var(--border-subtle)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '10px' }}>
                      {[
                        { label: 'Paciente', value: bed.patient },
                        { label: 'Ubicación', value: isWaitingMode ? 'Lista de Espera (Sin cama DEIS)' : `Hab ${bed.roomId} — Cama ${bed.id}` },
                        { label: 'RUT', value: bed.rut || '—' },
                        { label: 'Edad / Sexo', value: `${bed.age || '—'} años · ${bed.sex || bed.sexo || '—'}` },
                      ].map(({ label, value }) => (
                        <div key={label}>
                          <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '2px', fontWeight: 700 }}>{label}</div>
                          <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-primary)' }}>{value}</div>
                        </div>
                      ))}

                      {currentIntermediate && (
                        <div style={{
                          gridColumn: '1 / -1',
                          marginTop: '4px',
                          padding: '10px 12px',
                          borderRadius: '10px',
                          background: currentIntermediate.sector === INTERMEDIATE_SECTORS.SAIP
                            ? 'var(--tone-violet-bg)'
                            : 'var(--tone-warning-bg)',
                          border: `1.5px solid ${currentIntermediate.sector === INTERMEDIATE_SECTORS.SAIP ? 'var(--tone-violet-border)' : 'var(--tone-warning-border)'}`,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '3px'
                        }}>
                          <div style={{
                            fontSize: '0.8rem',
                            fontWeight: 800,
                            color: currentIntermediate.sector === INTERMEDIATE_SECTORS.SAIP ? 'var(--tone-violet-text)' : 'var(--tone-warning-text)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}>
                            <span>{currentIntermediate.sector === INTERMEDIATE_SECTORS.SAIP ? '🩺' : '🏥'}</span>
                            <span>
                              {isWaitingMode
                                ? `ACOSTADO EN ESPERA INTERMEDIA: ${currentIntermediate.unitLabel} (Piso 2 · No DEIS)`
                                : `EN SALA INTERMEDIA: ${currentIntermediate.unitLabel} (Piso 2 · No DEIS)`}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                            <span>En sala: <strong style={{ color: 'var(--text-primary)' }}>{formatMonitoringDuration(currentIntermediate.enteredAt)}</strong></span>
                            {isWaitingMode ? (
                              origPatient?.requestedAt && (
                                <span style={{ color: 'var(--tone-info-text)', fontWeight: 600 }}>Espera oficial cama DEIS: <strong>{formatMonitoringDuration(origPatient.requestedAt)}</strong></span>
                              )
                            ) : (
                              <span style={{ color: 'var(--tone-info-text)', fontWeight: 600 }}>
                                Conserva Cama DEIS: <strong>Hab {bed.roomId} — Cama {bed.id}</strong> (estadía continua)
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 2. SECCIÓN MOVIMIENTOS (Lista de Espera) */}
                  {showMovementsSection && (
                    <div style={{
                      background: 'var(--surface-card)',
                      border: `1px solid ${isMovementAction ? 'var(--tone-violet-text)' : 'var(--tone-violet-border)'}`,
                      borderRadius: '12px',
                      padding: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px'
                    }}>
                      <h3 className="section-title" style={{ color: 'var(--tone-violet-text)', borderColor: 'var(--tone-violet-border)', margin: 0, paddingBottom: '8px' }}>
                        {isWaitingMode
                          ? '🔄 2. Movimientos (Espera Intermedia · Sin cama DEIS)'
                          : '🔄 2. Movimientos (SAIP / Pabellón-Recuperación · Conserva Cama DEIS)'}
                      </h3>
                      <p style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.4 }}>
                        {isWaitingMode ? (
                          <>Todos los movimientos guardan trazabilidad completa en el caso y <strong>no interrumpen el reloj de espera oficial DEIS</strong>.</>
                        ) : (
                          <>El paciente <strong>conserva su cama DEIS (Hab {bed.roomId} — Cama {bed.id})</strong>, días de estada y gestiones clínicas. Figurará simultáneamente en la sala intermedia hasta su retorno.</>
                        )}
                      </p>

                      {canMoveIntermediate && (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                          {[
                            { sector: INTERMEDIATE_SECTORS.SAIP, title: 'SAIP', subtitle: 'Atención Integral del Parto', icon: '🩺', toneText: 'var(--tone-violet-text)', toneBg: 'var(--tone-violet-bg)', toneBorder: 'var(--tone-violet-border)' },
                            { sector: INTERMEDIATE_SECTORS.PABELLON, title: 'Pabellón / Recuperación', subtitle: 'Cirugía / Post-operatorio', icon: '🏥', toneText: 'var(--tone-warning-text)', toneBg: 'var(--tone-warning-bg)', toneBorder: 'var(--tone-warning-border)' }
                          ].map(item => {
                            const freeCount = normalizedUnits.filter(u => u.sector === item.sector && u.status === 'available').length;
                            const isSelected = movementSector === item.sector;
                            return (
                              <button
                                key={item.sector}
                                type="button"
                                onClick={() => handleSelectMovementSector(item.sector)}
                                style={{
                                  display: 'flex', flexDirection: 'column', gap: '4px',
                                  padding: '9px 11px', borderRadius: '10px', textAlign: 'left', cursor: 'pointer',
                                  border: `1.5px solid ${isSelected ? item.toneText : 'var(--border-light)'}`,
                                  background: isSelected ? item.toneBg : 'var(--surface-inset)',
                                  color: 'var(--text-primary)', transition: 'border-color 0.16s ease, background-color 0.16s ease'
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', width: '100%' }}>
                                  <span style={{ fontWeight: 700, fontSize: '0.8rem', color: isSelected ? item.toneText : 'var(--text-primary)' }}>
                                    {item.icon} {item.title}
                                  </span>
                                  <span style={{
                                    fontSize: '0.65rem', fontWeight: 700, padding: '1px 6px', borderRadius: '999px',
                                    background: freeCount > 0 ? 'var(--tone-success-bg)' : 'var(--tone-danger-bg)',
                                    color: freeCount > 0 ? 'var(--tone-success-text)' : 'var(--tone-danger-text)',
                                    border: `1px solid ${freeCount > 0 ? 'var(--tone-success-border)' : 'var(--tone-danger-border)'}`
                                  }}>
                                    {freeCount}/4 disp.
                                  </span>
                                </div>
                                <span style={{ fontSize: '0.67rem', color: 'var(--text-secondary)' }}>{item.subtitle}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Acción directa: Acueste en Cama DEIS (solo para Lista de Espera y perfiles autorizados) */}
                      {isWaitingMode && canAssignDeis && onRequestAssignDeisBed && (
                        <button
                          type="button"
                          onClick={() => handleSelectMovementSector('ASSIGN_DEIS')}
                          style={{
                            width: '100%', padding: '8px 11px', borderRadius: '9px',
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px',
                            fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer',
                            border: `1.5px solid ${movementSector === 'ASSIGN_DEIS' ? 'var(--tone-success-text)' : 'var(--tone-success-border)'}`,
                            background: 'var(--tone-success-bg)',
                            color: 'var(--tone-success-text)'
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <BedDouble size={15} /> Acueste en Cama DEIS (Asignar Cama Disponible)
                          </span>
                          <span style={{ fontSize: '0.68rem', opacity: 0.9 }}>{availableDeisBeds.length} disp.</span>
                        </button>
                      )}

                      {/* Acción: Retorno a Espera en Urgencia o Retorno a su Cama DEIS */}
                      {currentIntermediate && canReturnIntermediate && (
                        <button
                          type="button"
                          onClick={() => handleSelectMovementSector('CLEAR')}
                          style={{
                            width: '100%', padding: '7px 10px', borderRadius: '8px',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                            fontSize: '0.73rem', fontWeight: 600, cursor: 'pointer',
                            border: `1.5px solid ${movementSector === 'CLEAR' ? 'var(--tone-info-text)' : 'var(--border-light)'}`,
                            background: movementSector === 'CLEAR' ? 'var(--tone-info-bg)' : 'var(--surface-inset)',
                            color: movementSector === 'CLEAR' ? 'var(--tone-info-text)' : 'var(--text-secondary)'
                          }}
                        >
                          <RotateCcw size={13} />{' '}
                          {isWaitingMode
                            ? `Retorno a Espera en Urgencia (Liberar ${currentIntermediate.unitLabel})`
                            : `Retorno a Cama DEIS — Hab ${bed.roomId} Cama ${bed.id} (Liberar ${currentIntermediate.unitLabel})`}
                        </button>
                      )}
                    </div>
                  )}

                  {/* SECCIÓN 3 (Egreso de Lista de Espera / Alta Médica) */}
                  {canDischarge && (
                  <div style={{
                    borderRadius: '12px',
                    padding: showMovementsSection ? '12px' : 0,
                    background: showMovementsSection ? 'var(--surface-card)' : 'transparent',
                    border: showMovementsSection ? `1px solid ${isEgresoAction ? 'var(--accent)' : 'var(--border-subtle)'}` : 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px'
                  }}>
                    <h3 className="section-title" style={{ color: 'var(--accent)', borderColor: 'var(--border-subtle)', margin: 0, paddingBottom: '8px' }}>
                      {egresoOnly
                        ? (isWaitingMode ? '🚪 2. Egreso de Lista de Espera' : '🚪 2. Alta Médica')
                        : isWaitingMode
                          ? '🚪 3. Egreso de Lista de Espera'
                          : '🚪 3. Alta Médica (Egreso Definitivo de Cama DEIS)'}
                    </h3>

                    {canEditRetroactive && (
                      <div style={{ background: 'var(--tone-warning-bg)', border: '1px solid var(--tone-warning-border)', borderRadius: '12px', padding: '12px' }}>
                        <div style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--tone-warning-text)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>
                          {isWaitingMode ? '📅 Fecha y Hora de Egreso (Retroactivo)' : '📅 Fecha y Hora de Alta (Retroactivo)'}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                          <div>
                            <label style={{ fontSize: '0.66rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '3px', fontWeight: 700 }}>
                              {isWaitingMode ? 'Fecha de Egreso' : 'Fecha de Alta'}
                            </label>
                            <input
                              type="date"
                              className="glass-input"
                              style={{ width: '100%', padding: '6px 8px', fontSize: '0.82rem', color: 'var(--tone-warning-text)', fontWeight: 700, borderColor: 'var(--tone-warning-border)' }}
                              value={customDate}
                              onChange={e => setCustomDate(e.target.value)}
                            />
                          </div>
                          <div>
                            <label style={{ fontSize: '0.66rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '3px', fontWeight: 700 }}>
                              {isWaitingMode ? 'Hora de Egreso' : 'Hora de Alta'}
                            </label>
                            <input
                              type="time"
                              className="glass-input"
                              style={{ width: '100%', padding: '6px 8px', fontSize: '0.82rem', color: 'var(--tone-warning-text)', fontWeight: 700, borderColor: 'var(--tone-warning-border)' }}
                              value={customTime}
                              onChange={e => setCustomTime(e.target.value)}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    <div>
                      {isWaitingMode && (
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '8px' }}>
                          Destino Inmediato del Paciente
                        </div>
                      )}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                        {DESTINOS.map(({ id, label, icon }) => {
                          const isSelected = formData.destino === id;
                          const isHodom = id === 'Hospitalización domiciliaria';
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => handleSelectDestino(id)}
                              style={{
                                display: 'flex', alignItems: 'center', gap: '8px',
                                padding: '10px 12px', border: `1.5px solid ${isSelected ? 'var(--accent)' : 'var(--border-subtle)'}`,
                                borderRadius: '10px', background: isSelected ? 'var(--accent-dim)' : 'var(--surface-inset)',
                                color: isSelected ? 'var(--accent)' : 'var(--text-primary)', cursor: 'pointer',
                                fontFamily: 'var(--font)', fontSize: '0.78rem', fontWeight: isSelected ? 700 : 500,
                                textAlign: 'left', transition: 'border-color 0.16s ease, background-color 0.16s ease',
                              }}
                            >
                              <span style={{ fontSize: '0.9rem' }}>{icon}</span>
                              <span style={{ flex: 1, lineHeight: 1.2 }}>{label}</span>
                              {isHodom && formData.hodomData && (
                                <span style={{ fontSize: '0.62rem', background: 'var(--tone-success-bg)', color: 'var(--tone-success-text)', border: '1px solid var(--tone-success-border)', padding: '1px 5px', borderRadius: '4px', fontWeight: 700 }}>
                                  ✓ {formData.hodomData.cumplidos}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  )}
                </div>

                {/* Columna Derecha */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

                  {/* Selector de Camas DEIS Disponibles (cuando elige Acueste en Cama DEIS) */}
                  {showMovementsSection && movementSector === 'ASSIGN_DEIS' && (
                    <div style={{ background: 'var(--surface-card)', border: '1px solid var(--tone-success-border)', borderRadius: '12px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <h3 className="section-title" style={{ color: 'var(--tone-success-text)', borderColor: 'var(--tone-success-border)', margin: 0, paddingBottom: '8px' }}>
                        🛏️ Camas DEIS Disponibles ({availableDeisBeds.length})
                      </h3>
                      <p style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.4 }}>
                        Seleccione una cama DEIS libre para abrir el formulario de asignación completo. Al acostar, se liberará automáticamente el cupo intermedio preservando toda la trazabilidad.
                      </p>
                      {availableDeisBeds.length === 0 ? (
                        <div style={{ fontSize: '0.78rem', color: 'var(--tone-danger-text)', padding: '10px', background: 'var(--tone-danger-bg)', border: '1px solid var(--tone-danger-border)', borderRadius: '8px', fontWeight: 600 }}>
                          No hay camas DEIS disponibles en este momento.
                        </div>
                      ) : (
                        <select
                          className="glass-input"
                          value={selectedDeisBedKey}
                          onChange={e => setSelectedDeisBedKey(e.target.value)}
                          style={{ width: '100%', padding: '8px 10px', fontSize: '0.82rem' }}
                        >
                          {availableDeisBeds.map(b => (
                            <option key={b.key} value={b.key}>
                              {b.isCompatible ? '★ ' : ''}Hab {b.roomId} — Cama {b.bedId} ({b.bedType} · {b.floorLabel})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}

                  {/* Cuadrícula en vivo de SAIP y Pabellón/Recuperación (visible de inmediato si ya está en SAIP/Pabellón o al pulsar Sección 2) */}
                  {showUnitsGrid && movementSector !== 'ASSIGN_DEIS' && movementSector !== 'CLEAR' && (
                    <div style={{ background: 'var(--surface-card)', border: '1px solid var(--tone-violet-border)', borderRadius: '12px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '8px' }}>
                        <h3 style={{ margin: 0, fontSize: '0.86rem', fontWeight: 800, color: 'var(--tone-violet-text)' }}>
                          🗺️ Cuadrícula Piso 2 — SAIP y Pabellón/Recuperación (No DEIS)
                        </h3>
                      </div>
                      {renderUnitGridGroup('🩺 SAIP (4 Unidades)', saipUnits, 'var(--tone-violet-text)')}
                      {renderUnitGridGroup('🏥 Pabellón / Recuperación (4 Unidades)', pabellonUnits, 'var(--tone-warning-text)')}
                    </div>
                  )}

                  {showMovementsSection && movementSector === 'CLEAR' && currentIntermediate && (
                    <div style={{ background: 'var(--tone-info-bg)', border: '1px solid var(--tone-info-border)', borderRadius: '12px', padding: '14px', fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      <strong style={{ color: 'var(--tone-info-text)', display: 'block', marginBottom: '4px' }}>
                        {isWaitingMode
                          ? 'Retorno a Espera en Urgencia'
                          : `Retorno a Cama DEIS (Hab ${bed.roomId} — Cama ${bed.id})`}
                      </strong>
                      Se liberará el cupo <strong style={{ color: 'var(--text-primary)' }}>{currentIntermediate.unitLabel}</strong> y el evento quedará registrado en la trazabilidad del caso y en el informe No DEIS.{' '}
                      {isWaitingMode
                        ? 'El paciente permanecerá en Lista de Espera oficial sin descontar tiempo.'
                        : 'El paciente continúa hospitalizado en su cama DEIS conservando intacta su estadía y gestiones.'}
                    </div>
                  )}

                  {/* Bitácora Acumulativa de Anotaciones / Gestiones Clínicas del Caso */}
                  {showMovementsSection && onAddNote && canAddNote && (
                    <div style={{ background: 'var(--surface-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '8px' }}>
                        <h3 style={{ margin: 0, fontSize: '0.84rem', fontWeight: 700, color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <FileText size={15} /> Bitácora de Anotaciones y Gestiones ({displayedNotes.length})
                        </h3>
                        <span style={{ fontSize: '0.68rem', color: notesTouched ? 'var(--tone-success-text)' : 'var(--text-secondary)', fontWeight: notesTouched ? 700 : 500 }}>
                          {notesTouched ? '✓ Guardado automático en Firebase' : 'Se guarda al instante sin mover al paciente'}
                        </span>
                      </div>

                      <div style={{ display: 'flex', gap: '8px' }}>
                        <input
                          type="text"
                          className="glass-input"
                          style={{ flex: 1, padding: '7px 10px', fontSize: '0.8rem' }}
                          placeholder="Registrar anotación clínica, procedimiento o gestión..."
                          value={newNoteText}
                          onChange={e => setNewNoteText(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              if (e.isComposing || e.keyCode === 229) return;
                              handleAddClinicalNote();
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="glass-button primary"
                          disabled={!newNoteText.trim() || isSavingNote}
                          onClick={handleAddClinicalNote}
                          style={{ padding: '7px 12px', fontSize: '0.78rem' }}
                        >
                          <Plus size={14} /> Agregar
                        </button>
                      </div>

                      {displayedNotes.length === 0 ? (
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', textAlign: 'center', padding: '10px', background: 'var(--surface-inset)', border: '1px solid var(--border-subtle)', borderRadius: '8px' }}>
                          Sin anotaciones clínicas registradas todavía en espera intermedia.
                        </div>
                      ) : (
                        <div style={{ maxHeight: '175px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          {displayedNotes.map(n => {
                            const isOwner = isSuperAdmin || (user?.username && n.username && user.username === n.username) || (user?.name && n.usuario === user.name);
                            return (
                              <div key={n.id} style={{ padding: '8px 10px', borderRadius: '8px', background: 'var(--surface-inset)', border: '1px solid var(--border-subtle)', fontSize: '0.76rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '3px' }}>
                                  <span style={{ fontWeight: 700, color: 'var(--accent)', fontSize: '0.72rem' }}>
                                    {n.usuario} · <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{n.unidad || n.sector}</span>
                                  </span>
                                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                    <span style={{ fontSize: '0.67rem', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                      <Clock size={10} /> {n.fecha}
                                    </span>
                                    {isOwner && onDeleteNote && (
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveClinicalNote(n.id)}
                                        aria-label="Eliminar anotación"
                                        style={{ background: 'none', border: 'none', color: 'var(--tone-danger-text)', cursor: 'pointer', padding: '1px' }}
                                        title="Eliminar anotación"
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <div style={{ color: 'var(--text-primary)', lineHeight: 1.4 }}>{n.contenido}</div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Pending IC warning (solo para Egreso / Alta) */}
                  {!isMovementAction && (() => {
                    const pendingICs = (bed.interconsultas || []).filter(ic => ic.estado === 'pendiente');
                    if (pendingICs.length === 0) return null;
                    const isHodom = formData.destino === 'Hospitalización domiciliaria';
                    return (
                      <div style={{
                        padding: '12px 14px',
                        background: isHodom ? 'var(--tone-success-bg)' : 'var(--tone-warning-bg)',
                        border: `1px solid ${isHodom ? 'var(--tone-success-border)' : 'var(--tone-warning-border)'}`,
                        borderRadius: '10px',
                        display: 'flex',
                        gap: '10px',
                        alignItems: 'flex-start'
                      }}>
                        <span style={{ fontSize: '1.1rem', flexShrink: 0 }}>{isHodom ? '🏥' : '⚠️'}</span>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.8rem', color: isHodom ? 'var(--tone-success-text)' : 'var(--tone-warning-text)', marginBottom: '2px' }}>
                            {pendingICs.length} interconsulta{pendingICs.length > 1 ? 's' : ''} pendiente{pendingICs.length > 1 ? 's' : ''}
                          </div>
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                            {isHodom
                              ? 'Este paciente será derivado a HODOM. Las interconsultas pendientes quedarán canceladas en el visor de IC al confirmar el egreso.'
                              : 'Al confirmar el egreso, las siguientes interconsultas pendientes serán canceladas automáticamente del visor de ICs:'}
                          </div>
                          {!isHodom && (
                            <ul style={{ margin: '6px 0 0 0', padding: '0 0 0 14px', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                              {pendingICs.map((ic, i) => (
                                <li key={i} style={{ marginBottom: '1px' }}>
                                  <strong style={{ color: 'var(--text-primary)' }}>{ic.especialidadDestino}</strong>
                                  {ic.tipoRequerimiento ? ` — ${ic.tipoRequerimiento}` : ''}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Condicionales de Destino de Egreso */}
                  {formData.destino === 'Otro establecimiento' && (
                    <div>
                      <h3 className="section-title" style={{ color: 'var(--accent-color)', borderColor: 'var(--glass-border)', margin: 0, paddingBottom: '8px' }}>
                        🏨 Establecimiento de Destino
                      </h3>
                      <div className="form-group" style={{ marginTop: '10px' }}>
                        <label>Seleccione Hospital de Destino *</label>
                        <select
                          className="glass-input"
                          required
                          value={formData.establecimientoRed}
                          onChange={e => {
                            const val = e.target.value;
                            setFormData(prev => ({
                              ...prev,
                              establecimientoRed: val,
                              otroEstablecimientoDetalle: val === 'Otro' ? prev.otroEstablecimientoDetalle : ''
                            }));
                          }}
                        >
                          <option value="">-- Seleccione establecimiento --</option>
                          {Object.entries(ESTABLECIMIENTOS_RED).map(([cat, list]) => (
                            <optgroup key={cat} label={cat}>
                              {list.map(h => <option key={h} value={h}>{h}</option>)}
                            </optgroup>
                          ))}
                          <optgroup label="Otro Establecimiento">
                            <option value="Hospital de Pucón">Hospital de Pucón</option>
                            <option value="Otro">Especifique el establecimiento</option>
                          </optgroup>
                        </select>
                      </div>

                      {formData.establecimientoRed === 'Otro' && (
                        <div className="form-group" style={{ marginTop: '12px' }}>
                          <label>Especifique el Establecimiento *</label>
                          <input
                            type="text"
                            className="glass-input"
                            placeholder="Ej: Hospital de Valdivia"
                            required
                            value={formData.otroEstablecimientoDetalle}
                            onChange={e => setFormData(prev => ({ ...prev, otroEstablecimientoDetalle: e.target.value }))}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {formData.destino === 'Red Privada' && (
                    <div>
                      <h3 className="section-title" style={{ color: 'var(--accent-color)', borderColor: 'var(--glass-border)', margin: 0, paddingBottom: '8px' }}>
                        🏢 Establecimiento Privado
                      </h3>
                      <div className="form-group" style={{ marginTop: '10px' }}>
                        <label>Nombre del Establecimiento *</label>
                        <input
                          type="text"
                          className="glass-input"
                          placeholder="Ej: Clínica Alemana Temuco"
                          required
                          value={formData.redPrivadaDetalle}
                          onChange={e => setFormData(prev => ({ ...prev, redPrivadaDetalle: e.target.value }))}
                        />
                      </div>
                    </div>
                  )}

                  {/* Observaciones de Egreso / Movimiento */}
                  <div>
                    <h3 className="section-title" style={{ color: 'var(--accent-color)', borderColor: 'var(--glass-border)', margin: 0, paddingBottom: '8px' }}>
                      📝 Observaciones del {isMovementAction ? 'Movimiento' : (isWaitingMode ? 'Egreso' : 'Alta')} (Opcional)
                    </h3>
                    <div className="form-group" style={{ marginTop: '10px' }}>
                      <textarea
                        className="glass-input"
                        rows={2}
                        placeholder={isMovementAction
                          ? 'Detalle adicional que acompañará este movimiento en la trazabilidad...'
                          : 'Detalles del egreso, traslados pendientes, instrucciones de seguimiento...'}
                        value={formData.observaciones}
                        onChange={e => setFormData(prev => ({ ...prev, observaciones: e.target.value }))}
                      />
                    </div>
                  </div>
                </div>

              </div>

              <div className="modal-actions" style={{ margin: 0, marginTop: '20px' }}>
                <button type="button" className="glass-button" onClick={onClose}>
                  {notesTouched && !isMovementAction && !isEgresoAction ? 'Cerrar' : 'Cancelar'}
                </button>
                <button
                  type="submit"
                  className="glass-button primary"
                  disabled={!canSubmit || isSavingNote}
                  style={{
                    background: isOnlyNoteAction
                      ? 'var(--accent-solid)'
                      : isMovementAction
                        ? (movementSector === 'ASSIGN_DEIS' ? 'var(--status-available)' : '#6d28d9')
                        : formData.destino === 'Hospitalización domiciliaria'
                          ? 'var(--status-available)'
                          : 'var(--accent-solid)',
                    borderColor: isOnlyNoteAction
                      ? 'var(--accent-solid)'
                      : isMovementAction
                        ? (movementSector === 'ASSIGN_DEIS' ? 'var(--status-available)' : '#6d28d9')
                        : formData.destino === 'Hospitalización domiciliaria'
                          ? 'var(--status-available)'
                          : 'var(--accent-solid)',
                    color: '#ffffff'
                  }}
                >
                  {isOnlyNoteAction ? (
                    newNoteText.trim()
                      ? <><Check size={16} /> Guardar Anotación y Cerrar</>
                      : <><Check size={16} /> Listo (Anotaciones Guardadas)</>
                  ) : isMovementAction ? (
                    movementSector === 'ASSIGN_DEIS'
                      ? <><BedDouble size={16} /> Continuar a Asignación de Cama DEIS</>
                      : movementSector === 'CLEAR'
                        ? <><RotateCcw size={16} /> {isWaitingMode ? 'Confirmar Retorno a Espera en Urgencia' : 'Confirmar Retorno a Cama DEIS'}</>
                        : <><ArrowRightLeft size={16} /> {isWaitingMode ? `Guardar Movimiento a ${movementSector} (Mantiene en Espera)` : `Guardar Movimiento a ${movementSector} (Conserva Cama DEIS)`}</>
                  ) : formData.destino === 'Hospitalización domiciliaria' ? (
                    formData.hodomData
                      ? <><HeartPulse size={16} /> Confirmar Pendiente HODOM</>
                      : <><HeartPulse size={16} /> Complete el formulario HODOM</>
                  ) : (
                    <><UserMinus size={16} /> {isWaitingMode ? 'Confirmar Egreso' : 'Confirmar Alta Médica'}</>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </>
  );
}
