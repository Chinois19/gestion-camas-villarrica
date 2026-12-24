import { useState, useEffect } from 'react';
import { X, Save, Activity, Eye, Pencil, Trash2 } from 'lucide-react';
import { GRD_DATA, calculateProjectedDays, getGrdLimit } from '../data/grd';
import SearchableSelect from './SearchableSelect';
import MultiSearchableSelect from './MultiSearchableSelect';
import { CIE10_OPTIONS } from '../data/cie10Options';
import { ESPECIALIDADES, ESPECIALIDADES_TRATANTES } from '../data/formData';
import { formatAgeDetailed } from '../utils/age';
import ViewInterconsultaModal from './ViewInterconsultaModal';
import { toast } from 'sonner';
import { getProcedureTimestamp } from '../utils/procedureUtils';
import { formatMonitoringDuration } from '../utils/postDischargeService';
import { getPermissions } from '../utils/permissions';
const formatRut = (val) => {
  if (!val) return '';
  const clean = val.replace(/[^0-9kK]/g, '');
  if (clean.length <= 1) return clean;
  return `${clean.slice(0, -1)}-${clean.slice(-1).toUpperCase()}`;
};

export default function EditGrdModal({ bed, procedures = [], isLoadingProcedures = false, allBeds = [], user, onConfirm, onClose, onDischargeRequest, onRequestIC, onSaveNovedad, onUpdateNovedad, onDeleteNovedad }) {
  // Reconstruir diagnóstico CIE-10 priorizando los campos codificados.
  const buildDiagnosisCodes = () => {
    const cie10Regex = /^[A-Z]\d{2}/;

    // Prioridad 1: bed.diagnosis ya es un array con entradas CIE-10 — usarlo directamente
    if (Array.isArray(bed.diagnosis)) {
      const cie10Entries = bed.diagnosis.filter(d => cie10Regex.test(d));
      if (cie10Entries.length > 0) return cie10Entries;
    }

    // Prioridad 2: reconstruir desde dxCie10 + secondaryCodes (datos de la solicitud original)
    const orig = bed.originalWaitingRequest;
    const dxCie10 = bed.dxCie10 || orig?.dxCie10;
    const secondaryCodes = bed.secondaryCodes || orig?.secondaryCodes;

    if (dxCie10) {
      const mainOption = CIE10_OPTIONS.find(o => o.value.startsWith(dxCie10));
      const mainCode = mainOption ? mainOption.value : dxCie10;
      const result = [mainCode];
      if (Array.isArray(secondaryCodes)) {
        secondaryCodes.forEach(sc => {
          const opt = CIE10_OPTIONS.find(o => o.value.startsWith(sc));
          result.push(opt ? opt.value : sc);
        });
      }
      return result;
    }

    // Prioridad 3: string con formato CIE-10
    if (typeof bed.diagnosis === 'string' && cie10Regex.test(bed.diagnosis)) {
      return [bed.diagnosis];
    }

    return [];
  };

  const [formData, setFormData] = useState({
    patient: bed.patient || '',
    grdId: bed.grdId || '',
    severity: bed.severity || 1,
    projectedDays: bed.projectedDays || 0,
    targetBedId: '',
    diagnosis: buildDiagnosisCodes(),
    rut: formatRut(bed.rut || ''),
    nombreSocial: bed.nombreSocial || bed.originalWaitingRequest?.nombreSocial || '',
    age: bed.age || '',
    fechaNacimiento: bed.fechaNacimiento || '',
    sex: bed.sex || bed.sexo || '',
    comuna: bed.comuna || '',
    prevision: bed.prevision || '',
    dxPrincipal: bed.dxPrincipal || bed.originalWaitingRequest?.dxPrincipal || '',
    especialidadTratante: Array.isArray(bed.especialidadTratante) ? bed.especialidadTratante : (bed.especialidadTratante ? [bed.especialidadTratante] : []),
    aislamiento: (() => {
      if (Array.isArray(bed.aislamiento)) {
        // Filtrar valores legacy
        const cleaned = bed.aislamiento.filter(a => a && a !== 'Sin Precauciones' && a !== 'Requiere Aislamiento');
        return cleaned;
      }
      if (bed.aislamiento === true) {
        return ['Precaución de contacto'];
      }
      if (bed.aislamiento === false || bed.aislamiento === 'Sin Precauciones' || !bed.aislamiento) {
        return [];
      }
      if (typeof bed.aislamiento === 'string') {
        return [bed.aislamiento];
      }
      return [];
    })(),
    destino: bed.destino || 'Cuidados Medios',
    showTransferPanel: false,
    transferType: 'libre'
  });

  const limitDays = formData.grdId ? getGrdLimit(formData.grdId, formData.severity) : 0;
  const [newNovedadText, setNewNovedadText] = useState('');
  const [isSavingNovedad, setIsSavingNovedad] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [viewingIC, setViewingIC] = useState(null);

  // Estados de modificación inline de novedades propias
  const [editingNovId, setEditingNovId] = useState(null);
  const [editingText, setEditingText] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Lista de procedimientos / novedades sincronizada exclusivamente con la colección 'procedures'
  const [proceduresList, setProceduresList] = useState(procedures || []);

  useEffect(() => {
    if (Array.isArray(procedures)) {
      setProceduresList(procedures);
    }
  }, [procedures]);

  // Permisos granulares centralizados (src/utils/permissions.js)
  const perms = getPermissions(user);
  const canEditIdentity = perms.edit_case_identity_retro;
  const canEditClinical = perms.edit_case_clinical;
  const canManageProcedures = perms.add_edit_procedures;
  const canTransferBed = perms.transfer_bed;
  const canRequestIC = perms.request_ic_inpatient;
  const canResolveIC = perms.resolve_ic;
  const canDischargeInpatient = perms.discharge_inpatient;
  const canSaveCase = canEditClinical || canEditIdentity || canTransferBed;

  const getInitialAssignedDT = () => {
    let d = new Date();
    if (bed.assignedAt) {
      const parsed = new Date(bed.assignedAt);
      if (!isNaN(parsed.getTime())) d = parsed;
    }
    const pad = (num) => String(num).padStart(2, '0');
    return {
      date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      time: `${pad(d.getHours())}:${pad(d.getMinutes())}`
    };
  };

  const initialAssignedDT = getInitialAssignedDT();
  const [customAssignDate, setCustomAssignDate] = useState(initialAssignedDT.date);
  const [customAssignTime, setCustomAssignTime] = useState(initialAssignedDT.time);

  const computedAssignedDate = (customAssignDate && customAssignTime)
    ? new Date(`${customAssignDate}T${customAssignTime}:00`)
    : (bed.assignedAt ? new Date(bed.assignedAt) : null);
  const daysOfStay = (computedAssignedDate && !isNaN(computedAssignedDate.getTime()))
    ? Math.max(1, Math.ceil((new Date() - computedAssignedDate) / (1000 * 60 * 60 * 24)))
    : 1;

  const handleGrdChange = (val) => {
    const newGrdId = val;
    const newDays = calculateProjectedDays(newGrdId, formData.severity);
    setFormData(prev => ({ ...prev, grdId: newGrdId, projectedDays: newDays }));
  };

  const handleSeverityChange = (level) => {
    const newDays = calculateProjectedDays(formData.grdId, level);
    setFormData(prev => ({ ...prev, severity: level, projectedDays: newDays }));
  };

  const handleChangeDays = (e) => {
    setFormData(prev => ({ ...prev, projectedDays: e.target.value }));
  };

  const handleAddNovedad = async () => {
    if (!newNovedadText.trim() || isSavingNovedad) {
      toast.info("Por favor, escriba una novedad.");
      return;
    }
    const now = new Date();
    const formattedDate = `${now.getDate().toString().padStart(2, '0')}/${(now.getMonth() + 1).toString().padStart(2, '0')}/${now.getFullYear()} ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    const effectiveAssignedAt = (computedAssignedDate && !isNaN(computedAssignedDate.getTime())) 
      ? computedAssignedDate.toISOString() 
      : (bed.assignedAt || now.toISOString());
    const newEntry = {
      id: `proc_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      bedId: String(bed.id),
      roomId: String(bed.roomId),
      rut: bed.rut || '',
      patientName: bed.patient || bed.patientName || '',
      fecha: formattedDate,
      createdAt: now.toISOString(),
      assignedAt: effectiveAssignedAt,
      usuario: user?.name || user?.username || 'Médico de Turno',
      userId: user?.id || user?.firebaseUid || null,
      username: user?.username || null,
      rol: user?.role || 'Clinico',
      contenido: newNovedadText.trim(),
      tipo: 'procedimiento'
    };
    // 1. Feedback visual inmediato en la lista de procedimientos
    setProceduresList(prev => [newEntry, ...prev]);
    setNewNovedadText('');

    // 2. Persistir EXCLUSIVAMENTE en la colección 'procedures' de Firestore (sin escribir en la cama)
    if (onSaveNovedad) {
      setIsSavingNovedad(true);
      try {
        await onSaveNovedad(newEntry);
        toast.success("Novedad guardada exitosamente");
      } catch (error) {
        console.error('Error al guardar en procedures:', error);
        toast.error("Error al guardar la novedad");
      } finally {
        setIsSavingNovedad(false);
      }
    }
  };

  const normalizeStr = (str) => {
    if (!str) return '';
    return String(str)
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ');
  };

  // Validación de autoría: coincide con el usuario de la sesión actual
  const isOwnAction = (nov) => {
    if (!user) return false;

    // 1. Identificador único de usuario
    if (nov.userId && (user.id || user.firebaseUid)) {
      if (String(nov.userId) === String(user.id) || String(nov.userId) === String(user.firebaseUid)) {
        return true;
      }
    }

    // 2. Nombre de usuario / login
    if (nov.username && user.username) {
      if (normalizeStr(nov.username) === normalizeStr(user.username)) {
        return true;
      }
    }

    // 3. Nombre completo del usuario registrado en sesión
    const novUser = normalizeStr(nov.usuario || nov.user || nov.author);
    const currentUserName = normalizeStr(user.name);
    const currentUsername = normalizeStr(user.username);

    if (novUser && (
      (currentUserName && novUser === currentUserName) || 
      (currentUsername && novUser === currentUsername)
    )) {
      return true;
    }

    return false;
  };

  // Permisos: Solo perfiles con add_edit_procedures pueden registrar/modificar/eliminar novedades
  const canManageNov = (nov) => {
    if (!user || !canManageProcedures) return false;
    if (perms.manage_users_roles || perms.edit_case_clinical) return true;
    return isOwnAction(nov);
  };

  const handleStartEdit = (nov) => {
    setEditingNovId(nov.id);
    setEditingText(nov.contenido || nov.procedimiento || nov.note || '');
  };

  const handleCancelEdit = () => {
    setEditingNovId(null);
    setEditingText('');
  };

  const handleSaveEdit = async (novId) => {
    const trimmed = editingText.trim();
    if (!trimmed) {
      toast.info('El contenido no puede estar vacío.');
      return;
    }
    setIsSavingEdit(true);
    try {
      setProceduresList(prev => prev.map(p => {
        if (String(p.id) === String(novId)) {
          return { ...p, contenido: trimmed, procedimiento: trimmed };
        }
        return p;
      }));
      if (onUpdateNovedad) {
        await onUpdateNovedad(novId, {
          contenido: trimmed,
          procedimiento: trimmed,
          updatedAt: new Date().toISOString()
        });
      }
      toast.success('Procedimiento/novedad actualizada exitosamente');
      setEditingNovId(null);
      setEditingText('');
    } catch (err) {
      console.error('Error al actualizar novedad:', err);
      toast.error('Error al actualizar el procedimiento');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteNov = async (novId) => {
    if (!window.confirm('¿Desea eliminar este procedimiento o novedad? Esta acción no se puede deshacer.')) {
      return;
    }
    try {
      setProceduresList(prev => prev.filter(p => String(p.id) !== String(novId)));
      if (onDeleteNovedad) {
        await onDeleteNovedad(novId);
      }
      toast.success('Procedimiento/novedad eliminada correctamente');
    } catch (err) {
      console.error('Error al eliminar novedad:', err);
      toast.error('Error al eliminar el procedimiento');
    }
  };

  const handleConfirm = async (e) => {
    e.preventDefault();
    if (!canSaveCase || isSaving) return;
    const grd = GRD_DATA.find(g => g.id === formData.grdId);

    let transferTarget = null;
    if (formData.showTransferPanel && formData.targetBedId) {
      const [roomId, bedId] = formData.targetBedId.split('|');
      transferTarget = { roomId, bedId, type: formData.transferType };
    }

    let effectiveAssignedAt = bed.assignedAt;
    if (customAssignDate && customAssignTime) {
      const d = new Date(`${customAssignDate}T${customAssignTime}:00`);
      if (!isNaN(d.getTime())) {
        effectiveAssignedAt = d.toISOString();
      }
    }

    // Extraer diagnósticos estructurados vigentes
    const diagArray = Array.isArray(formData.diagnosis) ? formData.diagnosis : (formData.diagnosis ? [formData.diagnosis] : []);
    let extractedDxCie10 = null;
    const extractedSecondaryCodes = [];

    diagArray.forEach((item, idx) => {
      if (!item) return;
      const match = String(item).match(/^([A-Z]\d{2,4})/i);
      const code = match ? match[1].toUpperCase() : item.split(' - ')[0].trim();
      if (idx === 0) {
        extractedDxCie10 = code;
      } else {
        extractedSecondaryCodes.push(code);
      }
    });

    const currentDxPrincipal = formData.dxPrincipal || (diagArray[0] || bed.dxPrincipal || null);

    // Conservar trazabilidad del diagnóstico original de la solicitud si existe
    const dxSolicitudCie10 = bed.dxSolicitudCie10 || bed.originalWaitingRequest?.dxCie10 || bed.dxCie10 || null;
    const dxSolicitudPrincipal = bed.dxSolicitudPrincipal || bed.originalWaitingRequest?.dxPrincipal || bed.dxPrincipal || null;

    // Historial continuo de iteración diagnóstica durante la estadía
    const prevHistory = Array.isArray(bed.diagnosisHistory) ? bed.diagnosisHistory : [];
    const newHistoryEntry = {
      timestamp: new Date().toISOString(),
      dxPrincipal: currentDxPrincipal,
      dxCie10: extractedDxCie10,
      secondaryCodes: extractedSecondaryCodes,
      diagnosis: diagArray,
      user: user?.name || user?.role || 'Gestor Clínico'
    };
    const updatedDiagnosisHistory = [newHistoryEntry, ...prevHistory];

    setIsSaving(true);
    try {
      await onConfirm({
        patient: formData.patient || bed.patient,
        assignedAt: effectiveAssignedAt,
        grdId: formData.grdId,
        grdName: grd ? grd.name : '',
        severity: formData.severity,
        projectedDays: parseInt(formData.projectedDays) || 0,
        diagnosis: diagArray,
        dxPrincipal: currentDxPrincipal,
        dxCie10: extractedDxCie10,
        secondaryCodes: extractedSecondaryCodes,
        dxSolicitudCie10,
        dxSolicitudPrincipal,
        diagnosisHistory: updatedDiagnosisHistory,
        rut: formData.rut,
        nombreSocial: formData.nombreSocial || bed.nombreSocial || null,
        age: formData.age,
        fechaNacimiento: formData.fechaNacimiento,
        sex: formData.sex,
        comuna: formData.comuna,
        prevision: formData.prevision,
        especialidadTratante: formData.especialidadTratante,
        aislamiento: formData.aislamiento,
        destino: formData.destino
      }, transferTarget);
    } catch (err) {
      console.error('Error al guardar datos clínicos:', err);
      toast.error('Error al guardar los datos del caso clínico');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 3000 }}>
      <div className="glass-panel modal-content" style={{ maxWidth: '1100px', width: 'min(98vw, 1100px)', height: 'min(95vh, 850px)', display: 'flex', flexDirection: 'column', padding: 0, overflow: 'hidden' }}>

        {/* Header */}
        <div className="modal-header grd-modal-header" style={{ padding: '18px 24px', zIndex: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1 }}>
            <div className="avatar" style={{ background: 'var(--tone-info-bg)', color: 'var(--tone-info-text)', border: '1px solid var(--tone-info-border)' }}>
              <Activity size={20} />
            </div>
            <div style={{ flex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ fontSize: '1.12rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, letterSpacing: '-0.01em' }}>
                  Gestión de Caso
                </h2>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '3px', marginBottom: 0, fontWeight: 500 }}>
                  Hab — Cama {bed.id} · {bed.tag || bed.type}
                </p>
              </div>
              {bed.assignedAt && (
                <div style={{
                  padding: '6px 14px', borderRadius: '11px', background: 'var(--tone-info-bg)',
                  color: 'var(--tone-info-text)', fontSize: '0.85rem', fontWeight: 800,
                  border: '1px solid var(--tone-info-border)',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px',
                  fontVariantNumeric: 'tabular-nums'
                }}>
                  <span style={{ fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.05em', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Días de Estada</span>
                  <span style={{ fontSize: '1.35rem', lineHeight: 1 }}>{daysOfStay}</span>
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            className="close-btn"
            onClick={onClose}
            aria-label="Cerrar gestión de caso"
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleConfirm} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
          {/* Modal Body */}
          <div className="modal-body" style={{ flex: 1, overflowY: 'auto', padding: '24px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '24px', alignItems: 'start' }}>

              {/* Left Column (Sidebar) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

                {/* 1. IDENTIFICACIÓN */}
                <div className="glass-panel" style={{ padding: '16px', background: 'var(--surface-card)', zIndex: 40 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '8px' }}>
                    <span style={{ fontSize: '1rem' }}>👤</span>
                    <h4 style={{ margin: 0, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--accent)' }}>Identificación</h4>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                      <div style={{ fontSize: '0.65rem', color: canEditIdentity ? 'var(--tone-warning-text)' : 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px', fontWeight: canEditIdentity ? 700 : 500 }}>
                        Paciente {canEditIdentity && '(Editable)'}
                      </div>
                      {canEditIdentity ? (
                        <input
                          type="text"
                          className="glass-input"
                          style={{ padding: '6px 10px', fontSize: '0.9rem', width: '100%', fontWeight: 700, color: 'var(--text-primary)' }}
                          value={formData.patient}
                          onChange={e => setFormData(prev => ({ ...prev, patient: e.target.value }))}
                        />
                      ) : (
                        <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{formData.patient || bed.patient}</div>
                      )}
                      {(bed.nombreSocial || bed.originalWaitingRequest?.nombreSocial) && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--accent)', fontWeight: 600, marginTop: '2px' }}>
                          <span style={{ fontSize: '0.65rem', opacity: 0.8, textTransform: 'uppercase' }}>Nombre Social: </span>
                          {bed.nombreSocial || bed.originalWaitingRequest?.nombreSocial}
                        </div>
                      )}
                    </div>

                    {/* Fecha y Hora de Ingreso / Acueste (Editable según permisos) */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <div style={{ fontSize: '0.65rem', color: canEditIdentity ? 'var(--tone-warning-text)' : 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px', fontWeight: canEditIdentity ? 700 : 500 }}>
                          📅 Fecha Ingreso {canEditIdentity && '(Editable)'}
                        </div>
                        <input
                          type="date"
                          className="glass-input"
                          style={{ padding: '4px 8px', fontSize: '0.8rem', width: '100%', ...(canEditIdentity ? { color: 'var(--tone-warning-text)', fontWeight: 600, borderColor: 'var(--tone-warning-border)', background: 'var(--tone-warning-bg)' } : {}) }}
                          value={customAssignDate}
                          onChange={e => setCustomAssignDate(e.target.value)}
                          disabled={!canEditIdentity}
                        />
                      </div>
                      <div>
                        <div style={{ fontSize: '0.65rem', color: canEditIdentity ? 'var(--tone-warning-text)' : 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px', fontWeight: canEditIdentity ? 700 : 500 }}>
                          🕐 Hora Ingreso {canEditIdentity && '(Editable)'}
                        </div>
                        <input
                          type="time"
                          className="glass-input"
                          style={{ padding: '4px 8px', fontSize: '0.8rem', width: '100%', ...(canEditIdentity ? { color: 'var(--tone-warning-text)', fontWeight: 600, borderColor: 'var(--tone-warning-border)', background: 'var(--tone-warning-bg)' } : {}) }}
                          value={customAssignTime}
                          onChange={e => setCustomAssignTime(e.target.value)}
                          disabled={!canEditIdentity}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>RUT</div>
                        <input
                          type="text"
                          className="glass-input"
                          style={{ padding: '4px 8px', fontSize: '0.8rem', width: '100%' }}
                          value={formData.rut}
                          onChange={e => setFormData(prev => ({ ...prev, rut: formatRut(e.target.value) }))}
                          disabled={!canEditIdentity}
                        />
                      </div>
                      <div>
                        <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Fecha de Nacimiento</div>
                        <input
                          type="date"
                          className="glass-input"
                          style={{ padding: '4px 8px', fontSize: '0.8rem', width: '100%' }}
                          value={formData.fechaNacimiento}
                          onChange={e => {
                            const val = e.target.value;
                            let computedAge = formData.age;
                            if (val) {
                              const birthDate = new Date(val);
                              const today = new Date();
                              let age = today.getFullYear() - birthDate.getFullYear();
                              const m = today.getMonth() - birthDate.getMonth();
                              if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
                                age--;
                              }
                              computedAge = age >= 0 ? age : 0;
                            }
                            setFormData(prev => ({ ...prev, fechaNacimiento: val, age: computedAge }));
                          }}
                          disabled={!canEditIdentity}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '10px' }}>
                      <div>
                        <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Edad (Calculada)</div>
                        <div style={{ fontWeight: 600, fontSize: '0.8rem', marginTop: '6px' }}>{formatAgeDetailed(formData.fechaNacimiento, formData.age)}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.65rem', color: canEditIdentity ? 'var(--tone-warning-text)' : 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px', fontWeight: canEditIdentity ? 700 : 500 }}>Sexo</div>
                        {canEditIdentity ? (
                          <select
                            className="glass-input"
                            style={{ padding: '4px 8px', fontSize: '0.8rem', width: '100%' }}
                            value={formData.sex}
                            onChange={e => setFormData(prev => ({ ...prev, sex: e.target.value }))}
                          >
                            <option value="Masculino">Masculino</option>
                            <option value="Femenino">Femenino</option>
                            <option value="Otro">Otro</option>
                            <option value="Desconocido">Desconocido</option>
                          </select>
                        ) : (
                          <div style={{ fontWeight: 600, fontSize: '0.8rem', marginTop: '6px' }}>{formData.sex || '—'}</div>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Comuna</div>
                        <input
                          type="text"
                          className="glass-input"
                          style={{ padding: '4px 8px', fontSize: '0.8rem', width: '100%' }}
                          value={formData.comuna}
                          onChange={e => setFormData(prev => ({ ...prev, comuna: e.target.value }))}
                          disabled={!canEditIdentity}
                        />
                      </div>
                      <div>
                        <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Previsión</div>
                        <input
                          type="text"
                          className="glass-input"
                          style={{ padding: '4px 8px', fontSize: '0.8rem', width: '100%' }}
                          value={formData.prevision}
                          onChange={e => setFormData(prev => ({ ...prev, prevision: e.target.value }))}
                          disabled={!canEditIdentity}
                        />
                      </div>
                      <div style={{ gridColumn: 'span 2' }}>
                        <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Diagnóstico Principal Descriptivo (Texto Libre Opcional)</div>
                        <textarea
                          className="glass-input"
                          style={{ padding: '6px 8px', fontSize: '0.8rem', width: '100%', minHeight: '50px', resize: 'vertical', fontFamily: 'inherit' }}
                          value={formData.dxPrincipal || ''}
                          onChange={e => setFormData(prev => ({ ...prev, dxPrincipal: e.target.value }))}
                          disabled={!canEditClinical}
                          placeholder="Descripción clínica del cuadro principal..."
                          rows={2}
                        />
                      </div>
                    </div>

                    <div style={{ marginTop: '12px' }}>
                      <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '4px' }}>Destino (Unidad Requerida) / Serv. Acueste</div>
                      <select
                        className="glass-input"
                        style={{ padding: '6px 10px', fontSize: '0.8rem', width: '100%' }}
                        value={formData.destino}
                        onChange={e => setFormData(prev => ({ ...prev, destino: e.target.value }))}
                        disabled={!canEditClinical}
                      >
                        {['UCI', 'UTI', 'Cuidados Medios', 'GINE/PUERPERIO', 'Neonatología', 'Infantil', 'Básico'].map(d => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* 2. ESPECIALIDAD TRATANTE ACTUAL */}
                <div className="glass-panel" style={{ padding: '16px', background: 'var(--surface-card)', zIndex: 30 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '8px' }}>
                    <span style={{ fontSize: '1rem' }}>🩺</span>
                    <h4 style={{ margin: 0, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--accent)' }}>Especialidad Tratante</h4>
                  </div>
                  <MultiSearchableSelect
                    options={ESPECIALIDADES_TRATANTES.map(e => ({ value: e, label: e }))}
                    value={formData.especialidadTratante}
                    onChange={(val) => setFormData(prev => ({ ...prev, especialidadTratante: val }))}
                    placeholder="Buscar especialidad tratante..."
                    maxSelections={2}
                    disabled={!canEditClinical}
                  />
                </div>

                {/* 3. AISLAMIENTO (PRECAUCIONES) */}
                <div className="glass-panel" style={{ padding: '16px', background: 'var(--surface-card)', zIndex: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '8px' }}>
                    <span style={{ fontSize: '1rem' }}>🛡️</span>
                    <h4 style={{ margin: 0, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--accent)' }}>Aislamiento</h4>
                  </div>
                  <MultiSearchableSelect
                    options={[
                      { value: 'Precaución estándar', label: 'Precaución estándar' },
                      { value: 'Precaución de contacto', label: 'Precaución de contacto' },
                      { value: 'Precaución de gotitas', label: 'Precaución de gotitas' },
                      { value: 'Precaución aérea', label: 'Precaución aérea' },
                      { value: 'Aislamiento protector', label: 'Aislamiento protector' },
                    ]}
                    value={formData.aislamiento}
                    onChange={(val) => setFormData(prev => ({ ...prev, aislamiento: val }))}
                    placeholder="Seleccionar precaución..."
                    disabled={!canEditClinical}
                  />
                </div>

                {/* 3.5 INTERCONSULTAS PENDIENTES */}
                {(() => {
                  const pendingICs = (bed.interconsultas || []).filter(ic => ic.estado === 'pendiente');
                  if (pendingICs.length === 0) return null;
                  return (
                    <div className="glass-panel" style={{ padding: '16px', background: 'var(--tone-violet-bg)', border: '1px solid var(--tone-violet-border)', zIndex: 15 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', borderBottom: '1px solid var(--tone-violet-border)', paddingBottom: '8px' }}>
                        <span style={{ fontSize: '1rem' }}>📋</span>
                        <h4 style={{ margin: 0, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--tone-violet-text)' }}>
                          IC Pendientes ({pendingICs.length})
                        </h4>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {pendingICs.map((ic, i) => (
                          <div key={i} style={{ background: 'var(--surface-card)', padding: '10px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>{ic.especialidadDestino}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginBottom: '2px' }}>
                              <span style={{ color: 'var(--tone-violet-text)', fontWeight: 600 }}>{ic.tipoRequerimiento}</span> {ic.priorizacion ? `· ${ic.priorizacion}` : ''}
                            </div>
                            <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                              Sol: {new Date(ic.solicitadaAt).toLocaleString('es-CL')}
                            </div>
                            <button
                              type="button"
                              onClick={() => setViewingIC({
                                ...ic,
                                patientName: bed.patient,
                                patientRut: bed.rut,
                                edad: formatAgeDetailed(bed.fechaNacimiento, bed.age),
                                cama: `Hab. ${bed.roomId} — Cama ${bed.id}`
                              })}
                              style={{
                                marginTop: '8px',
                                width: '100%',
                                padding: '6px 12px',
                                background: 'var(--tone-violet-bg)',
                                border: '1px solid var(--tone-violet-border)',
                                color: 'var(--tone-violet-text)',
                                borderRadius: '6px',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '4px',
                                transition: 'opacity 0.16s ease'
                              }}
                            >
                              <Eye size={12} /> Ver Interconsulta
                            </button>
                            {canResolveIC && (
                              <div style={{ marginTop: '8px', fontSize: '0.7rem', color: 'var(--tone-warning-text)', fontStyle: 'italic', lineHeight: 1.2 }}>
                                Para resolver o desestimar, diríjase al <b>Panel de Interconsultas</b>.
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* 4. ACCIONES RÁPIDAS (solo las autorizadas para el perfil) */}
                {(canDischargeInpatient || canRequestIC || canTransferBed) && (
                  <div className="glass-panel" style={{ padding: '16px', background: 'var(--surface-card)', zIndex: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '8px' }}>
                      <span style={{ fontSize: '1rem' }}>⚡</span>
                      <h4 style={{ margin: 0, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--accent)' }}>Acciones Rápidas</h4>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {canDischargeInpatient && (
                        <button
                          type="button"
                          className="glass-button"
                          style={{
                            justifyContent: 'space-between',
                            padding: '10px 12px',
                            fontSize: '0.78rem',
                            borderColor: 'var(--tone-violet-border)',
                            background: 'var(--tone-violet-bg)',
                            color: 'var(--tone-violet-text)'
                          }}
                          onClick={() => onDischargeRequest ? onDischargeRequest(bed) : null}
                        >
                          <span>🚪 Dar Alta Médica</span>
                          <span style={{ fontSize: '0.8rem', opacity: 0.85 }}>➔</span>
                        </button>
                      )}

                      {canRequestIC && (
                        <button
                          type="button"
                          className="glass-button"
                          style={{
                            justifyContent: 'space-between',
                            padding: '10px 12px',
                            fontSize: '0.78rem',
                            borderColor: 'var(--tone-info-border)',
                            background: 'var(--tone-info-bg)',
                            color: 'var(--tone-info-text)'
                          }}
                          onClick={() => onRequestIC ? onRequestIC(bed) : null}
                        >
                          <span>📋 Interconsulta</span>
                          <span style={{ fontSize: '0.8rem', opacity: 0.85 }}>+</span>
                        </button>
                      )}

                      {canTransferBed && (
                        <button
                          type="button"
                          className="glass-button"
                          style={{
                            justifyContent: 'space-between',
                            padding: '10px 12px',
                            fontSize: '0.78rem',
                            borderColor: formData.showTransferPanel ? 'var(--accent-border)' : 'var(--border-light)',
                            background: formData.showTransferPanel ? 'var(--accent-dim)' : 'var(--surface-inset)',
                            color: formData.showTransferPanel ? 'var(--accent)' : 'var(--text-primary)'
                          }}
                          onClick={() => setFormData(prev => ({ ...prev, showTransferPanel: !prev.showTransferPanel }))}
                        >
                          <span>🔄 Traslado de Paciente</span>
                          <span style={{ fontSize: '0.8rem', opacity: 0.85 }}>{formData.showTransferPanel ? '▼' : '▲'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

              </div>

              {/* Right Column */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

                {/* A. GESTIÓN CLÍNICA (GRD) */}
                <div className="glass-panel" style={{ padding: '20px', zIndex: 40 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', borderBottom: '1px solid var(--glass-border)', paddingBottom: '10px' }}>
                    <span style={{ fontSize: '1.1rem' }}>📋</span>
                    <h3 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)' }}>Gestión Clínica (GRD)</h3>
                  </div>

                  <div className="form-group" style={{ marginBottom: '16px' }}>
                    <label style={{ fontSize: '0.74rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '6px', display: 'block' }}>
                      Diagnóstico de Ingreso (Hasta 5)
                    </label>
                    <MultiSearchableSelect
                      options={CIE10_OPTIONS}
                      value={formData.diagnosis}
                      onChange={(val) => setFormData(prev => ({ ...prev, diagnosis: val }))}
                      placeholder="Buscar diagnósticos CIE-10..."
                      maxSelections={5}
                      disabled={!canEditClinical}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: '16px' }}>
                    <label style={{ fontSize: '0.74rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '6px', display: 'block' }}>
                      Grupo Diagnóstico (GRD)
                    </label>
                    <SearchableSelect
                      options={GRD_DATA.map(g => ({ value: g.id, label: `${g.id} - ${g.name}` }))}
                      value={formData.grdId}
                      onChange={handleGrdChange}
                      placeholder="Seleccione GRD..."
                      disabled={!canEditClinical}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '20px', alignItems: 'end', marginTop: '16px' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label style={{ fontSize: '0.74rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '6px', display: 'block' }}>
                        Nivel de Severidad
                      </label>
                      <div className="severity-selector" style={{ display: 'flex', gap: '8px' }}>
                        {[1, 2, 3].map(level => {
                          const isSelected = parseInt(formData.severity) === level;
                          return (
                            <button
                              key={level}
                              type="button"
                              className={`severity-btn ${isSelected ? `active s-${level}` : ''}`}
                              style={{
                                flex: 1,
                                padding: '8px 12px',
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                borderRadius: '8px',
                                cursor: (canEditClinical && formData.grdId) ? 'pointer' : 'not-allowed',
                                opacity: (canEditClinical && formData.grdId) ? 1 : 0.5,
                                transition: 'all 0.2s ease'
                              }}
                              onClick={() => canEditClinical && handleSeverityChange(level)}
                              disabled={!canEditClinical || !formData.grdId}
                            >
                              {level === 1 ? 'Menor' : level === 2 ? 'Moderada' : 'Mayor'}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%' }}>
                      {/* Límite Outliers (Most Prominent) */}
                      {limitDays > 0 && (
                        <div className="outlier-warning">
                          🚨 Límite Outliers: {limitDays} días
                        </div>
                      )}

                      {/* Promedio días de estada Hospital de Villarrica (Less Prominent) */}
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: '0.68rem', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '4px', display: 'block', fontWeight: 600 }}>
                          Promedio días de estada Hospital de Villarrica
                        </label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <input
                            type="number"
                            value={formData.projectedDays}
                            onChange={handleChangeDays}
                            className="glass-input"
                            style={{ width: '70px', padding: '5px 8px', textAlign: 'center', fontWeight: 600, color: 'var(--text-primary)' }}
                            min="0"
                            disabled={!canEditClinical}
                          />
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>días (histórico referencial)</span>
                        </div>
                      </div>
                    </div>
                  </div>

                </div>
                {/* fin GRD */}

                {/* B. SECCIÓN OPCIONAL: TRASLADO DE PACIENTE (COLLAPSIBLE) */}
                {canTransferBed && formData.showTransferPanel && (
                  <div className="glass-panel" style={{ padding: '20px', border: '1px solid var(--accent-color)', boxShadow: 'var(--shadow-glow)', zIndex: 30 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
                      <span style={{ fontSize: '1.1rem' }}>🔄</span>
                      <h3 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 700, color: 'var(--accent-color)' }}>Traslado de Cama</h3>
                    </div>

                    <div style={{ display: 'flex', gap: '20px', marginBottom: '16px', borderBottom: '1px solid var(--glass-border)', paddingBottom: '16px' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.85rem', color: formData.transferType === 'libre' ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
                        <input
                          type="radio"
                          name="transferType"
                          value="libre"
                          checked={formData.transferType === 'libre'}
                          onChange={(e) => setFormData(prev => ({ ...prev, transferType: e.target.value, targetBedId: '' }))}
                        />
                        Cama Libre
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.85rem', color: formData.transferType === 'enroque' ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
                        <input
                          type="radio"
                          name="transferType"
                          value="enroque"
                          checked={formData.transferType === 'enroque'}
                          onChange={(e) => setFormData(prev => ({ ...prev, transferType: e.target.value, targetBedId: '' }))}
                        />
                        Coordinado (Enroque)
                      </label>
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '6px', display: 'block' }}>Seleccione Cama de Destino</label>
                      <select
                        name="targetBedId"
                        value={formData.targetBedId}
                        onChange={(e) => setFormData(prev => ({ ...prev, targetBedId: e.target.value }))}
                        className="glass-input"
                        style={{ width: '100%', padding: '10px 12px' }}
                      >
                        <option value="">-- Mantener en cama actual --</option>
                        {allBeds
                          .filter(b => !(b.roomId === bed.roomId && b.id === bed.id) && (formData.transferType === 'libre' ? b.status === 'available' : b.status === 'occupied'))
                          .map(b => (
                            <option key={`${b.roomId}|${b.id}`} value={`${b.roomId}|${b.id}`}>
                              {b.floor ? `${b.floor} - ` : ''}Hab {b.roomId} - Cama {b.id} ({b.tag || b.type}) {formData.transferType === 'enroque' && b.patient ? `- ${b.patient}` : ''}
                            </option>
                          ))}
                      </select>

                      {formData.targetBedId && (
                        (() => {
                          const [tRoomId, tBedId] = formData.targetBedId.split('|');
                          const tBed = allBeds.find(b => String(b.roomId) === tRoomId && String(b.id) === tBedId);
                          const currentTag = bed.tag || bed.type;
                          const targetTag = tBed?.tag || tBed?.type;

                          if (tBed && currentTag !== targetTag) {
                            return (
                              <div style={{ marginTop: '12px', padding: '10px 12px', background: 'var(--tone-warning-bg)', border: '1px solid var(--tone-warning-border)', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--tone-warning-text)', fontSize: '0.8rem', fontWeight: 600 }}>
                                <span style={{ fontSize: '1rem' }}>⚠️</span>
                                Incompatibilidad: {bed.bedTypeRequired || currentTag} vs {targetTag}.
                              </div>
                            );
                          }
                          return null;
                        })()
                      )}
                    </div>
                  </div>
                )}

                {/* C. PROCEDIMIENTOS Y NOVEDADES */}
                <div className="glass-panel" style={{ padding: '20px', zIndex: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', borderBottom: '1px solid var(--glass-border)', paddingBottom: '10px' }}>
                    <span style={{ fontSize: '1.1rem' }}>🏥</span>
                    <h3 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)' }}>Procedimientos y Novedades</h3>
                  </div>

                  {/* Input de Registro (solo perfiles con permiso de evoluciones/procedimientos) */}
                  {canManageProcedures && (
                    <div style={{ display: 'flex', gap: '10px', marginBottom: '16px' }}>
                      <input
                        type="text"
                        className="glass-input"
                        style={{ flex: 1 }}
                        placeholder="Registrar nuevo procedimiento o novedad del estado del paciente..."
                        value={newNovedadText}
                        onChange={e => setNewNovedadText(e.target.value)}
                        disabled={isSavingNovedad}
                        onKeyDown={e => {
                          if (e.key === 'Enter' && !isSavingNovedad) {
                            e.preventDefault();
                            if (e.isComposing || e.keyCode === 229) return;
                            handleAddNovedad();
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="glass-button primary"
                        style={{ padding: '0 16px', fontSize: '0.8rem', opacity: isSavingNovedad ? 0.6 : 1, cursor: isSavingNovedad ? 'not-allowed' : 'pointer' }}
                        onClick={handleAddNovedad}
                        disabled={isSavingNovedad}
                      >
                        {isSavingNovedad ? 'Guardando...' : 'Registrar'}
                      </button>
                    </div>
                  )}

                  {/* Lista de Registros */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '200px', overflowY: 'auto', paddingRight: '4px' }}>
                    {(() => {
                      if (isLoadingProcedures) {
                        return (
                          <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.82rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                            <div className="spinner" style={{ width: '16px', height: '16px', border: '2px solid var(--border-light)', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
                            <span>Cargando novedades del paciente...</span>
                          </div>
                        );
                      }
                      const displayedList = proceduresList;
                      if (displayedList.length === 0) {
                        return (
                          <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                            No hay procedimientos registrados.
                          </div>
                        );
                      }
                      return displayedList.map((nov) => (
                        <div
                          key={nov.id}
                          style={{
                            padding: '10px 12px',
                            background: 'var(--surface-inset)',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '10px',
                            fontSize: '0.8rem'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '6px', fontSize: '0.72rem' }}>
                            <span style={{ fontWeight: 700, color: 'var(--accent)' }}>
                              👤 {nov.usuario || 'Personal Clínico'} ({nov.rol || 'Clínico'})
                            </span>
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '3px' }}>
                              <span style={{ color: 'var(--text-secondary)' }}>🕒 {nov.fecha || (nov.createdAt ? new Date(nov.createdAt).toLocaleString('es-CL') : '')}</span>
                              {canManageNov(nov) && editingNovId !== nov.id && (
                                <div style={{ display: 'flex', gap: '6px', marginTop: '2px' }}>
                                  <button
                                    type="button"
                                    onClick={() => handleStartEdit(nov)}
                                    title="Modificar esta novedad"
                                    style={{
                                      background: 'var(--tone-info-bg)',
                                      color: 'var(--tone-info-text)',
                                      border: '1px solid var(--tone-info-border)',
                                      borderRadius: '5px',
                                      padding: '2px 7px',
                                      fontSize: '0.66rem',
                                      fontWeight: 600,
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '3px',
                                      transition: 'opacity 0.15s ease'
                                    }}
                                  >
                                    <Pencil size={10} /> Modificar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteNov(nov.id)}
                                    title="Eliminar esta novedad"
                                    style={{
                                      background: 'var(--tone-danger-bg)',
                                      color: 'var(--tone-danger-text)',
                                      border: '1px solid var(--tone-danger-border)',
                                      borderRadius: '5px',
                                      padding: '2px 7px',
                                      fontSize: '0.66rem',
                                      fontWeight: 600,
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '3px',
                                      transition: 'opacity 0.15s ease'
                                    }}
                                  >
                                    <Trash2 size={10} /> Eliminar
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>

                          {editingNovId === nov.id ? (
                            <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                              <textarea
                                className="glass-input"
                                value={editingText}
                                onChange={(e) => setEditingText(e.target.value)}
                                style={{
                                  width: '100%',
                                  minHeight: '56px',
                                  fontSize: '0.78rem',
                                  padding: '8px',
                                  resize: 'vertical',
                                  lineHeight: 1.4
                                }}
                                autoFocus
                              />
                              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                                <button
                                  type="button"
                                  className="glass-button"
                                  onClick={handleCancelEdit}
                                  disabled={isSavingEdit}
                                  style={{ padding: '3px 8px', fontSize: '0.7rem' }}
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="button"
                                  className="glass-button primary"
                                  onClick={() => handleSaveEdit(nov.id)}
                                  disabled={isSavingEdit}
                                  style={{ padding: '3px 8px', fontSize: '0.7rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                >
                                  <Save size={11} /> {isSavingEdit ? 'Guardando...' : 'Guardar'}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div style={{ color: 'var(--text-primary)', lineHeight: 1.4, wordBreak: 'break-word' }}>
                              {nov.contenido || nov.procedimiento || nov.note || ''}
                            </div>
                          )}
                        </div>
                      ));
                    })()}
                  </div>
                </div>

                {/* D. TRAZABILIDAD DE MOVIMIENTOS INTERMEDIOS (SAIP / PABELLÓN) Y EVOLUCIÓN DEL CASO */}
                {(() => {
                  const movs = Array.isArray(bed.movimientosIntermedios) && bed.movimientosIntermedios.length > 0
                    ? bed.movimientosIntermedios
                    : (Array.isArray(bed.originalWaitingRequest?.movimientosIntermedios) ? bed.originalWaitingRequest.movimientosIntermedios : []);
                  const interNotes = Array.isArray(bed.notasIntermedias) && bed.notasIntermedias.length > 0
                    ? bed.notasIntermedias
                    : (Array.isArray(bed.originalWaitingRequest?.notasIntermedias) ? bed.originalWaitingRequest.notasIntermedias : []);
                  const evs = Array.isArray(bed.evolutions) && bed.evolutions.length > 0
                    ? bed.evolutions
                    : (Array.isArray(bed.originalWaitingRequest?.evolutions) ? bed.originalWaitingRequest.evolutions : []);

                  const fmtIso = (iso) => {
                    if (!iso) return '—';
                    const d = new Date(iso);
                    return isNaN(d.getTime()) ? String(iso) : d.toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
                  };

                  return (
                    <div className="glass-panel" style={{ padding: '20px', zIndex: 15, borderColor: movs.length > 0 || interNotes.length > 0 ? 'var(--tone-violet-border)' : undefined }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '14px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '10px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontSize: '1.1rem' }}>🔄</span>
                          <h3 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 700, color: 'var(--tone-violet-text)' }}>
                            Trazabilidad de Movimientos Intermedios y Evolución del Caso
                          </h3>
                        </div>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          {movs.length > 0 && (
                            <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: 'var(--tone-violet-bg)', color: 'var(--tone-violet-text)', border: '1px solid var(--tone-violet-border)' }}>
                              {movs.length} {movs.length === 1 ? 'paso SAIP/Pabellón' : 'pasos SAIP/Pabellón'}
                            </span>
                          )}
                          {interNotes.length > 0 && (
                            <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: 'var(--tone-info-bg)', color: 'var(--tone-info-text)', border: '1px solid var(--tone-info-border)' }}>
                              {interNotes.length} {interNotes.length === 1 ? 'anotación previa' : 'anotaciones previas'}
                            </span>
                          )}
                        </div>
                      </div>

                      {movs.length === 0 && interNotes.length === 0 && evs.length === 0 ? (
                        <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                          Sin movimientos intermedios ni evoluciones previas registradas para este caso.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '260px', overflowY: 'auto', paddingRight: '4px' }}>
                          {/* 1. Movimientos por SAIP / Pabellón-Recuperación */}
                          {movs.length > 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                              <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--tone-violet-text)' }}>
                                Pasos por Unidades Intermedias (No DEIS)
                              </div>
                              {movs.map((m, idx) => {
                                const isSaip = m.sector === 'SAIP';
                                return (
                                  <div
                                    key={m.id || idx}
                                    style={{
                                      padding: '9px 12px',
                                      borderRadius: '10px',
                                      background: isSaip ? 'var(--tone-violet-bg)' : 'var(--tone-warning-bg)',
                                      border: `1px solid ${isSaip ? 'var(--tone-violet-border)' : 'var(--tone-warning-border)'}`,
                                      fontSize: '0.76rem',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: '3px'
                                    }}
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                      <strong style={{ color: isSaip ? 'var(--tone-violet-text)' : 'var(--tone-warning-text)' }}>
                                        {isSaip ? '🩺' : '🏥'} {m.unitLabel || m.unitId} ({m.sector})
                                      </strong>
                                      <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                                        Permanencia: {formatMonitoringDuration(m.enteredAt, m.exitedAt)}
                                      </span>
                                    </div>
                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                                      Ingreso: <strong style={{ color: 'var(--text-primary)' }}>{fmtIso(m.enteredAt)}</strong>
                                      {m.exitedAt ? (
                                        <> · Salida: <strong style={{ color: 'var(--tone-success-text)' }}>{fmtIso(m.exitedAt)}</strong></>
                                      ) : (
                                        <> · <strong style={{ color: isSaip ? 'var(--tone-violet-text)' : 'var(--tone-warning-text)' }}>En curso (conserva cama DEIS)</strong></>
                                      )}
                                    </div>
                                    {m.exitReason && (
                                      <div style={{ fontSize: '0.72rem', color: 'var(--tone-info-text)' }}>
                                        Motivo / Destino: <strong>{m.exitReason}</strong>
                                      </div>
                                    )}
                                    {m.observaciones && (
                                      <div style={{ fontSize: '0.72rem', color: 'var(--text-primary)' }}>Obs: {m.observaciones}</div>
                                    )}
                                    {m.user && (
                                      <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>Registrado por: {m.user}</div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* 2. Bitácora de Anotaciones Clínicas en Espera Intermedia */}
                          {interNotes.length > 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                              <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--tone-info-text)' }}>
                                Anotaciones Clínicas en Espera Intermedia
                              </div>
                              {interNotes.map((n, idx) => (
                                <div
                                  key={n.id || idx}
                                  style={{
                                    padding: '8px 11px',
                                    borderRadius: '9px',
                                    background: 'var(--tone-info-bg)',
                                    border: '1px solid var(--tone-info-border)',
                                    fontSize: '0.76rem'
                                  }}
                                >
                                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', marginBottom: '3px', fontSize: '0.7rem' }}>
                                    <span style={{ fontWeight: 700, color: 'var(--tone-info-text)' }}>
                                      👤 {n.usuario} ({n.rol || 'Clínico'}) · {n.unidad || n.sector}
                                    </span>
                                    <span style={{ color: 'var(--text-secondary)' }}>🕒 {n.fecha}</span>
                                  </div>
                                  <div style={{ color: 'var(--text-primary)', lineHeight: 1.4 }}>{n.contenido}</div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* 3. Línea de tiempo de Evoluciones e Hitos del Caso */}
                          {evs.length > 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                              <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-secondary)' }}>
                                Historial de Hitos y Evoluciones del Caso ({evs.length})
                              </div>
                              {evs.map((ev, idx) => (
                                <div
                                  key={ev.id || idx}
                                  style={{
                                    padding: '7px 10px',
                                    borderRadius: '8px',
                                    background: 'var(--surface-inset)',
                                    border: '1px solid var(--border-subtle)',
                                    fontSize: '0.75rem'
                                  }}
                                >
                                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', marginBottom: '2px', fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                                    <strong style={{ color: 'var(--accent)' }}>{ev.user || 'Sistema'}</strong>
                                    <span>{ev.timestamp || ''}</span>
                                  </div>
                                  <div style={{ color: 'var(--text-primary)', lineHeight: 1.38 }}>{ev.note}</div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

              </div>

            </div>
          </div>

          {/* Modal Actions */}
          <div className="modal-actions" style={{ background: 'var(--surface-modal-header)', borderTop: '1px solid var(--border-subtle)', padding: '16px 24px', display: 'flex', justifyContent: 'flex-end', gap: '12px', margin: 0 }}>
            <button type="button" className="glass-button" onClick={onClose} disabled={isSaving} style={{ opacity: isSaving ? 0.5 : 1 }}>
              {canSaveCase ? 'Cancelar' : 'Cerrar'}
            </button>
            {canSaveCase && (
              <button type="submit" className="glass-button primary" disabled={isSaving} style={{ opacity: isSaving ? 0.6 : 1, cursor: isSaving ? 'not-allowed' : 'pointer' }}>
                <Save size={18} /> {isSaving ? 'Guardando...' : 'Guardar Cambios'}
              </button>
            )}
          </div>

        </form>

      </div>
      {viewingIC && (
        <ViewInterconsultaModal
          ic={viewingIC}
          onClose={() => setViewingIC(null)}
        />
      )}
    </div>
  );
}
