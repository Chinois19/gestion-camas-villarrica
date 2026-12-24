import { useState, useMemo } from 'react';
import {
  ShieldAlert, Clock, User, LogOut, ArrowRightLeft,
  FileText, CheckCircle2, Info, X, Plus, Trash2, BedDouble, RotateCcw
} from 'lucide-react';
import { toast } from 'sonner';
import DischargeModal from './DischargeModal';
import {
  INTERMEDIATE_SECTORS,
  INTERMEDIATE_ACTIONS,
  normalizePostDischargeUnits,
  extractAvailableDeisBeds,
  findBedInBedsData,
  formatMonitoringDuration
} from '../utils/postDischargeService';
import { getPermissions } from '../utils/permissions';

const formatDateTime = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-CL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

export default function PostDischargePanel({
  units = [],
  bedsData = {},
  waitingList = [],
  onAddNote,
  onDeleteNote,
  onMoveUnit,
  onReturnToUrgencia,
  onReturnToBed,
  onRequestAssignDeisBed,
  onConfirmEgresoWaiting,
  onConfirmAltaInpatient,
  user
}) {
  const normalizedUnits = useMemo(() => normalizePostDischargeUnits(units), [units]);
  const saipUnits = useMemo(() => normalizedUnits.filter(u => u.sector === INTERMEDIATE_SECTORS.SAIP), [normalizedUnits]);
  const recUnits = useMemo(() => normalizedUnits.filter(u => u.sector === INTERMEDIATE_SECTORS.PABELLON), [normalizedUnits]);
  const availableIntermediateUnits = useMemo(() => normalizedUnits.filter(u => u.status === 'available'), [normalizedUnits]);

  const perms = getPermissions(user);
  const isSuperAdmin = perms.manage_users_roles;
  const canSeeClinical = perms.view_bed_clinical_card;
  const canNoteIntermediate = perms.note_intermediate_log;
  const getAllowedActionsForUnit = (unit) => {
    if (!unit) return [];
    if (isInpatientUnit(unit)) {
      const opts = [];
      if (perms.return_from_intermediate) {
        opts.push({
          id: INTERMEDIATE_ACTIONS.RETURN_BED,
          label: `Retorno a Cama DEIS (Hab ${unit.patient.bedRef.roomId} — Cama ${unit.patient.bedRef.bedId})`,
          icon: <RotateCcw size={14} />,
          tone: 'info'
        });
      }
      if (perms.move_inpatient_to_intermediate) {
        opts.push({
          id: INTERMEDIATE_ACTIONS.CHANGE_UNIT,
          label: 'Cambio de Unidad Intermedia',
          icon: <ArrowRightLeft size={14} />,
          tone: 'violet'
        });
      }
      if (perms.discharge_inpatient) {
        opts.push({
          id: INTERMEDIATE_ACTIONS.ALTA_DEIS,
          label: 'Alta Médica (Cama DEIS)',
          icon: <LogOut size={14} />,
          tone: 'warning'
        });
      }
      return opts;
    }
    const opts = [];
    if (perms.return_from_intermediate) {
      opts.push({
        id: INTERMEDIATE_ACTIONS.RETURN_URGENCIA,
        label: 'Retorno a Espera en Urgencia',
        icon: <RotateCcw size={14} />,
        tone: 'info'
      });
    }
    if (perms.assign_bed_deis) {
      opts.push({
        id: INTERMEDIATE_ACTIONS.ASSIGN_DEIS,
        label: 'Acueste en Cama DEIS',
        icon: <BedDouble size={14} />,
        tone: 'success'
      });
    }
    if (perms.discharge_waiting_list) {
      opts.push({
        id: INTERMEDIATE_ACTIONS.EGRESO_WAITING,
        label: 'Egreso de Lista de Espera',
        icon: <LogOut size={14} />,
        tone: 'warning'
      });
    }
    if (perms.move_waiting_to_intermediate) {
      opts.push({
        id: INTERMEDIATE_ACTIONS.CHANGE_UNIT,
        label: 'Cambio de Unidad Intermedia',
        icon: <ArrowRightLeft size={14} />,
        tone: 'violet'
      });
    }
    return opts;
  };

  // Modal de gestión de movimiento/salida (4 opciones exactas, sin "Otro")
  const [managingUnit, setManagingUnit] = useState(null);
  const [selectedAction, setSelectedAction] = useState(INTERMEDIATE_ACTIONS.RETURN_URGENCIA);
  const [selectedDeisBedKey, setSelectedDeisBedKey] = useState('');
  const [selectedTargetUnitId, setSelectedTargetUnitId] = useState('');
  const [actionObservation, setActionObservation] = useState('');
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);

  // Modal completo de Egreso de Lista de Espera (reutiliza exactamente DischargeModal con todas las causales)
  const [egresoModalUnit, setEgresoModalUnit] = useState(null);

  // Modal de Bitácora Acumulativa de Anotaciones / Registros Clínicos
  const [notesUnitId, setNotesUnitId] = useState(null);
  const [newNoteText, setNewNoteText] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);

  const saipOccupied = saipUnits.filter(u => u.status === 'occupied').length;
  const recOccupied = recUnits.filter(u => u.status === 'occupied').length;

  const isInpatientUnit = (unit) => Boolean(unit?.patient?.origenTipo === 'inpatient' && unit?.patient?.bedRef);

  const findInpatientBedForUnit = (unit) => {
    if (!isInpatientUnit(unit)) return null;
    const ref = unit.patient.bedRef;
    const found = findBedInBedsData(bedsData, ref.roomId, ref.bedId);
    if (found?.bed) {
      return { ...found.bed, roomId: String(ref.roomId), floor: found.floor, sector: found.sector };
    }
    return {
      id: ref.bedId,
      roomId: String(ref.roomId),
      tag: ref.bedType || '',
      type: ref.bedType || '',
      patient: unit.patient.nombre,
      rut: unit.patient.rut || '—',
      age: unit.patient.edad || '—',
      sex: unit.patient.sexo || '—',
      diagnosis: unit.patient.diagnostico || '',
      dxPrincipal: unit.patient.dxPrincipal || '',
      assignedAt: unit.patient.assignedAt || unit.patient.fechaIngresoPostAlta,
      ubicacionIntermedia: {
        sector: unit.sector,
        unitId: unit.id,
        unitLabel: unit.label,
        enteredAt: unit.patient.fechaIngresoPostAlta
      },
      notasIntermedias: Array.isArray(unit.patient.notasIntermedias) ? unit.patient.notasIntermedias : []
    };
  };

  const findWaitingPatientForUnit = (unit) => {
    if (!unit?.patient) return null;
    const waitId = unit.patient.waitingPatientId;
    if (waitId) {
      const byId = waitingList.find(p => String(p.id) === String(waitId));
      if (byId) return byId;
    }
    const cleanRut = String(unit.patient.rut || '').replace(/[^0-9kK]/g, '').toLowerCase();
    if (cleanRut) {
      const byRut = waitingList.find(p => String(p.rut || '').replace(/[^0-9kK]/g, '').toLowerCase() === cleanRut);
      if (byRut) return byRut;
    }
    return {
      id: waitId || `wait_${unit.id}`,
      name: unit.patient.nombre,
      patient: unit.patient.nombre,
      rut: unit.patient.rut || '—',
      age: unit.patient.edad || '—',
      sexo: unit.patient.sexo || '—',
      origin: unit.patient.origenAlta || 'Lista de Espera',
      bedTypeRequired: unit.patient.bedTypeRequired || 'Cuidados Medios',
      diagnosis: unit.patient.diagnostico || '',
      dxPrincipal: unit.patient.dxPrincipal || '',
      requestedAt: unit.patient.requestedAt || unit.patient.fechaIngresoPostAlta,
      ubicacionIntermedia: {
        sector: unit.sector,
        unitId: unit.id,
        unitLabel: unit.label,
        enteredAt: unit.patient.fechaIngresoPostAlta
      },
      notasIntermedias: Array.isArray(unit.patient.notasIntermedias) ? unit.patient.notasIntermedias : []
    };
  };

  const getUnitNotes = (unit) => {
    const sourceEntity = isInpatientUnit(unit) ? findInpatientBedForUnit(unit) : findWaitingPatientForUnit(unit);
    const fromSource = Array.isArray(sourceEntity?.notasIntermedias) ? sourceEntity.notasIntermedias : [];
    const fromUnit = Array.isArray(unit?.patient?.notasIntermedias) ? unit.patient.notasIntermedias : [];
    const map = new Map();
    [...fromUnit, ...fromSource].forEach(n => {
      if (n?.id) map.set(n.id, n);
    });
    return Array.from(map.values()).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  };

  const availableDeisBedsForManaged = useMemo(() => {
    if (!managingUnit?.patient) return [];
    return extractAvailableDeisBeds(bedsData, managingUnit.patient.bedTypeRequired || '');
  }, [bedsData, managingUnit]);

  const availableUnitsForMove = useMemo(() => {
    if (!managingUnit) return [];
    return availableIntermediateUnits.filter(u => u.id !== managingUnit.id);
  }, [availableIntermediateUnits, managingUnit]);

  const handleOpenManage = (unit) => {
    const allowed = getAllowedActionsForUnit(unit);
    if (allowed.length === 0) return;
    setManagingUnit(unit);
    setSelectedAction(allowed[0].id);
    setActionObservation('');
    const beds = extractAvailableDeisBeds(bedsData, unit.patient?.bedTypeRequired || '');
    setSelectedDeisBedKey(beds[0]?.key || '');
    const freeUnits = availableIntermediateUnits.filter(u => u.id !== unit.id);
    setSelectedTargetUnitId(freeUnits[0]?.id || '');
  };

  const handleConfirmManageAction = async (e) => {
    e.preventDefault();
    if (!managingUnit) return;

    const inpatientMode = isInpatientUnit(managingUnit);
    const waitingPatient = inpatientMode ? null : findWaitingPatientForUnit(managingUnit);

    if (selectedAction === INTERMEDIATE_ACTIONS.EGRESO_WAITING || selectedAction === INTERMEDIATE_ACTIONS.ALTA_DEIS) {
      // Abrir el formulario completo de Egreso / Alta Médica con todas las 7 causales
      const unitCopy = managingUnit;
      setManagingUnit(null);
      setEgresoModalUnit(unitCopy);
      return;
    }

    if (selectedAction === INTERMEDIATE_ACTIONS.ASSIGN_DEIS) {
      const chosenBed = availableDeisBedsForManaged.find(b => b.key === selectedDeisBedKey);
      if (!chosenBed) {
        toast.warning('Seleccione una cama DEIS disponible.');
        return;
      }
      if (onRequestAssignDeisBed && waitingPatient) {
        setManagingUnit(null);
        onRequestAssignDeisBed(waitingPatient, chosenBed, actionObservation.trim());
      }
      return;
    }

    if (selectedAction === INTERMEDIATE_ACTIONS.CHANGE_UNIT) {
      if (!selectedTargetUnitId) {
        toast.warning('No hay otra unidad intermedia disponible en este momento.');
        return;
      }
      setIsSubmittingAction(true);
      try {
        await onMoveUnit(managingUnit.id, selectedTargetUnitId, actionObservation.trim());
        const target = normalizedUnits.find(u => u.id === selectedTargetUnitId);
        toast.success(`Paciente reubicado a ${target?.label || selectedTargetUnitId} con trazabilidad registrada.`);
        setManagingUnit(null);
      } catch (err) {
        console.error('[PostDischargePanel] Error cambiando unidad intermedia:', err);
        toast.error('No se pudo cambiar de unidad intermedia.');
      } finally {
        setIsSubmittingAction(false);
      }
      return;
    }

    // Retorno a Cama DEIS (paciente hospitalizado)
    if (selectedAction === INTERMEDIATE_ACTIONS.RETURN_BED && inpatientMode) {
      const bedRef = managingUnit.patient.bedRef;
      const returnHandler = onReturnToBed || onReturnToUrgencia;
      setIsSubmittingAction(true);
      try {
        await returnHandler(managingUnit.id, {
          destinoRetiro: `Retorno a Cama DEIS (Hab ${bedRef.roomId} — Cama ${bedRef.bedId})`,
          observacionesSalida: actionObservation.trim(),
          registradoPor: user?.name || user?.username || 'Usuario'
        });
        toast.success(`${managingUnit.patient?.nombre || 'Paciente'} retornó a su Cama DEIS (Hab ${bedRef.roomId} — Cama ${bedRef.bedId}). Cupo ${managingUnit.label} liberado.`);
        setManagingUnit(null);
      } catch (err) {
        console.error('[PostDischargePanel] Error en retorno a Cama DEIS:', err);
        toast.error('No se pudo completar el retorno a la cama DEIS.');
      } finally {
        setIsSubmittingAction(false);
      }
      return;
    }

    // Retorno a Espera en Urgencia (paciente en lista de espera)
    setIsSubmittingAction(true);
    try {
      await onReturnToUrgencia(managingUnit.id, {
        destinoRetiro: INTERMEDIATE_ACTIONS.RETURN_URGENCIA,
        observacionesSalida: actionObservation.trim(),
        registradoPor: user?.name || user?.username || 'Usuario'
      });
      toast.success(`${managingUnit.patient?.nombre || 'Paciente'} retornó a espera estándar en Urgencia. Cupo ${managingUnit.label} liberado.`);
      setManagingUnit(null);
    } catch (err) {
      console.error('[PostDischargePanel] Error en retorno a Urgencia:', err);
      toast.error('No se pudo completar el retorno a espera en Urgencia.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const activeNotesUnit = useMemo(
    () => (notesUnitId ? normalizedUnits.find(u => u.id === notesUnitId) || null : null),
    [notesUnitId, normalizedUnits]
  );

  const handleSaveNewNote = async (e) => {
    e.preventDefault();
    const text = newNoteText.trim();
    if (!text || !activeNotesUnit || !onAddNote) return;
    setIsSavingNote(true);
    try {
      const targetEntity = isInpatientUnit(activeNotesUnit)
        ? findInpatientBedForUnit(activeNotesUnit)
        : findWaitingPatientForUnit(activeNotesUnit);
      await onAddNote(targetEntity, text, activeNotesUnit);
      setNewNoteText('');
      toast.success(`Anotación registrada en ${activeNotesUnit.label}`);
    } catch (err) {
      console.error('[PostDischargePanel] Error guardando anotación:', err);
      toast.error('No se pudo registrar la anotación clínica.');
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleDeleteNoteItem = async (noteId) => {
    if (!activeNotesUnit || !onDeleteNote) return;
    if (!window.confirm('¿Eliminar esta anotación propia del historial?')) return;
    const targetEntity = isInpatientUnit(activeNotesUnit)
      ? findInpatientBedForUnit(activeNotesUnit)
      : findWaitingPatientForUnit(activeNotesUnit);
    await onDeleteNote(targetEntity, noteId, activeNotesUnit);
    toast.success('Anotación eliminada');
  };

  const renderUnitCard = (unit, accentColor, accentBg, accentBorder) => {
    const isOccupied = unit.status === 'occupied' && unit.patient;
    const p = unit.patient || {};
    const notes = isOccupied ? getUnitNotes(unit) : [];
    const latestNote = notes[0] || null;

    return (
      <div
        key={unit.id}
        className="glass-panel"
        style={{
          padding: '16px',
          borderRadius: '14px',
          border: `1px solid ${isOccupied ? accentBorder : 'var(--border-subtle)'}`,
          background: isOccupied ? accentBg : 'var(--surface-card)',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          minHeight: '245px'
        }}
      >
        {/* Cabecera del cupo */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{
              fontWeight: 800,
              fontSize: '0.95rem',
              color: isOccupied ? accentColor : 'var(--text-primary)'
            }}>
              {unit.label}
            </span>
            <span style={{
              fontSize: '0.65rem',
              fontWeight: 700,
              padding: '2px 7px',
              borderRadius: '999px',
              background: isOccupied ? 'var(--tone-warning-bg)' : 'var(--tone-success-bg)',
              color: isOccupied ? 'var(--tone-warning-text)' : 'var(--tone-success-text)',
              border: `1px solid ${isOccupied ? 'var(--tone-warning-border)' : 'var(--tone-success-border)'}`
            }}>
              {isOccupied ? 'En Monitoreo' : 'Disponible'}
            </span>
          </div>
          <span style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
            Piso 2 · No DEIS
          </span>
        </div>

        {isOccupied ? (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {isInpatientUnit(unit) ? (
                <div style={{
                  alignSelf: 'flex-start',
                  fontSize: '0.66rem',
                  fontWeight: 800,
                  padding: '2px 8px',
                  borderRadius: '999px',
                  background: 'var(--tone-info-bg)',
                  color: 'var(--tone-info-text)',
                  border: '1px solid var(--tone-info-border)',
                  marginBottom: '2px'
                }}>
                  🛏️ Conserva Cama DEIS: Hab {p.bedRef.roomId} — Cama {p.bedRef.bedId}
                </div>
              ) : (
                <div style={{
                  alignSelf: 'flex-start',
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: '999px',
                  background: 'var(--tone-neutral-bg)',
                  color: 'var(--tone-neutral-text)',
                  border: '1px solid var(--tone-neutral-border)',
                  marginBottom: '2px'
                }}>
                  ⏳ Lista de Espera (Sin cama DEIS)
                </div>
              )}
              <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <User size={14} color={accentColor} />
                <span>{p.nombre || 'Paciente'}</span>
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                <span><strong>RUT:</strong> {p.rut || '—'}</span>
                <span><strong>Edad:</strong> {p.edad || '—'}</span>
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                {isInpatientUnit(unit) ? (
                  <>
                    <strong>Cama DEIS Reservada:</strong>{' '}
                    <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{p.origenAlta || `Hab ${p.bedRef.roomId} — Cama ${p.bedRef.bedId}`}</span>
                  </>
                ) : (
                  <>
                    <strong>Servicio Solicitante:</strong>{' '}
                    <span style={{ color: 'var(--text-primary)' }}>{p.origenAlta || '—'}</span>
                    {p.bedTypeRequired && (
                      <span> · <strong>Req:</strong> <span style={{ color: 'var(--text-primary)' }}>{p.bedTypeRequired}</span></span>
                    )}
                  </>
                )}
              </div>
              <div style={{ fontSize: '0.74rem', color: accentColor, fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px', marginTop: '2px' }}>
                <Clock size={12} />
                <span>En sala: {formatDateTime(p.fechaIngresoPostAlta)} ({formatMonitoringDuration(p.fechaIngresoPostAlta)})</span>
              </div>
              {isInpatientUnit(unit) ? (
                p.assignedAt && (
                  <div style={{ fontSize: '0.72rem', color: 'var(--tone-info-text)', fontWeight: 600 }}>
                    Estadía DEIS activa: {Math.max(1, Math.ceil((new Date() - new Date(p.assignedAt)) / (1000 * 60 * 60 * 24)))} días (continua)
                  </div>
                )
              ) : (
                p.requestedAt && (
                  <div style={{ fontSize: '0.72rem', color: 'var(--tone-info-text)', fontWeight: 600 }}>
                    Espera oficial cama DEIS: {formatMonitoringDuration(p.requestedAt)} (continua)
                  </div>
                )
              )}
              {canSeeClinical && (p.dxPrincipal || p.diagnostico) && (
                <div style={{
                  fontSize: '0.74rem',
                  color: 'var(--text-secondary)',
                  background: 'var(--surface-inset)',
                  border: '1px solid var(--border-subtle)',
                  padding: '6px 8px',
                  borderRadius: '8px',
                  marginTop: '4px',
                  lineHeight: 1.35
                }}>
                  <strong style={{ color: 'var(--text-primary)' }}>Dx:</strong> {p.dxPrincipal || p.diagnostico}
                </div>
              )}
              {canSeeClinical && (latestNote ? (
                <div style={{
                  fontSize: '0.72rem',
                  color: 'var(--text-secondary)',
                  borderLeft: `2px solid ${accentColor}`,
                  paddingLeft: '8px',
                  marginTop: '4px',
                  lineHeight: 1.35
                }}>
                  <div style={{ fontSize: '0.66rem', color: 'var(--tone-info-text)', fontWeight: 700 }}>
                    {latestNote.usuario} · {latestNote.fecha}
                  </div>
                  <div style={{ color: 'var(--text-primary)' }}>{latestNote.contenido}</div>
                </div>
              ) : (p.notasEnfermeria || p.observaciones) ? (
                <div style={{
                  fontSize: '0.72rem',
                  color: 'var(--text-primary)',
                  borderLeft: `2px solid ${accentColor}`,
                  paddingLeft: '8px',
                  marginTop: '4px',
                  lineHeight: 1.35
                }}>
                  {p.notasEnfermeria || p.observaciones}
                </div>
              ) : null)}
            </div>

            {(() => {
              const allowedActions = getAllowedActionsForUnit(unit);
              if (!canNoteIntermediate && allowedActions.length === 0) return null;
              return (
                <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '6px', paddingTop: '8px', borderTop: '1px solid var(--border-subtle)' }}>
                  {canNoteIntermediate && (
                    <button
                      type="button"
                      className="glass-button"
                      style={{ width: '100%', fontSize: '0.74rem', padding: '6px 10px', justifyContent: 'center' }}
                      onClick={() => { setNotesUnitId(unit.id); setNewNoteText(''); }}
                    >
                      <FileText size={13} /> Bitácora / Anotaciones ({notes.length})
                    </button>
                  )}
                  {allowedActions.length > 0 && (
                    <button
                      type="button"
                      className="glass-button primary"
                      style={{
                        width: '100%',
                        fontSize: '0.76rem',
                        padding: '7px 10px',
                        justifyContent: 'center'
                      }}
                      onClick={() => handleOpenManage(unit)}
                    >
                      <ArrowRightLeft size={13} /> Gestionar Movimiento / Salida
                    </button>
                  )}
                </div>
              );
            })()}
          </>
        ) : (
          <div style={{
            margin: 'auto 0',
            textAlign: 'center',
            color: 'var(--text-secondary)',
            padding: '16px 8px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '6px'
          }}>
            <CheckCircle2 size={24} color="var(--tone-success-text)" style={{ opacity: 0.7 }} />
            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>Cupo libre</div>
            <div style={{ fontSize: '0.72rem', lineHeight: 1.4, maxWidth: '235px' }}>
              Se asigna desde <strong>Lista de Espera → Mov. / Egreso</strong> o desde <strong>Cama DEIS → Mov. / Alta</strong> conservando la espera oficial o cama de origen.
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ padding: '20px 24px', maxWidth: '1400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Cabecera Institucional No DEIS */}
      <div
        className="glass-panel"
        style={{
          padding: '18px 22px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '14px',
              background: 'var(--tone-violet-bg)',
              border: '1px solid var(--tone-violet-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--tone-violet-text)',
              flexShrink: 0
            }}
          >
            <ShieldAlert size={24} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Piso 2 — SAIP y Pabellón / Recuperación
              </h2>
              <span style={{
                background: 'var(--tone-warning-bg)',
                color: 'var(--tone-warning-text)',
                border: '1px solid var(--tone-warning-border)',
                padding: '3px 10px',
                borderRadius: '999px',
                fontSize: '0.7rem',
                fontWeight: 800,
                letterSpacing: '0.04em'
              }}>
                NO DEIS · ESPERA INTERMEDIA Y DERIVACIÓN TEMPORAL
              </span>
            </div>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Unidades intermedias de Piso 2 para pacientes en espera de cama DEIS o hospitalizados que conservan su cama DEIS y días de estadía mientras permanecen en SAIP o Pabellón/Recuperación.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{
            padding: '8px 14px',
            borderRadius: '10px',
            background: 'var(--tone-violet-bg)',
            border: '1px solid var(--tone-violet-border)',
            fontSize: '0.82rem',
            fontWeight: 700,
            color: 'var(--tone-violet-text)',
            fontVariantNumeric: 'tabular-nums'
          }}>
            SAIP: {saipOccupied} / 4 ocupados
          </div>
          <div style={{
            padding: '8px 14px',
            borderRadius: '10px',
            background: 'var(--tone-warning-bg)',
            border: '1px solid var(--tone-warning-border)',
            fontSize: '0.82rem',
            fontWeight: 700,
            color: 'var(--tone-warning-text)',
            fontVariantNumeric: 'tabular-nums'
          }}>
            Pabellón / Rec.: {recOccupied} / 4 ocupados
          </div>
        </div>
      </div>

      {/* Aviso normativo */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        padding: '10px 14px',
        borderRadius: '10px',
        background: 'var(--tone-info-bg)',
        border: '1px solid var(--tone-info-border)',
        fontSize: '0.78rem',
        color: 'var(--text-secondary)'
      }}>
        <Info size={16} color="var(--tone-info-text)" style={{ flexShrink: 0 }} />
        <span>
          <strong style={{ color: 'var(--text-primary)' }}>Trazabilidad completa y aislamiento DEIS:</strong> Estos 8 cupos operan fuera del dotacional de <strong style={{ color: 'var(--text-primary)' }}>125 camas DEIS</strong>. Cada anotación clínica y movimiento queda registrado con fecha, hora y usuario en el historial del caso y en <em>Estadísticas → Resumen SAIP / Pabellón-Rec. (No DEIS)</em>.
        </span>
      </div>

      {/* Bloque SAIP */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--tone-violet-text)' }}>
          🩺 Sector SAIP — Servicio de Atención Integral del Parto (4 Unidades)
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
          {saipUnits.map(unit =>
            renderUnitCard(unit, 'var(--tone-violet-text)', 'var(--tone-violet-bg)', 'var(--tone-violet-border)')
          )}
        </div>
      </section>

      {/* Bloque Pabellón / Recuperación */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--tone-warning-text)' }}>
          🏥 Sector Pabellón / Recuperación — Piso 2 (4 Unidades)
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
          {recUnits.map(unit =>
            renderUnitCard(unit, 'var(--tone-warning-text)', 'var(--tone-warning-bg)', 'var(--tone-warning-border)')
          )}
        </div>
      </section>

      {/* Modal: Gestionar Movimiento / Salida (4 opciones reales, sin "Otro") */}
      {managingUnit && (
        <div className="modal-overlay" style={{ zIndex: 4000 }} onClick={(e) => e.target === e.currentTarget && !isSubmittingAction && setManagingUnit(null)}>
          <div className="modal-content glass-panel" style={{ maxWidth: '540px', padding: 0 }}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>Gestionar Movimiento / Salida ({managingUnit.label})</h3>
                <p style={{ margin: '2px 0 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  Todo movimiento conserva la trazabilidad completa del caso sin alterar las 125 camas DEIS
                </p>
              </div>
              <button className="close-btn" onClick={() => setManagingUnit(null)} disabled={isSubmittingAction}><X size={18} /></button>
            </div>
            <form onSubmit={handleConfirmManageAction} className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ background: 'var(--surface-card)', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border-subtle)', fontSize: '0.84rem' }}>
                <div><strong>Paciente:</strong> {managingUnit.patient?.nombre}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  RUT: {managingUnit.patient?.rut || '—'} ·{' '}
                  {isInpatientUnit(managingUnit)
                    ? <>Cama DEIS reservada: <strong style={{ color: 'var(--tone-info-text)' }}>Hab {managingUnit.patient.bedRef.roomId} — Cama {managingUnit.patient.bedRef.bedId}</strong></>
                    : <>Req: {managingUnit.patient?.bedTypeRequired || '—'}</>}{' '}
                  · Permanencia en sala: {formatMonitoringDuration(managingUnit.patient?.fechaIngresoPostAlta)}
                </div>
              </div>

              <div className="form-group">
                <label>Seleccione Acción / Movimiento *</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '4px' }}>
                  {getAllowedActionsForUnit(managingUnit).map(opt => {
                    const active = selectedAction === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedAction(opt.id)}
                        style={{
                          padding: '10px',
                          borderRadius: '10px',
                          textAlign: 'left',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          fontSize: '0.78rem',
                          fontWeight: active ? 700 : 600,
                          border: `1.5px solid ${active ? `var(--tone-${opt.tone}-border)` : 'var(--border-subtle)'}`,
                          background: active ? `var(--tone-${opt.tone}-bg)` : 'var(--surface-card)',
                          color: active ? `var(--tone-${opt.tone}-text)` : 'var(--text-primary)'
                        }}
                      >
                        {opt.icon}
                        <span style={{ lineHeight: 1.25 }}>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Condicional 1A: Retorno a Cama DEIS (paciente hospitalizado) */}
              {selectedAction === INTERMEDIATE_ACTIONS.RETURN_BED && isInpatientUnit(managingUnit) && (
                <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)', padding: '10px 12px', borderRadius: '9px', background: 'var(--tone-info-bg)', border: '1px solid var(--tone-info-border)', lineHeight: 1.45 }}>
                  Libera <strong style={{ color: 'var(--text-primary)' }}>{managingUnit.label}</strong> y registra el retorno del paciente a su cama DEIS preservada (<strong style={{ color: 'var(--text-primary)' }}>Hab {managingUnit.patient.bedRef.roomId} — Cama {managingUnit.patient.bedRef.bedId}</strong>), manteniendo intactos sus días de estadía y gestiones.
                </div>
              )}

              {/* Condicional 1B: Retorno a Espera en Urgencia */}
              {selectedAction === INTERMEDIATE_ACTIONS.RETURN_URGENCIA && (
                <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)', padding: '10px 12px', borderRadius: '9px', background: 'var(--tone-info-bg)', border: '1px solid var(--tone-info-border)', lineHeight: 1.45 }}>
                  Libera <strong style={{ color: 'var(--text-primary)' }}>{managingUnit.label}</strong> y retorna al paciente a la Lista de Espera estándar de Urgencia sin asignar cama DEIS, conservando su tiempo de espera oficial y registrando el evento en su trazabilidad.
                </div>
              )}

              {/* Condicional 2: Acueste en Cama DEIS */}
              {selectedAction === INTERMEDIATE_ACTIONS.ASSIGN_DEIS && (
                <div className="form-group">
                  <label>Seleccione Cama DEIS Disponible ({availableDeisBedsForManaged.length}) *</label>
                  {availableDeisBedsForManaged.length === 0 ? (
                    <div style={{ fontSize: '0.78rem', color: 'var(--tone-danger-text)', padding: '10px', borderRadius: '8px', background: 'var(--tone-danger-bg)', border: '1px solid var(--tone-danger-border)' }}>
                      No existen camas DEIS disponibles en este momento.
                    </div>
                  ) : (
                    <>
                      <select
                        className="glass-input"
                        value={selectedDeisBedKey}
                        onChange={e => setSelectedDeisBedKey(e.target.value)}
                        required
                      >
                        {availableDeisBedsForManaged.map(b => (
                          <option key={b.key} value={b.key}>
                            {b.isCompatible ? '★ ' : ''}Hab {b.roomId} — Cama {b.bedId} ({b.bedType} · {b.floorLabel})
                          </option>
                        ))}
                      </select>
                      <span style={{ fontSize: '0.71rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                        ★ Camas compatibles con el requerimiento ({managingUnit.patient?.bedTypeRequired || 'Sin especificar'}). Al continuar se abrirá el formulario de Asignación de Cama.
                      </span>
                    </>
                  )}
                </div>
              )}

              {/* Condicional 3A: Egreso de Lista de Espera */}
              {selectedAction === INTERMEDIATE_ACTIONS.EGRESO_WAITING && (
                <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)', padding: '10px 12px', borderRadius: '9px', background: 'var(--tone-warning-bg)', border: '1px solid var(--tone-warning-border)', lineHeight: 1.45 }}>
                  Se abrirá el formulario completo de <strong style={{ color: 'var(--text-primary)' }}>Egreso de Lista de Espera</strong> con todas las causales (Domicilio, HODOM, Otro Establecimiento incluido Hospital de Pucón, Red Privada, Alta Administrativa, Fuga y Fallecido) y fecha/hora retroactiva.
                </div>
              )}

              {/* Condicional 3B: Alta Médica (Cama DEIS) */}
              {selectedAction === INTERMEDIATE_ACTIONS.ALTA_DEIS && isInpatientUnit(managingUnit) && (
                <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)', padding: '10px 12px', borderRadius: '9px', background: 'var(--tone-warning-bg)', border: '1px solid var(--tone-warning-border)', lineHeight: 1.45 }}>
                  Se abrirá el formulario completo de <strong style={{ color: 'var(--text-primary)' }}>Alta Médica</strong> para la <strong style={{ color: 'var(--text-primary)' }}>Hab {managingUnit.patient.bedRef.roomId} — Cama {managingUnit.patient.bedRef.bedId}</strong>. Al confirmar, se liberará automáticamente tanto la cama DEIS (a aseo) como el cupo <strong style={{ color: 'var(--text-primary)' }}>{managingUnit.label}</strong> guardando toda la trazabilidad.
                </div>
              )}

              {/* Condicional 4: Cambio de Unidad Intermedia (SOLO disponibles) */}
              {selectedAction === INTERMEDIATE_ACTIONS.CHANGE_UNIT && (
                <div className="form-group">
                  <label>Seleccione Unidad Intermedia Disponible ({availableUnitsForMove.length}) *</label>
                  {availableUnitsForMove.length === 0 ? (
                    <div style={{ fontSize: '0.78rem', color: 'var(--tone-danger-text)', padding: '10px', borderRadius: '8px', background: 'var(--tone-danger-bg)', border: '1px solid var(--tone-danger-border)' }}>
                      No hay otras unidades disponibles en SAIP ni Pabellón / Recuperación en este momento.
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '4px' }}>
                      {availableUnitsForMove.map(u => {
                        const active = selectedTargetUnitId === u.id;
                        return (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => setSelectedTargetUnitId(u.id)}
                            style={{
                              padding: '9px 10px',
                              borderRadius: '9px',
                              textAlign: 'left',
                              cursor: 'pointer',
                              border: `1.5px solid ${active ? 'var(--tone-violet-border)' : 'var(--tone-success-border)'}`,
                              background: active ? 'var(--tone-violet-bg)' : 'var(--tone-success-bg)',
                              color: 'var(--text-primary)'
                            }}
                          >
                            <div style={{ fontWeight: 700, fontSize: '0.8rem' }}>{u.label}</div>
                            <div style={{ fontSize: '0.68rem', color: active ? 'var(--tone-violet-text)' : 'var(--tone-success-text)', fontWeight: 600 }}>{u.sector} · Disponible</div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Observación opcional (para Retorno o Cambio de unidad) */}
              {(selectedAction === INTERMEDIATE_ACTIONS.RETURN_URGENCIA || selectedAction === INTERMEDIATE_ACTIONS.RETURN_BED || selectedAction === INTERMEDIATE_ACTIONS.CHANGE_UNIT) && (
                <div className="form-group">
                  <label>Observación del Movimiento (Opcional — se guarda en el historial del caso)</label>
                  <textarea
                    className="glass-input"
                    rows={2}
                    value={actionObservation}
                    onChange={e => setActionObservation(e.target.value)}
                    placeholder="Detalle clínico o administrativo del movimiento..."
                  />
                </div>
              )}

              <div className="modal-actions">
                <button type="button" className="glass-button" onClick={() => setManagingUnit(null)} disabled={isSubmittingAction}>
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="glass-button primary"
                  disabled={
                    isSubmittingAction ||
                    (selectedAction === INTERMEDIATE_ACTIONS.ASSIGN_DEIS && availableDeisBedsForManaged.length === 0) ||
                    (selectedAction === INTERMEDIATE_ACTIONS.CHANGE_UNIT && availableUnitsForMove.length === 0)
                  }
                >
                  {isSubmittingAction
                    ? 'Procesando...'
                    : selectedAction === INTERMEDIATE_ACTIONS.ASSIGN_DEIS
                      ? 'Continuar a Asignación de Cama DEIS'
                      : selectedAction === INTERMEDIATE_ACTIONS.EGRESO_WAITING
                        ? 'Abrir Formulario de Egreso'
                        : selectedAction === INTERMEDIATE_ACTIONS.ALTA_DEIS
                          ? 'Abrir Formulario de Alta Médica'
                          : selectedAction === INTERMEDIATE_ACTIONS.CHANGE_UNIT
                            ? 'Confirmar Cambio de Unidad'
                            : selectedAction === INTERMEDIATE_ACTIONS.RETURN_BED
                              ? 'Confirmar Retorno a Cama DEIS'
                              : 'Confirmar Retorno a Urgencia'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Bitácora Acumulativa de Anotaciones / Gestiones Clínicas */}
      {activeNotesUnit && (
        <div className="modal-overlay" style={{ zIndex: 4000 }} onClick={(e) => e.target === e.currentTarget && !isSavingNote && setNotesUnitId(null)}>
          <div className="modal-content glass-panel" style={{ maxWidth: '580px', padding: 0 }}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>Bitácora Clínica — {activeNotesUnit.label}</h3>
                <p style={{ margin: '2px 0 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  {activeNotesUnit.patient?.nombre} · {getUnitNotes(activeNotesUnit).length} anotaciones registradas
                </p>
              </div>
              <button className="close-btn" onClick={() => setNotesUnitId(null)} disabled={isSavingNote}><X size={18} /></button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <form onSubmit={handleSaveNewNote} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Nueva Anotación / Procedimiento / Gestión Clínica
                </label>
                <textarea
                  className="glass-input"
                  rows={3}
                  value={newNoteText}
                  onChange={e => setNewNoteText(e.target.value)}
                  placeholder="Ej: Control signos vitales estable, se coordina evaluación por ginecología, pendiente traslado a cama..."
                  autoFocus
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="glass-button primary" disabled={!newNoteText.trim() || isSavingNote}>
                    <Plus size={15} /> {isSavingNote ? 'Guardando...' : 'Agregar al Historial'}
                  </button>
                </div>
              </form>

              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '300px', overflowY: 'auto' }}>
                {getUnitNotes(activeNotesUnit).length === 0 ? (
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textAlign: 'center', padding: '16px' }}>
                    Aún no hay anotaciones clínicas registradas para este paciente.
                  </div>
                ) : (
                  getUnitNotes(activeNotesUnit).map(n => {
                    const isOwner = isSuperAdmin || (user?.username && n.username && user.username === n.username) || (user?.name && n.usuario === user.name);
                    return (
                      <div key={n.id} style={{ padding: '10px 12px', borderRadius: '10px', background: 'var(--surface-card)', border: '1px solid var(--border-subtle)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                          <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--tone-info-text)' }}>
                            {n.usuario} <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>({n.rol}) · {n.unidad}</span>
                          </div>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>{n.fecha}</span>
                            {isOwner && onDeleteNote && (
                              <button
                                type="button"
                                onClick={() => handleDeleteNoteItem(n.id)}
                                style={{ background: 'none', border: 'none', color: 'var(--tone-danger-text)', cursor: 'pointer', padding: '2px' }}
                                title="Eliminar anotación propia"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-primary)', lineHeight: 1.45 }}>{n.contenido}</div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal completo de Egreso de Lista de Espera o Alta Médica de Cama DEIS (reutiliza DischargeModal con TODAS las causales) */}
      {egresoModalUnit && (() => {
        if (isInpatientUnit(egresoModalUnit)) {
          const liveBed = findInpatientBedForUnit(egresoModalUnit);
          return (
            <DischargeModal
              bed={liveBed}
              isWaiting={false}
              egresoOnly={true}
              user={user}
              postDischargeUnits={normalizedUnits}
              onConfirm={async (formData) => {
                if (onConfirmAltaInpatient) {
                  await onConfirmAltaInpatient(egresoModalUnit, formData);
                }
                setEgresoModalUnit(null);
              }}
              onClose={() => setEgresoModalUnit(null)}
            />
          );
        }

        const wp = findWaitingPatientForUnit(egresoModalUnit);
        const mockBed = {
          ...wp,
          id: wp.id,
          roomId: 'Espera',
          patient: wp.name || egresoModalUnit.patient?.nombre,
          rut: wp.rut || '—',
          age: wp.age ?? '—',
          sex: wp.sexo || wp.sex || '—',
          prevision: wp.prevision || '—',
          diagnosis: wp.diagnosis || '—',
          requestedAt: wp.requestedAt || new Date().toISOString(),
          originalWaitingRequest: wp,
          isWaiting: true
        };
        return (
          <DischargeModal
            bed={mockBed}
            isWaiting={true}
            egresoOnly={true}
            user={user}
            postDischargeUnits={normalizedUnits}
            onConfirm={async (formData) => {
              await onConfirmEgresoWaiting(wp, egresoModalUnit, formData);
              setEgresoModalUnit(null);
            }}
            onClose={() => setEgresoModalUnit(null)}
          />
        );
      })()}
    </div>
  );
}
