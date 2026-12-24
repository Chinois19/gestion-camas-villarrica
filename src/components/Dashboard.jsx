import { useState, useEffect, useRef } from 'react';
import { Bed, User, LayoutDashboard, X, Pencil, CheckCircle, Filter, RotateCcw, Lock, Unlock, ArrowRightLeft } from 'lucide-react';
import { getBedTypeClass } from '../data/dummy';
import WaitingList from './WaitingList';
import AssignmentModal from './AssignmentModal';
import EditGrdModal from './EditGrdModal';
import PatientDetailModal from './PatientDetailModal';
import DischargeModal from './DischargeModal';
import InterconsultaModal from './InterconsultaModal';
import MultiSearchableSelect from './MultiSearchableSelect';
import BlockBedModal from './BlockBedModal';
import UnblockBedModal from './UnblockBedModal';
import { ESPECIALIDADES } from '../data/formData';
import { matchesSearch } from '../utils/search';
import { formatAgeDetailed } from '../utils/age';
import { getPermissions } from '../utils/permissions';
import cie10Data from '../data/cie10.json';
import { DndContext, useDroppable, useSensor, useSensors, PointerSensor } from '@dnd-kit/core';
import { addFirestoreDoc, deleteFirestoreDoc, updateFirestoreDoc } from '../hooks/useFirestoreCollection';
import { toast } from 'sonner';

const checkCompatibility = (bed, patient) => {
  if (!patient) return true;
  return bed.status === 'available';
};

const checkServiceMatch = (bed, patient) => {
  if (!patient) return true;
  const pType = patient.bedTypeRequired.toLowerCase();
  const bType = (bed.tag || bed.type).toLowerCase();
  if (pType.includes('uci') || pType.includes('uti') || pType === 'upc') return bType.includes('uci') || bType.includes('uti') || bType === 'upc';
  if (pType.includes('infantil') || pType.includes('neonatolog')) return bType.includes('infantil') || bType.includes('neonatolog');
  const adultServices = ['cuidados medios', 'cuidados básicos', 'gine/puerperio', 'medios', 'basicos'];
  if (adultServices.some(s => pType.includes(s))) return adultServices.some(s => bType.includes(s));
  return false;
};



export { parseDateToMillis, getProcedureTimestamp, filterProceduresForStay } from '../utils/procedureUtils';
import { parseDateToMillis, getProcedureTimestamp, filterProceduresForStay } from '../utils/procedureUtils';
import { fetchProceduresForBed } from '../utils/procedureService';

const getBedStayStatus = (bed) => {
  if ((bed.status !== 'occupied' && bed.status !== 'pending_hodom') || !bed.assignedAt || !bed.projectedDays) return 'none';
  const elapsed = (new Date() - new Date(bed.assignedAt)) / (1000 * 60 * 60 * 24);
  const remainingDays = Math.max(0, Math.round(bed.projectedDays - elapsed));

  if (elapsed >= bed.projectedDays || remainingDays === 0) return 'outlier';
  if ((elapsed / bed.projectedDays) >= 0.8 || remainingDays <= 2) return 'riesgo';
  return 'inlier';
};

function DroppableBed({ bed, room, selectedPatient, onAssignPatient, onDischarge, onFinishCleaning, onUndoDischarge, onUndoAssignment, onMarkHodomDoneByBed, onEditGrd, onBlockBed, onUnblockBed, userRole, user }) {
  const perms = getPermissions(userRole || user);
  const canAssignBed = perms.assign_bed_deis;
  const canOpenCase = perms.open_case_modal;
  const canEditCase = perms.edit_case_clinical;
  const canSeeClinicalCard = perms.view_bed_clinical_card;
  const canSeePrecautions = perms.view_bed_precautions;
  const isMinimalView = perms.dataLevel === 'minimal';
  const canManageBlocks = perms.block_unblock_bed;
  const canOpenMovAlta = perms.discharge_inpatient || perms.move_inpatient_to_intermediate || perms.return_from_intermediate || perms.note_intermediate_log;
  const canConfirmHodom = perms.confirm_hodom_ingreso;
  const canRevokeAssignment = perms.revoke_assignment;
  const canRevokeDischarge = perms.revoke_discharge;
  const canFinishCleaning = perms.finish_cleaning;
  const isCompatible = checkCompatibility(bed, selectedPatient);
  const isSelecting = !!selectedPatient && canAssignBed;
  const { isOver, setNodeRef } = useDroppable({
    id: `bed-${room.roomId}-${bed.id}`,
    data: { roomId: room.roomId, bedId: bed.id },
    disabled: !canAssignBed
  });

  const canonicalBedTypes = ['UCI', 'UTI', 'Cuidados Medios', 'Cuidados Básicos', 'GINE/PUERPERIO', 'Neonatología', 'Infantil'];
  const normalizeBedType = (val) => {
    if (!val) return 'Cuidados Medios';
    const lower = String(val).toLowerCase().trim();
    if (lower === 'pediatría' || lower === 'pediatria') return 'Infantil';
    if (lower === 'básico' || lower === 'basico' || lower === 'cuidados basicos') return 'Cuidados Básicos';
    const found = canonicalBedTypes.find(t => t.toLowerCase() === lower);
    return found || val;
  };
  const styleTarget = normalizeBedType(bed.type || bed.tag);

  let progress = 0;
  let remainingDays = 0;
  let exceededDays = 0;
  let isExceeded = false;
  let daysOfStay = 1;

  if ((bed.status === 'occupied' || bed.status === 'pending_hodom') && bed.assignedAt) {
    const elapsed = (new Date() - new Date(bed.assignedAt)) / (1000 * 60 * 60 * 24);
    daysOfStay = Math.max(1, Math.ceil(elapsed));

    if (bed.projectedDays) {
      if (elapsed >= bed.projectedDays) {
        isExceeded = true;
        exceededDays = Math.round(elapsed - bed.projectedDays);
        progress = 100;
      } else {
        progress = Math.min((elapsed / bed.projectedDays) * 100, 100);
        remainingDays = Math.max(0, Math.round(bed.projectedDays - elapsed));
        if (remainingDays === 0) {
          isExceeded = true;
        }
      }
    }
  }

  const handleCardClick = () => {
    if (isSelecting && isCompatible && bed.status === 'available' && canAssignBed) {
      if (onAssignPatient) {
        onAssignPatient(room.roomId, bed.id, selectedPatient);
      }
    }
  };

  const cardStyle = bed.status === 'blocked' ? {
    background: 'var(--surface-inset)',
    borderColor: 'var(--tone-danger-border)',
    opacity: 0.9
  } : (isSelecting && isCompatible && canAssignBed ? { cursor: 'pointer' } : {});

  return (
    <div
      ref={setNodeRef}
      className={`glass-panel bed-card ${getBedTypeClass(styleTarget)} ${bed.status} 
        ${isOver && isCompatible ? 'droppable-over' : ''} 
        ${isSelecting && isCompatible ? 'compatible-highlight' : ''} 
        ${isSelecting && !isCompatible ? 'non-compatible-dim' : ''}`}
      style={cardStyle}
      onClick={handleCardClick}
    >
      <div className="bed-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Bed size={16} />
          <span style={{ fontWeight: '600' }}>Cama {bed.id}</span>
        </div>
        <div style={{ display: 'flex', gap: '4px', alignItems: 'center', flexWrap: 'wrap' }}>
          {bed.status === 'pending_hodom' && (
            <span className="status-pill" style={{ background: 'var(--tone-success-bg)', color: 'var(--tone-success-text)', border: '1px solid var(--tone-success-border)', fontSize: '0.58rem', padding: '2px 5px', borderRadius: '4px', fontWeight: 700 }}>Pend. HODOM</span>
          )}
          {canSeeClinicalCard && bed.interconsultas && bed.interconsultas.filter(ic => ic.estado === 'pendiente').map((ic, i) => (
            <span key={`ic-${i}`} className="status-pill" style={{ background: 'var(--tone-warning-bg)', color: 'var(--tone-warning-text)', border: '1px solid var(--tone-warning-border)', fontSize: '0.58rem', padding: '2px 5px', borderRadius: '4px', fontWeight: 700 }}>IC pendiente {ic.especialidadDestino}</span>
          ))}
          <div className={`bed-type-badge ${styleTarget.toLowerCase().includes('uci') ? 'b-uci' : ''}`}>{styleTarget}</div>
        </div>
      </div>

      {bed.status === 'blocked' ? (
        <div className="patient-info">
          <div className="avatar" style={{ width: '36px', height: '36px', minWidth: '36px', background: 'var(--tone-danger-bg)', color: 'var(--tone-danger-text)', borderColor: 'var(--tone-danger-border)' }}>
            <Lock size={18} />
          </div>
          <div className="patient-details" style={{ width: '100%' }}>
            <span className="patient-name" style={{ color: 'var(--tone-danger-text)' }}>Cama Bloqueada</span>
            <span className="patient-meta" style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px' }}>
              <span style={{ display: 'inline-block', width: '6px', height: '6px', borderRadius: '50%', background: 'var(--tone-danger-text)' }}></span>
              Motivo: {bed.blockedReason || 'Inhabilitada'}
            </span>
            {bed.blockedAt && (
              <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                Desde: {bed.blockedAt} por {bed.blockedBy}
              </div>
            )}
            {canManageBlocks && (
              <button className="glass-button secondary" style={{ padding: '4px 8px', fontSize: '0.7rem', marginTop: '8px', width: '100%', boxSizing: 'border-box', display: 'flex', justifyContent: 'center', color: 'var(--tone-success-text)', borderColor: 'var(--tone-success-border)', background: 'var(--tone-success-bg)' }} onClick={(e) => { e.stopPropagation(); onUnblockBed(room.roomId, bed.id); }}>
                <Unlock size={12} /> Desbloquear cama
              </button>
            )}
          </div>
        </div>
      ) : (bed.patient || bed.status === 'pending_hodom') ? (
        <div className="patient-info" onDoubleClick={() => canOpenCase && onEditGrd(room.roomId, bed)}>
          <div className="patient-details" style={{ width: '100%' }}>
            {(canSeeClinicalCard || perms.view_saip_pabellon_panel) && bed.ubicacionIntermedia && (
              <div
                style={{
                  marginBottom: '6px',
                  padding: '4px 8px',
                  borderRadius: '7px',
                  fontSize: '0.66rem',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  background: bed.ubicacionIntermedia.sector === 'SAIP' ? 'var(--tone-violet-bg)' : 'var(--tone-warning-bg)',
                  color: bed.ubicacionIntermedia.sector === 'SAIP' ? 'var(--tone-violet-text)' : 'var(--tone-warning-text)',
                  border: `1px solid ${bed.ubicacionIntermedia.sector === 'SAIP' ? 'var(--tone-violet-border)' : 'var(--tone-warning-border)'}`,
                  width: 'fit-content',
                  maxWidth: '100%'
                }}
              >
                <span>{bed.ubicacionIntermedia.sector === 'SAIP' ? '🩺' : '🏥'}</span>
                <span>En {bed.ubicacionIntermedia.unitLabel} · Conserva cama</span>
              </div>
            )}
            {(() => {
              const birthDate = bed.fechaNacimiento || bed.originalWaitingRequest?.fechaNacimiento;
              const fallbackAge = bed.age || bed.edad || bed.originalWaitingRequest?.age || bed.originalWaitingRequest?.edad;
              const ageFormatted = formatAgeDetailed(birthDate, fallbackAge);
              const sexDisplay = bed.sex || bed.sexo || bed.originalWaitingRequest?.sex || bed.originalWaitingRequest?.sexo;
              const rutDisplay = bed.rut || bed.originalWaitingRequest?.rut;
              const nombreSocialDisplay = bed.nombreSocial || bed.originalWaitingRequest?.nombreSocial;

              return (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <div className="patient-main" style={{ width: '28px', height: '28px', minWidth: '28px', borderRadius: '50%', background: 'var(--glass-highlight)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <User size={14} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <span className={`patient-name ${canSeeClinicalCard ? 'has-tooltip' : ''}`} style={{ display: 'block', wordBreak: 'break-word', textTransform: 'uppercase' }}>
                      {bed.patient ? String(bed.patient).toUpperCase() : ''}
                      {canSeeClinicalCard && (
                        <div className="custom-tooltip">
                          <strong>Detalles de Hospitalización</strong><br />
                          <div style={{ marginTop: '4px' }}>
                            {nombreSocialDisplay && <><strong>Nombre Social:</strong> {nombreSocialDisplay}<br /></>}
                            {rutDisplay && <><strong>RUT:</strong> {rutDisplay}<br /></>}
                            {ageFormatted !== '—' && <><strong>Edad:</strong> {ageFormatted}<br /></>}
                            {sexDisplay && <><strong>Sexo:</strong> {sexDisplay}<br /></>}
                            <strong>Diagnóstico:</strong> {bed.diagnosis || 'No especificado'}<br />
                            <strong>Ingreso:</strong> {bed.info || 'No especificado'}<br />
                            <strong>GRD:</strong> {bed.grdName || 'No asignado'}
                          </div>
                        </div>
                      )}
                    </span>
                    {!isMinimalView && nombreSocialDisplay && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--accent)', fontWeight: 600, marginTop: '1px', marginBottom: '2px', lineHeight: 1.2 }}>
                        <span style={{ opacity: 0.78, fontSize: '0.65rem', textTransform: 'uppercase' }}>N. Social: </span>{nombreSocialDisplay}
                      </div>
                    )}
                    {isMinimalView ? (
                      rutDisplay && (
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', marginTop: '1px', lineHeight: 1.2 }}>
                          RUT: {rutDisplay}
                        </div>
                      )
                    ) : (
                      (ageFormatted !== '—' || sexDisplay || rutDisplay) && (
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', marginTop: '1px', lineHeight: 1.2 }}>
                          {ageFormatted !== '—' && (
                            <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                              {ageFormatted}
                            </span>
                          )}
                          {sexDisplay && (
                            <span>
                              {ageFormatted !== '—' ? '• ' : ''}{sexDisplay}
                            </span>
                          )}
                          {rutDisplay && (
                            <span style={{ opacity: 0.85 }}>
                              {(ageFormatted !== '—' || sexDisplay) ? '• ' : ''}{rutDisplay}
                            </span>
                          )}
                        </div>
                      )
                    )}
                  </div>
                </div>
              );
            })()}
            {canSeeClinicalCard && (() => {
              const primaryText = bed.dxPrincipal || (Array.isArray(bed.diagnosis) ? bed.diagnosis[0] : bed.diagnosis);
              
              // Recopilar códigos CIE-10 vigentes (priorizar los del array diagnosis actual o los campos dxCie10/secondaryCodes)
              let activeCodes = [];
              if (Array.isArray(bed.diagnosis) && bed.diagnosis.length > 0) {
                activeCodes = bed.diagnosis.map(d => {
                  const match = String(d).match(/^([A-Z]\d{2,4})/i);
                  return match ? match[1].toUpperCase() : d.split(' - ')[0].trim();
                }).filter(Boolean);
              } else if (bed.dxCie10 || (bed.secondaryCodes && bed.secondaryCodes.length > 0)) {
                activeCodes = [bed.dxCie10, ...(bed.secondaryCodes || [])].filter(Boolean);
              }

              const cie10Strings = activeCodes.map(code => {
                const item = cie10Data.find(c => c.code === code);
                return item ? `${code} - ${item.desc}` : code;
              });

              // Filtrar para no duplicar exactamente la misma frase si ya está en primaryText
              const cleanCie10List = cie10Strings.filter(str => {
                if (!str || !primaryText) return true;
                const normalize = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
                return normalize(str) !== normalize(primaryText) && !normalize(primaryText).includes(normalize(str));
              });

              return (
                <>
                  {primaryText && (
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-primary)', marginTop: '2px', marginBottom: '2px', lineHeight: 1.3, fontWeight: 500 }}>
                      {primaryText}
                    </div>
                  )}
                  {cleanCie10List.length > 0 && (
                    <div style={{ fontSize: '0.65rem', color: 'var(--tone-warning-text)', marginTop: '2px', marginBottom: '2px', fontWeight: 600, lineHeight: 1.3 }}>
                      {cleanCie10List.join(' • ')}
                    </div>
                  )}
                </>
              );
            })()}
            {canSeePrecautions && (() => {
              const aislamientos = Array.isArray(bed.aislamiento)
                ? bed.aislamiento.filter(a => a && a !== 'Sin Precauciones' && a !== 'Requiere Aislamiento')
                : (bed.aislamiento && bed.aislamiento !== 'Sin Precauciones' && bed.aislamiento !== 'Requiere Aislamiento' ? [bed.aislamiento] : []);
              if (aislamientos.length === 0) return null;
              return (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px', marginTop: '4px', marginBottom: '4px' }}>
                  {aislamientos.map((a, idx) => {
                    const isContact = a === 'Precaución de contacto';
                    const isGotitas = a === 'Precaución de gotitas';
                    const isAereo = a === 'Precaución aérea';
                    const isProtector = a === 'Aislamiento protector';
                    let bg, color, borderColor;
                    if (isContact || isGotitas || isAereo) {
                      bg = 'var(--tone-warning-bg)'; color = 'var(--tone-warning-text)'; borderColor = 'var(--tone-warning-border)';
                    } else if (isProtector) {
                      bg = 'var(--tone-danger-bg)'; color = 'var(--tone-danger-text)'; borderColor = 'var(--tone-danger-border)';
                    } else {
                      bg = 'var(--tone-neutral-bg)'; color = 'var(--tone-neutral-text)'; borderColor = 'var(--tone-neutral-border)';
                    }
                    return (
                      <span key={idx} style={{
                        background: bg, border: `1px solid ${borderColor}`, borderRadius: '4px',
                        padding: '1px 5px', display: 'inline-flex', alignItems: 'center', gap: '3px'
                      }}>
                        <span style={{ fontSize: '0.7rem' }}>
                          {(isContact || isGotitas || isAereo) ? '⚠️' : isProtector ? '🛡️' : 'ℹ️'}
                        </span>
                        <span style={{ fontSize: '0.6rem', color, fontWeight: 800, textTransform: 'uppercase' }}>{a}</span>
                      </span>
                    );
                  })}
                </div>
              );
            })()}
            <div className="patient-meta" style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: canOpenCase ? 'pointer' : 'default' }} onClick={() => canOpenCase && onEditGrd(room.roomId, bed)}>
              <span style={{ display: 'inline-block', width: '6px', height: '6px', borderRadius: '50%', background: bed.status === 'pending_hodom' ? 'var(--status-available)' : 'var(--status-occupied)' }}></span>
              {canSeeClinicalCard
                ? (bed.grdName ? `GRD: ${bed.grdName}` : (bed.status === 'pending_hodom' ? 'Pendiente HODOM' : 'Ocupada'))
                : (bed.status === 'pending_hodom' ? 'Pendiente HODOM' : 'Hospitalizado')}
              {canEditCase && <Pencil size={12} style={{ marginLeft: '4px', opacity: 0.6 }} />}
            </div>
            {canSeeClinicalCard && bed.especialidadTratante && (
              <div style={{ fontSize: '0.65rem', color: 'var(--tone-info-text)', marginTop: '4px', fontWeight: 600 }}>
                Tratante: {Array.isArray(bed.especialidadTratante) ? bed.especialidadTratante.join(' • ') : String(bed.especialidadTratante)}
              </div>
            )}
            <div style={{ fontSize: '0.7rem', color: 'var(--accent)', marginTop: '4px', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
              Días de Estada: {daysOfStay}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--tone-violet-text)', marginTop: '2px', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
              📅 Ingreso:{' '}
              {bed.assignedAt
                ? (() => {
                    const d = new Date(bed.assignedAt);
                    return isNaN(d)
                      ? bed.assignedAt
                      : d.toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
                  })()
                : '—'}
            </div>
            {canSeeClinicalCard && bed.projectedDays > 0 && (
              <div className="los-progress-bar">
                <div className="progress-fill" style={{ width: `${progress}%`, background: isExceeded ? 'var(--tone-danger-text)' : progress > 80 ? 'var(--tone-warning-text)' : 'var(--accent)' }}></div>
                <span className="progress-text" style={{ color: isExceeded ? 'var(--tone-danger-text)' : 'var(--text-secondary)', fontWeight: isExceeded ? 'bold' : 'normal' }}>
                  {isExceeded
                    ? (exceededDays > 0 ? `¡El paciente ha excedido en ${exceededDays} días su estadía proyectada!` : `¡Alerta: 0 días restantes proyectados!`)
                    : `Quedan ${remainingDays} días de ${bed.projectedDays} proyectados`}
                </span>
              </div>
            )}
            {bed.status === 'pending_hodom' ? (
              canConfirmHodom && (
                <button
                  className="glass-button primary"
                  style={{
                    padding: '6px 8px',
                    fontSize: '0.65rem',
                    marginTop: '8px',
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '4px',
                    textAlign: 'center',
                    lineHeight: '1.2',
                    whiteSpace: 'normal',
                    background: '#059669',
                    borderColor: '#047857',
                    color: '#ffffff'
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onMarkHodomDoneByBed(room.roomId, bed.id);
                  }}
                >
                  <CheckCircle size={14} style={{ flexShrink: 0 }} />
                  <span>Confirmación de ingreso a HODOM</span>
                </button>
              )
            ) : (
              (canOpenMovAlta || canRevokeAssignment) && (
                <>
                  {canOpenMovAlta && (
                    <button className="glass-button secondary" style={{ padding: '4px 8px', fontSize: '0.7rem', marginTop: '8px', width: '100%', display: 'flex', justifyContent: 'center' }} onClick={(e) => { e.stopPropagation(); onDischarge(room.roomId, bed.id); }}>
                      <ArrowRightLeft size={12} /> Mov. / Alta
                    </button>
                  )}
                  {canRevokeAssignment && (
                    <button className="glass-button secondary" style={{ padding: '4px 8px', fontSize: '0.7rem', marginTop: '4px', width: '100%', display: 'flex', justifyContent: 'center', borderColor: 'var(--tone-warning-border)', color: 'var(--tone-warning-text)' }} onClick={(e) => { e.stopPropagation(); onUndoAssignment(room.roomId, bed.id); }}>
                      <RotateCcw size={12} /> Revocar Acueste
                    </button>
                  )}
                </>
              )
            )}

            {bed.status === 'pending_hodom' && canRevokeDischarge && bed.previousPatient && (
              <button className="glass-button secondary" style={{ padding: '4px 8px', fontSize: '0.7rem', marginTop: '4px', width: '100%', display: 'flex', justifyContent: 'center', borderColor: 'var(--tone-danger-border)', color: 'var(--tone-danger-text)' }} onClick={(e) => { e.stopPropagation(); onUndoDischarge(room.roomId, bed.id); }}>
                <RotateCcw size={12} /> Revertir Alta (Recuperar)
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="patient-info" style={{ opacity: isOver && isCompatible ? 1 : 0.72 }}>
          <div className="avatar" style={{ width: '36px', height: '36px', minWidth: '36px', background: isOver && isCompatible ? 'var(--tone-info-bg)' : 'var(--surface-inset)' }}>
            {isOver && isCompatible ? <User size={18} color="var(--accent)" /> : <Bed size={18} />}
          </div>
          <div className="patient-details" style={{ width: '100%' }}>
            <span className="patient-name">{isOver && isCompatible ? 'Soltar para asignar' : isSelecting && isCompatible ? 'Cama compatible' : 'Sin paciente'}</span>
            <span className="patient-meta" style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px' }}>
              <span style={{ display: 'inline-block', width: '6px', height: '6px', borderRadius: '50%', background: bed.status === 'available' ? 'var(--status-available)' : 'var(--status-cleaning)' }}></span>
              {bed.status === 'available' ? 'Disponible' : 'En Aseo'}
            </span>
          </div>
        </div>
      )}

      {/* Botones de acción para camas sin paciente, ubicados al fondo de la tarjeta */}
      {bed.status === 'cleaning' && !bed.patient && (canFinishCleaning || (canRevokeDischarge && bed.previousPatient)) && (
        <div style={{ padding: '0 12px 12px 12px', marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {canFinishCleaning && (
            <button className="glass-button secondary" style={{ padding: '4px 8px', fontSize: '0.7rem', width: '100%', boxSizing: 'border-box', display: 'flex', justifyContent: 'center', color: 'var(--tone-success-text)', borderColor: 'var(--tone-success-border)' }} onClick={(e) => { e.stopPropagation(); onFinishCleaning(room.roomId, bed.id); }}>
              <CheckCircle size={12} /> Finalizar Aseo
            </button>
          )}
          {canRevokeDischarge && bed.previousPatient && (
            <button className="glass-button secondary" style={{ padding: '4px 8px', fontSize: '0.7rem', width: '100%', boxSizing: 'border-box', display: 'flex', justifyContent: 'center', borderColor: 'var(--tone-danger-border)', color: 'var(--tone-danger-text)' }} onClick={(e) => { e.stopPropagation(); onUndoDischarge(room.roomId, bed.id); }}>
              <RotateCcw size={12} /> Revocar Alta
            </button>
          )}
        </div>
      )}

      {bed.status === 'available' && !bed.patient && (canManageBlocks || (canRevokeDischarge && bed.previousPatient)) && (
        <div style={{ padding: '0 12px 12px 12px', marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {canManageBlocks && (
            <button className="glass-button secondary" style={{ padding: '4px 8px', fontSize: '0.7rem', width: '100%', boxSizing: 'border-box', display: 'flex', justifyContent: 'center', color: 'var(--tone-danger-text)', borderColor: 'var(--tone-danger-border)' }} onClick={(e) => { e.stopPropagation(); onBlockBed(room.roomId, bed.id); }}>
              <Lock size={12} /> Bloqueo de cama
            </button>
          )}
          {canRevokeDischarge && bed.previousPatient && (
            <button className="glass-button secondary" style={{ padding: '4px 8px', fontSize: '0.7rem', width: '100%', boxSizing: 'border-box', display: 'flex', justifyContent: 'center', borderColor: 'var(--tone-danger-border)', color: 'var(--tone-danger-text)' }} onClick={(e) => { e.stopPropagation(); onUndoDischarge(room.roomId, bed.id); }}>
              <RotateCcw size={12} /> Revocar Alta
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function Dashboard({ 
  searchQuery, 
  bedsData, 
  setBedsData, 
  waitingList, 
  setWaitingList, 
  procedures = [],
  onAddProcedure,
  onUpdateProcedure,
  onDeleteProcedure,
  onHodomSubmit, 
  onMarkHodomDoneByBed, 
  user, 
  onEditPatient, 
  onViewPatient, 
  onAddTransfers, 
  setWaitingListDischarges, 
  setDischargesLog, 
  dischargesLog = [],
  onUpdateDischarge,
  onDeleteDischarge,
  setBlockLog, 
  onAddDischarge,
  onAddBlockLog,
  onUpdateBlockLog,
  onRequestWaitingIC,
  postDischargeUnits = [],
  onMoveWaitingIntermediate,
  onMoveInpatientIntermediate,
  onSyncIntermediateBedRef,
  onReleaseIntermediateUnit,
  onAddIntermediateNote,
  onDeleteIntermediateNote,
  pendingExternalAssignment,
  onClearExternalAssignment
}) {
  const userRole = user?.role || 'visor';
  const perms = getPermissions(user);
  const canViewWaitingList = perms.view_waiting_list;
  const canSeeClinicalCard = perms.view_bed_clinical_card;
  const canAssignBed = perms.assign_bed_deis;

  const [selectedPatient, setSelectedPatient] = useState(null);
  const [pendingAssignment, setPendingAssignment] = useState(null); // { patient, bedId, roomId, serviceMismatch, bedType }
  const [editingGrdBed, setEditingGrdBed] = useState(null); // { roomId, bed }

  // Abrir AssignmentModal cuando se solicita un Acueste en Cama DEIS desde el tablero SAIP / Pabellón-Recuperación
  useEffect(() => {
    if (pendingExternalAssignment && pendingExternalAssignment.patient && pendingExternalAssignment.roomId && pendingExternalAssignment.bedId) {
      setPendingAssignment(pendingExternalAssignment);
      if (onClearExternalAssignment) onClearExternalAssignment();
    }
  }, [pendingExternalAssignment, onClearExternalAssignment]);

  // Procedimientos bajo demanda por paciente/cama activa (Optimización de lecturas Firestore)
  const [activeBedProcedures, setActiveBedProcedures] = useState([]);
  const [loadingBedProcedures, setLoadingBedProcedures] = useState(false);
  const proceduresCacheRef = useRef(new Map());

  useEffect(() => {
    if (!editingGrdBed || !editingGrdBed.bed) {
      setActiveBedProcedures([]);
      setLoadingBedProcedures(false);
      return;
    }

    const { bed, roomId } = editingGrdBed;
    const cleanRut = (bed.rut || bed.run || '').replace(/[^0-9kK]/g, '').toLowerCase();
    const cacheKey = cleanRut ? `rut_${cleanRut}` : `bed_${roomId}_${bed.id}_${bed.assignedAt || ''}`;

    // 1. Revisar si ya los cargamos en esta sesión
    if (proceduresCacheRef.current.has(cacheKey)) {
      setActiveBedProcedures(proceduresCacheRef.current.get(cacheKey));
      return;
    }

    // 2. Si procedures ya vino cargado desde App (ej. visita previa a Interconsultas)
    if (Array.isArray(procedures) && procedures.length > 0) {
      const filtered = filterProceduresForStay(procedures, bed, roomId);
      setActiveBedProcedures(filtered);
      proceduresCacheRef.current.set(cacheKey, filtered);
      return;
    }

    // 3. Consulta quirúrgica bajo demanda a Firestore solo para este paciente
    let isMounted = true;
    setLoadingBedProcedures(true);

    fetchProceduresForBed(bed, roomId)
      .then((res) => {
        if (isMounted) {
          setActiveBedProcedures(res);
          proceduresCacheRef.current.set(cacheKey, res);
          setLoadingBedProcedures(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          console.error('[Dashboard] Error al consultar procedimientos bajo demanda:', err);
          setActiveBedProcedures([]);
          setLoadingBedProcedures(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [editingGrdBed, procedures]);
  const [viewingPatient, setViewingPatient] = useState(null);
  const [dischargingPatient, setDischargingPatient] = useState(null); // { roomId, bed }
  const [requestingIC, setRequestingIC] = useState(null); // { roomId, bed }
  const [blockingBed, setBlockingBed] = useState(null);
  const [unblockingBed, setUnblockingBed] = useState(null);

  const [selectedFloor, setSelectedFloor] = useState('todos');
  const [selectedSector, setSelectedSector] = useState('todos');
  const [statusFilter, setStatusFilter] = useState('todos');
  const [serviceFilter, setServiceFilter] = useState('todos');
  const [stayFilter, setStayFilter] = useState('todos');
  const [icFilter, setIcFilter] = useState('todos');
  const [espTratanteFilter, setEspTratanteFilter] = useState([]);
  const [showFilters, setShowFilters] = useState(true);

  const [isDraggingActive, setIsDraggingActive] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
  );

  const handleDragEnd = (event) => {
    if (!canAssignBed) return;
    const { active, over } = event;
    if (over && active.data.current && over.data.current) {
      const patient = active.data.current.patient;
      const { roomId, bedId } = over.data.current;

      // Encontrar la cama para checkear servicio y estado
      let targetBed = null;
      for (const floor in bedsData) {
        for (const sector in bedsData[floor]) {
          const room = bedsData[floor][sector].find(r => r.roomId === roomId);
          if (room) {
            targetBed = room.beds.find(b => b.id === bedId);
            break;
          }
        }
        if (targetBed) break;
      }

      if (targetBed.status !== 'available') {
        toast.error('No puede asignar un paciente sobre una cama que se encuentra ocupada o en aseo. El paciente debe pasar primero por Alta y Aseo.');
        return;
      }

      // Verificar si el paciente ya está acostado en alguna cama
      const patientRut = (patient.rut || '').replace(/[^0-9kK]/g, '').toLowerCase();
      if (patientRut) {
        let alreadyInBed = false;
        let existingBedInfo = '';
        for (const floor in bedsData) {
          for (const sector in bedsData[floor]) {
            for (const room of bedsData[floor][sector]) {
              for (const b of room.beds) {
                if (b.status === 'occupied' && b.rut) {
                  const bRut = b.rut.replace(/[^0-9kK]/g, '').toLowerCase();
                  if (bRut && bRut === patientRut) {
                    alreadyInBed = true;
                    existingBedInfo = `Hab ${room.roomId} — Cama ${b.id}`;
                    break;
                  }
                }
              }
              if (alreadyInBed) break;
            }
            if (alreadyInBed) break;
          }
          if (alreadyInBed) break;
        }
        if (alreadyInBed) {
          toast.error(`⚠️ Paciente ${patient.name} (RUT: ${patient.rut}) ya figura acostado en ${existingBedInfo}.`);
          return;
        }
      }

      const serviceMismatch = !checkServiceMatch(targetBed, patient);

      // En lugar de asignar, abrimos el modal
      setPendingAssignment({ patient, roomId, bedId, serviceMismatch, bedType: targetBed?.tag || targetBed?.type });
    }
  };

  const handleAssignPatientClick = (roomId, bedId, patient) => {
    if (!canAssignBed) return;

    // Encontrar la cama para checkear servicio y estado
    let targetBed = null;
    for (const floor in bedsData) {
      for (const sector in bedsData[floor]) {
        const room = bedsData[floor][sector].find(r => r.roomId === roomId);
        if (room) {
          targetBed = room.beds.find(b => b.id === bedId);
          break;
        }
      }
      if (targetBed) break;
    }

    if (!targetBed) return;

    if (targetBed.status !== 'available') {
      toast.error('No puede asignar un paciente sobre una cama que se encuentra ocupada o en aseo. El paciente debe pasar primero por Alta y Aseo.');
      return;
    }

    // Verificar si el paciente ya está acostado en alguna cama
    const patientRut = (patient.rut || '').replace(/[^0-9kK]/g, '').toLowerCase();
    if (patientRut) {
      let alreadyInBed = false;
      let existingBedInfo = '';
      for (const floor in bedsData) {
        for (const sector in bedsData[floor]) {
          for (const room of bedsData[floor][sector]) {
            for (const b of room.beds) {
              if (b.status === 'occupied' && b.rut) {
                const bRut = b.rut.replace(/[^0-9kK]/g, '').toLowerCase();
                if (bRut && bRut === patientRut) {
                  alreadyInBed = true;
                  existingBedInfo = `Hab ${room.roomId} — Cama ${b.id}`;
                  break;
                }
              }
            }
            if (alreadyInBed) break;
          }
          if (alreadyInBed) break;
        }
        if (alreadyInBed) break;
      }
      if (alreadyInBed) {
        toast.error(`⚠️ Paciente ${patient.name} (RUT: ${patient.rut}) ya figura acostado en ${existingBedInfo}.`);
        return;
      }
    }

    const serviceMismatch = !checkServiceMatch(targetBed, patient);

    // Abrimos el modal
    setPendingAssignment({ patient, roomId, bedId, serviceMismatch, bedType: targetBed?.tag || targetBed?.type });
  };

  const confirmAssignment = async (assignmentData) => {
    const { roomId, bedId, patient } = pendingAssignment;

    // ── VERIFICACIÓN CRÍTICA ANTI-DUPLICADO ──────────────────────────────────
    // Re-verificar el RUT justo antes de escribir, para cubrir condiciones de
    // carrera cuando dos usuarios están asignando el mismo paciente en paralelo.
    const patientRutClean = (patient.rut || '').replace(/[^0-9kK]/g, '').toLowerCase();
    if (patientRutClean) {
      let alreadyInBedFinal = false;
      let existingBedInfoFinal = '';
      outer: for (const floor in bedsData) {
        for (const sector in bedsData[floor]) {
          for (const room of bedsData[floor][sector]) {
            for (const b of room.beds) {
              if ((b.status === 'occupied' || b.status === 'pending_hodom') && b.rut) {
                const bRut = b.rut.replace(/[^0-9kK]/g, '').toLowerCase();
                if (bRut && bRut === patientRutClean) {
                  alreadyInBedFinal = true;
                  existingBedInfoFinal = `Hab ${room.roomId} — Cama ${b.id} (Paciente: ${b.patient})`;
                  break outer;
                }
              }
            }
          }
        }
      }
      if (alreadyInBedFinal) {
        toast.error(`⚠️ No se puede acostar: el paciente ${patient.name} (RUT: ${patient.rut}) ya figura hospitalizado en ${existingBedInfoFinal}.`);
        setPendingAssignment(null);
        setSelectedPatient(null);
        return;
      }
    }
    // ────────────────────────────────────────────────────────────────────────

    // Capturar datos del paciente antes de cerrar el modal
    const patientData = { ...pendingAssignment.patient };
    const patientId = patient.id;


    // Usar función updater con deep clone para que la transacción de Firebase
    // pueda recalcular correctamente con datos frescos del servidor
    const bedsUpdater = (prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      for (const floor in next) {
        if (typeof next[floor] !== 'object') continue;
        for (const sector in next[floor]) {
          if (!Array.isArray(next[floor][sector])) continue;
          next[floor][sector] = next[floor][sector].map(room => {
            if (room.roomId === roomId) {
              const updatedBeds = room.beds.map(bed => {
                if (bed.id === bedId) {
                  // ── Atributos físicos fijos de la cama (no dependen del paciente) ──
                  const physicalBedProps = {
                    id: bed.id,
                    canonicalId: bed.canonicalId || `${floor}_${sector}_${room.roomId}_${bed.id}`,
                    type: bed.type || room.roomType || sector,
                    tag: bed.tag || null
                  };

                  // ── Historial continuo: conservar evoluciones de solicitud y agregar hito de acueste ──
                  const priorEvolutions = Array.isArray(patientData.evolutions) ? [...patientData.evolutions] : [];
                  const fromIntermediate = patientData.ubicacionIntermedia?.unitLabel
                    ? ` · Proveniente de espera intermedia: ${patientData.ubicacionIntermedia.unitLabel}`
                    : '';
                  const acuesteEvolution = {
                    id: Date.now().toString(),
                    timestamp: new Date().toLocaleString('es-CL'),
                    user: user?.name || 'Gestor de Camas',
                    role: user?.roleName || user?.role || 'Gestor de Camas',
                    note: `🛏️ Paciente acostado en Sala ${room.roomId} — Cama ${bed.id} (Servicio Solicitante: ${patientData.servicioSol || patientData.origin || 'Urgencia'}${fromIntermediate})`
                  };
                  const continuousEvolutions = [acuesteEvolution, ...priorEvolutions];

                  // Cerrar el último movimiento intermedio en la trazabilidad del paciente (si venía desde SAIP / Pabellón)
                  const nowIso = new Date().toISOString();
                  const exitReasonAcueste = `Acueste en Cama DEIS (Hab ${room.roomId} — Cama ${bed.id})`;
                  let closedMovimientosIntermedios = Array.isArray(patientData.movimientosIntermedios)
                    ? patientData.movimientosIntermedios.map(m =>
                        !m.exitedAt ? { ...m, exitedAt: nowIso, exitReason: exitReasonAcueste } : m
                      )
                    : [];
                  if (closedMovimientosIntermedios.length === 0 && patientData.ubicacionIntermedia?.unitId) {
                    closedMovimientosIntermedios = [{
                      id: `mov_${Date.now()}`,
                      ...patientData.ubicacionIntermedia,
                      exitedAt: nowIso,
                      exitReason: exitReasonAcueste
                    }];
                  }

                  return {
                    ...physicalBedProps,
                    status: 'occupied',
                    patient: assignmentData.patientName,
                    nombreSocial: patientData.nombreSocial || null,
                    rut: patientData.rut || null,
                    age: patientData.age || patientData.edad || null,
                    fechaNacimiento: patientData.fechaNacimiento || null,
                    sex: patientData.sex || patientData.sexo || null,
                    prevision: patientData.prevision || null,
                    comuna: patientData.comuna || null,
                    medicoSol: patientData.medicoSol || null,
                    especialidadMedico: patientData.especialidadMedico || null,
                    requisitosUGP: patientData.requisitosUGP || null,
                    reqEnfermeria: patientData.reqEnfermeria || null,
                    procedimientosPendientes: patientData.procedimientosPendientes || null,
                    aislamiento: patientData.aislamiento !== undefined ? patientData.aislamiento : null,
                    servicioSol: patientData.servicioSol || patientData.origin || null,
                    destino: patientData.destino || patientData.bedTypeRequired || null,
                    prioridad: patientData.prioridad || null,
                    diagnosis: (Array.isArray(assignmentData.diagnosis) && assignmentData.diagnosis.length > 0)
                      ? assignmentData.diagnosis
                      : (Array.isArray(patientData.diagnosis) && patientData.diagnosis.length > 0
                          ? patientData.diagnosis
                          : (patientData.dxPrincipal ? [patientData.dxPrincipal] : [])),
                    dxPrincipal: patientData.dxPrincipal || assignmentData.dxPrincipal || (Array.isArray(assignmentData.diagnosis) ? assignmentData.diagnosis[0] : null) || null,
                    dxCie10: patientData.dxCie10 || assignmentData.dxCie10 || null,
                    dxGrupo: patientData.dxGrupo || assignmentData.dxGrupo || null,
                    secondaryCodes: Array.isArray(patientData.secondaryCodes) && patientData.secondaryCodes.length > 0
                      ? patientData.secondaryCodes
                      : (Array.isArray(assignmentData.secondaryCodes) ? assignmentData.secondaryCodes : []),
                    especialidadTratante: patientData.especialidadTratante || [],
                    grdId: assignmentData.grdId || null,
                    grdName: assignmentData.grdName || null,
                    severity: assignmentData.severity || null,
                    projectedDays: assignmentData.projectedDays || null,
                    assignedAt: assignmentData.assignedAt || new Date().toISOString(),
                    projectedReleaseDate: assignmentData.projectedReleaseDate || null,
                    waitMinutes: assignmentData.waitMinutes || null,
                    info: `Ingreso desde ${assignmentData.origin || patientData.origin || 'Urgencia'}`,
                    movimientosIntermedios: closedMovimientosIntermedios,
                    notasIntermedias: Array.isArray(patientData.notasIntermedias) ? patientData.notasIntermedias : [],
                    originalWaitingRequest: {
                      ...patientData,
                      ubicacionIntermedia: null,
                      movimientosIntermedios: closedMovimientosIntermedios,
                      notasIntermedias: Array.isArray(patientData.notasIntermedias) ? patientData.notasIntermedias : []
                    },
                    // ── Pizarra limpia: cero datos residuales de pacientes anteriores ──
                    novedades: [],
                    interconsultas: Array.isArray(patientData.interconsultas) ? patientData.interconsultas : [],
                    evolutions: continuousEvolutions,
                    previousPatient: null
                  };
                }
                return bed;
              });
              return { ...room, beds: updatedBeds };
            }
            return room;
          });
        }
      }
      // Sanitizar para eliminar cualquier valor 'undefined' que Firebase rechazaría
      return JSON.parse(JSON.stringify(next));
    };

    // Primero escribir bedsData; solo si tiene éxito, remover de waitingList
    const success = await setBedsData(bedsUpdater);
    if (success !== false) {
      // Si el paciente estaba en espera física en SAIP o Pabellón/Recuperación, liberar ese cupo automáticamente
      if (patientData.ubicacionIntermedia?.unitId && onReleaseIntermediateUnit) {
        onReleaseIntermediateUnit(patientData.ubicacionIntermedia.unitId, {
          destinoRetiro: `Acueste en Cama DEIS (Hab ${roomId} — Cama ${bedId})`,
          observacionesSalida: 'Cupo intermedio liberado automáticamente al asignar cama DEIS.',
          registradoPor: user?.name || user?.username || 'Gestor de Camas',
          skipWaitingListClear: true
        }).catch(err => console.warn('[Dashboard] Aviso al liberar cupo intermedio tras acueste:', err));
      }

      // Remover atómicamente de la colección waitingList
      deleteFirestoreDoc('waitingList', patientId).catch(e => console.warn(e));
      if (setWaitingList) setWaitingList(prev => prev.filter(p => p.id !== patientId));
      toast.success(`Paciente ${patientData.name || 'asignado'} acostado en Cama ${bedId}`);
    } else {
      console.error('[Dashboard] ❌ Asignación fallida: la escritura de bedsData fue bloqueada o falló. El paciente permanece en la lista de espera.');
      toast.error('Error al asignar la cama. El paciente permanece en la lista de espera.');
    }
    setPendingAssignment(null);
    setSelectedPatient(null);
  };

  const handleBlockConfirm = ({ reason, observation }) => {
    if (!blockingBed) return;
    const now = new Date();
    const timestamp = now.getTime();
    const formattedDate = `${now.getDate().toString().padStart(2, '0')}/${(now.getMonth() + 1).toString().padStart(2, '0')}/${now.getFullYear()} ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    const newNovedad = {
      id: timestamp,
      fecha: formattedDate,
      usuario: user?.name || 'Usuario',
      rol: user?.role || 'Desconocido',
      contenido: `Bloqueo de cama por: ${reason}. ${observation ? `Observación: ${observation}` : ''}`
    };

    const bedInfo = blockingBed.bed;
    const servicio = bedInfo.tag || bedInfo.type || 'Sin servicio';
    const logEntryId = `block-${timestamp}`;

    // Guardar blockLogId en la cama para referenciarlo directamente al desbloquear
    updateBedState(blockingBed.roomId, blockingBed.bed.id, {
      status: 'blocked',
      blockedReason: reason,
      blockedObs: observation,
      blockedBy: user?.name || 'Usuario',
      blockedAt: formattedDate,
      blockLogId: logEntryId,
      novedades: [newNovedad, ...(blockingBed.bed.novedades || [])]
    });

    const logEntry = {
      id: logEntryId,
      causal: reason,
      observation: observation || '',
      cama: `Hab. ${blockingBed.roomId} — Cama ${bedInfo.id}`,
      servicio,
      blockedAt: now.toISOString(),
      blockedBy: user?.name || 'Usuario',
      unblockedAt: null,
    };

    // 1. Guardar en colección blockLogs
    if (onAddBlockLog) {
      onAddBlockLog(logEntry);
    }

    // 2. Compatibilidad legacy
    if (setBlockLog) {
      setBlockLog(prev => [logEntry, ...(prev || [])]);
    }

    toast.success(`Cama ${blockingBed.bed.id} bloqueada por: ${reason}`);
    setBlockingBed(null);
  };

  const handleUnblockConfirm = ({ observation }) => {
    if (!unblockingBed) return;
    const now = new Date();
    const timestamp = now.getTime();
    const formattedDate = `${now.getDate().toString().padStart(2, '0')}/${(now.getMonth() + 1).toString().padStart(2, '0')}/${now.getFullYear()} ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    const newNovedad = {
      id: timestamp,
      fecha: formattedDate,
      usuario: user?.name || 'Usuario',
      rol: user?.role || 'Desconocido',
      contenido: `Desbloqueo de cama. ${observation ? `Observación: ${observation}` : ''}`
    };

    // Limpiar blockLogId de la cama al desbloquear
    updateBedState(unblockingBed.roomId, unblockingBed.bed.id, {
      status: 'available',
      blockedReason: null,
      blockedObs: null,
      blockedBy: null,
      blockedAt: null,
      blockLogId: null,
      novedades: [newNovedad, ...(unblockingBed.bed.novedades || [])]
    });

    const unblockedAtIso = now.toISOString();
    const bedId = `Hab. ${unblockingBed.roomId} — Cama ${unblockingBed.bed.id}`;

    // 1. Actualizar Firestore directamente usando el blockLogId guardado en la cama
    //    Este es el método principal y confiable — no depende de búsquedas en memoria
    const directBlockLogId = unblockingBed.bed.blockLogId;
    if (onUpdateBlockLog && directBlockLogId) {
      onUpdateBlockLog(directBlockLogId, { unblockedAt: unblockedAtIso });
    }

    // 2. Fallback: buscar por nombre de cama en el array en memoria para cerrar
    //    cualquier registro adicional que no tenga unblockedAt (registros huérfanos previos)
    if (setBlockLog) {
      setBlockLog(prev => {
        const updated = [...(prev || [])];
        let closedAny = false;
        updated.forEach((r, idx) => {
          if (r.cama === bedId && !r.unblockedAt) {
            // Evitar duplicar el update del registro ya cerrado por el método directo
            if (r.id !== directBlockLogId && onUpdateBlockLog) {
              onUpdateBlockLog(r.id, { unblockedAt: unblockedAtIso });
            }
            updated[idx] = { ...r, unblockedAt: unblockedAtIso };
            closedAny = true;
          }
        });
        if (!closedAny && !directBlockLogId) {
          console.warn('[Dashboard] handleUnblockConfirm: no se encontró registro activo para cerrar en', bedId);
        }
        return updated;
      });
    }

    toast.success(`Cama ${unblockingBed.bed.id} desbloqueada y disponible`);
    setUnblockingBed(null);
  };

  const updateBedState = (roomId, bedId, updates) => {
    // Usar función updater con deep clone para sincronización correcta entre usuarios
    // Retorna la Promise de Firebase para que el llamador pueda awaitearlo
    return setBedsData(prev => {
      const next = JSON.parse(JSON.stringify(prev));
      for (const floor in next) {
        if (!next[floor] || typeof next[floor] !== 'object' || Array.isArray(next[floor])) continue;
        for (const sector in next[floor]) {
          if (!Array.isArray(next[floor][sector])) continue;
          next[floor][sector] = next[floor][sector].map(room => {
            if (String(room.roomId) === String(roomId)) {
              return {
                ...room,
                beds: room.beds.map(bed => {
                  if (String(bed.id) === String(bedId)) {
                    const { id: _ignoreUpdateId, ...safeUpdates } = updates || {};
                    return { ...bed, ...safeUpdates, id: bed.id };
                  }
                  return bed;
                })
              };
            }
            return room;
          });
        }
      }
      return JSON.parse(JSON.stringify(next));
    });
  };

  const handleSaveNovedad = async (roomId, bedId, newEntry) => {
    let targetBed = null;
    let targetFloor = '';
    let targetSector = '';
    for (const floor in bedsData) {
      if (typeof bedsData[floor] !== 'object') continue;
      for (const sector in bedsData[floor]) {
        if (!Array.isArray(bedsData[floor][sector])) continue;
        const room = bedsData[floor][sector].find(r => String(r.roomId) === String(roomId));
        if (room) {
          targetBed = room.beds?.find(b => String(b.id) === String(bedId));
          if (targetBed) {
            targetFloor = floor;
            targetSector = sector;
            break;
          }
        }
      }
      if (targetBed) break;
    }

    // Guardar EXCLUSIVAMENTE en la colección independiente 'procedures' de Firestore (sin escribir en beds)
    if (onAddProcedure) {
      try {
        const activeBed = targetBed || (editingGrdBed?.bed && String(editingGrdBed.bed.id) === String(bedId) ? editingGrdBed.bed : null);
        const effectiveAssignedAt = activeBed?.assignedAt || newEntry.assignedAt || new Date().toISOString();
        const procDoc = {
          id: String(newEntry.id || `proc_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`),
          bedId: String(bedId),
          roomId: String(roomId),
          floor: targetFloor || activeBed?.floor || '',
          sector: targetSector || activeBed?.sector || '',
          patientName: activeBed?.patient || activeBed?.patientName || activeBed?.nombre || newEntry.patientName || '',
          rut: activeBed?.rut || activeBed?.run || newEntry.rut || '',
          assignedAt: effectiveAssignedAt,
          fecha: newEntry.fecha || new Date().toLocaleString('es-CL'),
          createdAt: newEntry.createdAt || new Date().toISOString(),
          usuario: newEntry.usuario || user?.name || user?.username || 'Personal Clínico',
          userId: newEntry.userId || user?.id || user?.firebaseUid || null,
          username: newEntry.username || user?.username || null,
          rol: newEntry.rol || user?.role || 'Clínico',
          contenido: newEntry.contenido || '',
          tipo: 'procedimiento'
        };
        const saved = await onAddProcedure(procDoc);
        const resolvedDoc = saved || procDoc;
        setActiveBedProcedures(prev => [resolvedDoc, ...(prev || [])]);
        if (editingGrdBed?.bed) {
          const cleanRut = (editingGrdBed.bed.rut || editingGrdBed.bed.run || '').replace(/[^0-9kK]/g, '').toLowerCase();
          const cacheKey = cleanRut ? `rut_${cleanRut}` : `bed_${roomId}_${bedId}_${effectiveAssignedAt}`;
          const currentCached = proceduresCacheRef.current.get(cacheKey) || [];
          proceduresCacheRef.current.set(cacheKey, [resolvedDoc, ...currentCached]);
        }
        return resolvedDoc;
      } catch (procErr) {
        console.error('[Dashboard] Error al registrar procedure en Firestore:', procErr);
        throw procErr;
      }
    }
  };

  const handleDischarge = (roomId, bedId) => {
    let targetBed = null;
    for (const floor in bedsData) {
      for (const sector in bedsData[floor]) {
        const room = bedsData[floor][sector].find(r => r.roomId === roomId);
        if (room) {
          targetBed = room.beds.find(b => b.id === bedId);
          break;
        }
      }
      if (targetBed) break;
    }
    if (targetBed) {
      setDischargingPatient({ roomId, bed: targetBed });
    }
  };

  const handleDischargeWaiting = (patient) => {
    const mockBed = {
      ...patient,
      id: patient.id,
      roomId: 'Espera',
      patient: patient.name,
      rut: patient.rut || '—',
      age: patient.age ?? '—',
      sex: patient.sexo || patient.sex || '—',
      prevision: patient.prevision || '—',
      diagnosis: patient.diagnosis || '—',
      requestedAt: patient.requestedAt || new Date().toISOString(),
      originalWaitingRequest: patient,
      isWaiting: true
    };
    setDischargingPatient({ roomId: 'Espera', bed: mockBed, isWaiting: true });
  };

  const handleDischargeConfirm = async (formData) => {
    if (!dischargingPatient) return;
    const { roomId, bed } = dischargingPatient;
    const bedId = bed.id;

    if (dischargingPatient.isWaiting) {
      const orig = bed.originalWaitingRequest || bed;

      const dischargeRecord = {
        ...orig,
        id: `wait_dis_${bedId}`,
        _logId: `log-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,
        _loggedAt: new Date().toISOString(),
        _source: 'waitingList',
        piso: '—',
        sector: '—',
        habitacion: 'Lista de Espera',
        cama: '—',
        bedType: orig.bedTypeRequired || orig.bedType || '—',
        patient: orig.name || orig.patient,
        rut: orig.rut || '',
        age: orig.age || '',
        sex: orig.sexo || orig.sex || '',
        prevision: orig.prevision || '',
        diagnosis: orig.diagnosis || '',
        requestedAt: orig.requestedAt || new Date().toISOString(),
        originalWaitingRequest: orig,
        dischargeAt: formData.fechaAlta || new Date().toISOString(),
        cleaningAt: formData.fechaAlta || new Date().toISOString(),
        destino: formData.destino || 'No definido',
        establecimientoRed: formData.establecimientoRed || '',
        otroEstablecimientoDetalle: formData.otroEstablecimientoDetalle || '',
        redPrivadaDetalle: formData.redPrivadaDetalle || '',
        observaciones: formData.observaciones || '',
        isWaitingListDischarge: true
      };

      // 1. Guardar primero en colección discharges de Firestore con respaldo completo
      if (onAddDischarge) {
        try {
          await onAddDischarge(dischargeRecord);
        } catch (err) {
          console.error('[Dashboard] Error al registrar alta de lista de espera en Firestore:', err);
          toast.error(`No se pudo registrar el alta en el servidor: ${err.message || 'Permisos insuficientes o sesión expirada'}`);
          return;
        }
      }

      // 2. Compatibilidad con estado anterior
      if (setWaitingListDischarges) {
        setWaitingListDischarges(prev => [...(Array.isArray(prev) ? prev : []), dischargeRecord]);
      }
      if (setDischargesLog) {
        setDischargesLog(prev => [dischargeRecord, ...(Array.isArray(prev) ? prev : [])]);
      }

      // 3. Remove from waiting list atómicamente
      deleteFirestoreDoc('waitingList', bedId).catch(e => console.warn(e));
      if (setWaitingList) setWaitingList(prev => prev.filter(p => p.id !== bedId));

      // Si es HODOM desde Lista de Espera, enviar también la solicitud HODOM
      if (formData.destino === 'Hospitalización domiciliaria' && onHodomSubmit && formData.hodomData) {
        onHodomSubmit(formData.hodomData);
      }

      // 4. Si el paciente estaba en espera intermedia en SAIP / Pabellón-Recuperación, liberar el cupo automáticamente
      if (orig.ubicacionIntermedia?.unitId && onReleaseIntermediateUnit) {
        onReleaseIntermediateUnit(orig.ubicacionIntermedia.unitId, {
          destinoRetiro: `Egreso desde Lista de Espera (${formData.destino || 'Sin destino'})`,
          observacionesSalida: formData.observaciones || 'Liberado automáticamente al egresar de Lista de Espera.',
          registradoPor: user?.name || user?.username || 'Usuario',
          skipWaitingListClear: true
        }).catch(err => console.warn('[Dashboard] Aviso al liberar cupo intermedio tras egreso:', err));
      }

      toast.success(`Egreso de lista de espera registrado para ${bed.patient}`);
      setDischargingPatient(null);
      return;
    }

    // ── Buscar piso y sector de la cama para el log ──
    let logPiso = '—', logSector = '—';
    for (const floor in bedsData) {
      let found = false;
      for (const sector in bedsData[floor]) {
        const room = bedsData[floor][sector].find(r => r.roomId === roomId);
        if (room) { logPiso = floor; logSector = sector; found = true; break; }
      }
      if (found) break;
    }

    // ── Snapshot limpio del alta ──
    const effectiveDischargeIso = formData.fechaAlta || new Date().toISOString();
    const closedMovimientosIntermedios = Array.isArray(bed.movimientosIntermedios)
      ? bed.movimientosIntermedios.map(m =>
          !m.exitedAt
            ? { ...m, exitedAt: effectiveDischargeIso, exitReason: `Alta Médica (${formData.destino || 'Sin destino'})` }
            : m
        )
      : [];
    // eslint-disable-next-line no-unused-vars
    const { dischargeHistory: _dh, previousPatient: _pp, lastDischarge: _ld, ...bedDataOnly } = bed;
    const cleanDischargeRecord = {
      ...bedDataOnly,
      id: `dis_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,
      _dischargeId: Date.now(),
      _logId: `log-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,
      _loggedAt: new Date().toISOString(),
      _source: 'cama',
      piso: logPiso,
      sector: logSector,
      habitacion: roomId,
      cama: bedId,
      bedType: bed.tag || bed.type || '',
      ubicacionIntermedia: null,
      movimientosIntermedios: closedMovimientosIntermedios,
      notasIntermedias: Array.isArray(bed.notasIntermedias) ? bed.notasIntermedias : [],
      destino: formData.destino,
      establecimientoRed: formData.establecimientoRed || '',
      otroEstablecimientoDetalle: formData.otroEstablecimientoDetalle || '',
      redPrivadaDetalle: formData.redPrivadaDetalle || '',
      observaciones: formData.observaciones || '',
      cleaningAt: effectiveDischargeIso,
      dischargeAt: effectiveDischargeIso
    };

    // 1. Guardar en colección permanente discharges de Firestore
    if (onAddDischarge) {
      try {
        await onAddDischarge(cleanDischargeRecord);
      } catch (err) {
        console.error('[Dashboard] Error al registrar alta médica en Firestore:', err);
        toast.error(`No se pudo registrar el alta en el servidor: ${err.message || 'Permisos insuficientes o sesión expirada'}`);
        return;
      }
    }

    // 2. Compatibilidad con estado dischargesLog
    if (setDischargesLog) {
      setDischargesLog(prev => [cleanDischargeRecord, ...(Array.isArray(prev) ? prev : [])]);
    }

    const previousPatientInfo = {
      patient: bed.patient,
      rut: bed.rut,
      cleaningAt: new Date().toISOString(),
      _dischargeId: cleanDischargeRecord._dischargeId,
      dischargeDocId: cleanDischargeRecord.id
    };

    if (formData.destino === 'Hospitalización domiciliaria') {
      updateBedState(roomId, bedId, {
        status: 'pending_hodom',
        ubicacionIntermedia: null,
        movimientosIntermedios: closedMovimientosIntermedios,
        previousPatient: previousPatientInfo
      });

      if (onHodomSubmit && formData.hodomData) {
        onHodomSubmit(formData.hodomData);
      }
    } else {
      updateBedState(roomId, bedId, {
        status: 'cleaning',
        patient: null,
        rut: null,
        age: null,
        fechaNacimiento: null,
        sex: null,
        prevision: null,
        comuna: null,
        medicoSol: null,
        especialidadMedico: null,
        requisitosUGP: null,
        reqEnfermeria: null,
        procedimientosPendientes: null,
        aislamiento: null,
        servicioSol: null,
        destino: null,
        prioridad: null,
        diagnosis: null,
        dxPrincipal: null,
        dxCie10: null,
        dxGrupo: null,
        secondaryCodes: [],
        grdId: null,
        grdName: null,
        projectedDays: null,
        assignedAt: null,
        projectedReleaseDate: null,
        waitMinutes: null,
        info: null,
        especialidadTratante: null,
        severity: null,
        interconsultas: [],
        novedades: [],
        evolutions: [],
        ubicacionIntermedia: null,
        movimientosIntermedios: [],
        notasIntermedias: [],
        previousPatient: previousPatientInfo,
        originalWaitingRequest: null
      });
    }

    // Si el paciente acostado estaba simultáneamente en SAIP / Pabellón-Recuperación, liberar ese cupo automáticamente
    if (bed.ubicacionIntermedia?.unitId && onReleaseIntermediateUnit) {
      onReleaseIntermediateUnit(bed.ubicacionIntermedia.unitId, {
        destinoRetiro: `Alta Médica desde Cama DEIS (${formData.destino || 'Sin destino'})`,
        observacionesSalida: formData.observaciones || 'Liberado automáticamente al registrar Alta Médica de cama DEIS.',
        registradoPor: user?.name || user?.username || 'Usuario',
        skipBedClear: true
      }).catch(err => console.warn('[Dashboard] Aviso al liberar cupo intermedio tras alta de cama:', err));
    }

    toast.success(`Alta médica registrada para ${cleanDischargeRecord.patient || bed.patient}. Cama enviada a aseo.`);
    setDischargingPatient(null);
  };

  // Movimiento intermedio desde Lista de Espera o desde Cama DEIS hacia SAIP / Pabellón-Recuperación
  const handleMovementConfirm = async (movementData) => {
    if (!dischargingPatient) return;

    if (dischargingPatient.isWaiting) {
      if (!onMoveWaitingIntermediate) return;
      const orig = dischargingPatient.bed.originalWaitingRequest || dischargingPatient.bed;
      try {
        await onMoveWaitingIntermediate(orig, movementData);
        if (movementData.action === 'clear') {
          toast.success(`${orig.name || orig.patient} retornó a espera estándar en Urgencia (mantiene tiempo de espera DEIS).`);
        } else {
          toast.success(`Movimiento registrado: ${orig.name || orig.patient} en espera física en ${movementData.sector} (mantiene espera por cama DEIS).`);
        }
        setDischargingPatient(null);
      } catch (err) {
        console.error('[Dashboard] Error registrando movimiento intermedio:', err);
        toast.error('No se pudo registrar el movimiento intermedio.');
      }
      return;
    }

    if (!onMoveInpatientIntermediate) return;
    const { roomId, bed } = dischargingPatient;
    try {
      await onMoveInpatientIntermediate(roomId, bed, movementData);
      if (movementData.action === 'clear') {
        toast.success(`${bed.patient} retornó a su Cama DEIS (Hab ${roomId} — Cama ${bed.id}). Cupo intermedio liberado.`);
      } else {
        toast.success(`${bed.patient} derivado a ${movementData.sector} conservando su Cama DEIS (Hab ${roomId} — Cama ${bed.id}) y días de estadía.`);
      }
      setDischargingPatient(null);
    } catch (err) {
      console.error('[Dashboard] Error registrando movimiento intermedio de paciente acostado:', err);
      toast.error('No se pudo registrar el movimiento intermedio.');
    }
  };

  const handleUndoDischarge = async (roomId, bedId) => {
    let targetBed = null;
    for (const floor in bedsData) {
      for (const sector in bedsData[floor]) {
        const room = bedsData[floor][sector].find(r => String(r.roomId) === String(roomId));
        if (room) {
          targetBed = room.beds.find(b => String(b.id) === String(bedId));
          break;
        }
      }
      if (targetBed) break;
    }

    if (!targetBed || !targetBed.previousPatient) {
      toast.error('No se encontró información del paciente previo para esta cama.');
      return;
    }

    const patientName = targetBed.previousPatient.patient || targetBed.previousPatient.nombre || 'el paciente';
    if (!window.confirm(`¿Está seguro de que desea revocar el alta de ${patientName} y volver a acostarlo en la cama ${bedId}?`)) {
      return;
    }

    const { id: _ignoreId, dischargeDocId, _dischargeId, ...cleanPrevData } = targetBed.previousPatient;

    // Buscar el registro completo de alta en dischargesLog para restaurar todos los datos clínicos
    let fullDischargeData = null;
    if (dischargeDocId && Array.isArray(dischargesLog)) {
      fullDischargeData = dischargesLog.find(d => d.id === dischargeDocId || d._logId === dischargeDocId);
    }
    if (!fullDischargeData && targetBed.previousPatient.rut && Array.isArray(dischargesLog)) {
      const cleanRutTarget = String(targetBed.previousPatient.rut).replace(/[^0-9kK]/g, '').toUpperCase();
      fullDischargeData = dischargesLog.find(d => String(d.rut || d.run || '').replace(/[^0-9kK]/g, '').toUpperCase() === cleanRutTarget);
    }

    // Marcar como revertido en Firestore
    const targetDocId = dischargeDocId || fullDischargeData?.id;
    if (targetDocId && onUpdateDischarge) {
      try {
        await onUpdateDischarge(targetDocId, {
          _reverted: true,
          _revertedAt: new Date().toISOString()
        });
      } catch (err) {
        console.warn('Aviso: no se pudo actualizar documento de alta:', err.message);
      }
    }

    const restoredBed = {
      ...cleanPrevData,
      ...(fullDischargeData ? {
        patient: fullDischargeData.patient || fullDischargeData.nombre || cleanPrevData.patient,
        rut: fullDischargeData.rut || fullDischargeData.run || cleanPrevData.rut,
        diagnosis: fullDischargeData.diagnosis || (fullDischargeData.diagnosticos ? [fullDischargeData.diagnosticos] : []),
        dxPrincipal: fullDischargeData.dxPrincipal || null,
        dxCie10: fullDischargeData.dxCie10 || null,
        age: fullDischargeData.age || fullDischargeData.edad || cleanPrevData.age,
        fechaNacimiento: fullDischargeData.fechaNacimiento || null,
        sex: fullDischargeData.sex || null,
        prevision: fullDischargeData.prevision || null,
        comuna: fullDischargeData.comuna || null,
        especialidadTratante: Array.isArray(fullDischargeData.especialidadTratante) ? fullDischargeData.especialidadTratante : (fullDischargeData.especialidadTratante ? [String(fullDischargeData.especialidadTratante)] : []),
        assignedAt: fullDischargeData.fechaIngreso || fullDischargeData.admissionDate || cleanPrevData.assignedAt || new Date().toISOString(),
        admissionDate: fullDischargeData.fechaIngreso || fullDischargeData.admissionDate || null,
        interconsultas: fullDischargeData.interconsultas || [],
        evolutions: fullDischargeData.evolutions || []
      } : {}),
      status: 'occupied',
      cleaningAt: null,
      previousPatient: null
    };

    updateBedState(roomId, bedId, restoredBed);
    toast.success(`Alta de la cama ${bedId} revocada exitosamente; paciente ${patientName} restaurado.`);
  };

  const handleUndoAssignment = async (roomId, bedId) => {
    let targetBed = null;
    for (const floor in bedsData) {
      for (const sector in bedsData[floor]) {
        const room = bedsData[floor][sector].find(r => r.roomId === roomId);
        if (room) {
          targetBed = room.beds.find(b => b.id === bedId);
          break;
        }
      }
      if (targetBed) break;
    }

    if (targetBed) {
      if (!window.confirm('¿Está seguro de que desea revocar el acueste de este paciente y devolverlo a la lista de espera?')) {
        return;
      }

      const nowIsoUndo = new Date().toISOString();
      const closedUndoMovs = Array.isArray(targetBed.movimientosIntermedios)
        ? targetBed.movimientosIntermedios.map(m =>
            !m.exitedAt ? { ...m, exitedAt: nowIsoUndo, exitReason: 'Revocación de Acueste (Retorno a Lista de Espera)' } : m
          )
        : [];
      const baseRequestToRestore = targetBed.originalWaitingRequest || {
        id: targetBed.rut ? `W-${targetBed.rut}` : `W-${Date.now()}`,
        name: targetBed.patient || 'Paciente Sin Nombre',
        age: parseInt(targetBed.age) || 0,
        fechaNacimiento: targetBed.fechaNacimiento || '',
        requestedAt: targetBed.assignedAt || nowIsoUndo,
        diagnosis: targetBed.diagnosis || 'Sin diagnóstico principal',
        priority: targetBed.prioridad || 3,
        origin: targetBed.servicioSol || 'Urgencia',
        bedTypeRequired: targetBed.tag || targetBed.type || 'Cuidados Medios',
        ticket: targetBed.ticket || `REQ-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 900) + 100}`,
        rut: targetBed.rut || '',
        sexo: targetBed.sex || '',
        prevision: targetBed.prevision || '',
        comuna: targetBed.comuna || '',
        medicoSol: targetBed.medicoSol || '',
        especialidadMedico: targetBed.especialidadMedico || '',
        especialidadTratante: targetBed.especialidadTratante || [],
        requisitosUGP: targetBed.requisitosUGP || '',
        reqEnfermeria: targetBed.reqEnfermeria || '',
        procedimientosPendientes: targetBed.procedimientosPendientes || '',
        aislamiento: targetBed.aislamiento || null,
        evolutions: targetBed.evolutions || [
          {
            id: Date.now().toString(),
            timestamp: new Date().toLocaleString('es-CL'),
            user: user?.name || 'Sistema',
            role: user?.role || 'Gestor',
            note: '↩️ Acueste revocado - Paciente devuelto a la lista de espera'
          }
        ]
      };
      const requestToRestore = {
        ...baseRequestToRestore,
        ubicacionIntermedia: null,
        movimientosIntermedios: closedUndoMovs.length > 0 ? closedUndoMovs : (baseRequestToRestore.movimientosIntermedios || []),
        notasIntermedias: Array.isArray(targetBed.notasIntermedias) ? targetBed.notasIntermedias : (baseRequestToRestore.notasIntermedias || [])
      };

      // Primero liberar la cama; solo si tiene éxito, agregar a waitingList
      const clearUpdates = {
        status: 'available',
        patient: null,
        rut: null,
        age: null,
        fechaNacimiento: null,
        sex: null,
        prevision: null,
        comuna: null,
        medicoSol: null,
        especialidadMedico: null,
        requisitosUGP: null,
        reqEnfermeria: null,
        procedimientosPendientes: null,
        aislamiento: null,
        servicioSol: null,
        destino: null,
        prioridad: null,
        diagnosis: null,
        grdId: null,
        grdName: null,
        severity: null,
        projectedDays: null,
        assignedAt: null,
        projectedReleaseDate: null,
        waitMinutes: null,
        info: null,
        especialidadTratante: null,
        ubicacionIntermedia: null,
        movimientosIntermedios: [],
        notasIntermedias: [],
        originalWaitingRequest: null
      };

      const success = await setBedsData(prev => {
        const next = JSON.parse(JSON.stringify(prev));
        for (const f in next) {
          if (typeof next[f] !== 'object') continue;
          for (const s in next[f]) {
            if (!Array.isArray(next[f][s])) continue;
            next[f][s] = next[f][s].map(room => {
              if (room.roomId === roomId) {
                return {
                  ...room,
                  beds: room.beds.map(bed => bed.id === bedId ? { ...bed, ...clearUpdates } : bed)
                };
              }
              return room;
            });
          }
        }
        return JSON.parse(JSON.stringify(next));
      });

      if (success !== false) {
        if (targetBed.ubicacionIntermedia?.unitId && onReleaseIntermediateUnit) {
          onReleaseIntermediateUnit(targetBed.ubicacionIntermedia.unitId, {
            destinoRetiro: 'Revocación de Acueste (Retorno a Lista de Espera)',
            observacionesSalida: 'Cupo intermedio liberado al revocar acueste de cama DEIS.',
            registradoPor: user?.name || user?.username || 'Gestor',
            skipBedClear: true,
            skipWaitingListClear: true
          }).catch(err => console.warn('[Dashboard] Aviso liberando cupo intermedio tras revocar acueste:', err));
        }
        addFirestoreDoc('waitingList', requestToRestore).catch(e => console.warn(e));
        if (setWaitingList) setWaitingList(prev => [...prev, requestToRestore]);
        toast.success('Acueste revocado; paciente devuelto a la lista de espera');
      } else {
        console.error('[Dashboard] ❌ Revocación fallida: no se pudo liberar la cama.');
        toast.error('Error al revocar el acueste. Por favor intente nuevamente.');
      }
    }
  };

  const handleInterconsultaConfirm = (formData) => {
    if (!requestingIC) return;
    const { roomId, bed } = requestingIC;
    const bedId = bed.id;

    const newIC = {
      id: `ic-${Date.now()}`,
      especialidadDestino: formData.especialidadDestino,
      tipoRequerimiento: formData.tipoRequerimiento,
      profesionalDeriva: formData.profesionalDeriva || 'Dr. Médico Tratante',
      solicitadaAt: new Date().toISOString(),
      resumenHistoria: formData.resumenHistoria,
      estado: 'pendiente',
      priorizacion: formData.priorizacion
    };

    setBedsData(prev => {
      const next = JSON.parse(JSON.stringify(prev));
      const floors = ['piso4', 'piso3', 'piso2'];
      for (const f of floors) {
        if (!next[f]) continue;
        for (const s in next[f]) {
          next[f][s] = next[f][s].map(room => {
            if (room.roomId === roomId) {
              return {
                ...room,
                beds: room.beds.map(b => {
                  if (b.id === bedId) {
                    const currentICs = b.interconsultas || [];
                    const now = new Date();
                    const formattedDate = `${now.getDate().toString().padStart(2, '0')}/${(now.getMonth() + 1).toString().padStart(2, '0')}/${now.getFullYear()} ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

                    if (onAddProcedure) {
                      onAddProcedure({
                        id: `proc_${Date.now()}_ic`,
                        bedId: String(b.id),
                        roomId: String(roomId),
                        floor: f,
                        sector: s,
                        patientName: b.patient || '',
                        rut: b.rut || '',
                        assignedAt: b.assignedAt || now.toISOString(),
                        fecha: formattedDate,
                        createdAt: now.toISOString(),
                        usuario: formData.profesionalDeriva || user?.name || 'Médico Tratante',
                        rol: user?.role || 'Médico',
                        contenido: `Interconsulta ${formData.priorizacion ? formData.priorizacion.toLowerCase() : ''} a la especialidad de ${formData.especialidadDestino}.`,
                        tipo: 'interconsulta'
                      }).catch(err => console.warn('[Dashboard] Error al registrar procedure de IC:', err));
                    }

                    const icEvolution = {
                      id: Date.now().toString(),
                      timestamp: formattedDate,
                      user: formData.profesionalDeriva || user?.name || 'Médico Tratante',
                      role: user?.roleName || user?.role || 'Médico',
                      note: `🩺 Interconsulta ${formData.priorizacion ? formData.priorizacion.toLowerCase() : ''} solicitada a ${formData.especialidadDestino}.`
                    };

                    return {
                      ...b,
                      interconsultas: [...currentICs, newIC],
                      evolutions: [icEvolution, ...(b.evolutions || [])]
                    };
                  }
                  return b;
                })
              };
            }
            return room;
          });
        }
      }
      return next;
    });

    toast.success(`Interconsulta solicitada a ${formData.especialidadDestino}`);
    setRequestingIC(null);
  };

  const handleFinishCleaning = (roomId, bedId) => {
    updateBedState(roomId, bedId, { 
      status: 'available',
      patient: null,
      nombreSocial: null,
      rut: null,
      age: null,
      fechaNacimiento: null,
      sex: null,
      prevision: null,
      comuna: null,
      medicoSol: null,
      especialidadMedico: null,
      requisitosUGP: null,
      reqEnfermeria: null,
      procedimientosPendientes: null,
      aislamiento: null,
      servicioSol: null,
      destino: null,
      prioridad: null,
      diagnosis: null,
      dxPrincipal: null,
      dxCie10: null,
      dxGrupo: null,
      secondaryCodes: [],
      grdId: null,
      grdName: null,
      severity: null,
      projectedDays: null,
      assignedAt: null,
      projectedReleaseDate: null,
      waitMinutes: null,
      info: null,
      especialidadTratante: null,
      originalWaitingRequest: null,
      interconsultas: [],
      novedades: [],
      evolutions: [],
      ubicacionIntermedia: null,
      movimientosIntermedios: [],
      notasIntermedias: [],
      previousPatient: null,
      cleaningAt: null
    });
  };

  const handleTransfer = (sourceRoomId, sourceBedId, targetRoomId, targetBedId, newGrdData, transferType = 'libre') => {
    let sourceBedInfo = null;
    let targetBedInfo = null;

    // First pass: find source and target bed infos (read-only from current state)
    for (const floor in bedsData) {
      for (const sector in bedsData[floor]) {
        const sourceRoom = bedsData[floor][sector].find(r => String(r.roomId) === String(sourceRoomId));
        if (sourceRoom) {
          const sBed = sourceRoom.beds.find(b => String(b.id) === String(sourceBedId));
          if (sBed) sourceBedInfo = JSON.parse(JSON.stringify(sBed));
        }
        const targetRoom = bedsData[floor][sector].find(r => String(r.roomId) === String(targetRoomId));
        if (targetRoom) {
          const tBed = targetRoom.beds.find(b => String(b.id) === String(targetBedId));
          if (tBed) targetBedInfo = JSON.parse(JSON.stringify(tBed));
        }
      }
    }

    if (!sourceBedInfo || !targetBedInfo) return;

    // Apply the updated GRD data to the source info before transferring
    if (newGrdData) {
      sourceBedInfo.grdId = newGrdData.grdId;
      sourceBedInfo.grdName = newGrdData.grdName;
      sourceBedInfo.severity = newGrdData.severity;
      sourceBedInfo.projectedDays = newGrdData.projectedDays;
      sourceBedInfo.diagnosis = newGrdData.diagnosis;
      sourceBedInfo.rut = newGrdData.rut;
      sourceBedInfo.nombreSocial = newGrdData.nombreSocial || sourceBedInfo.nombreSocial || null;
      sourceBedInfo.comuna = newGrdData.comuna;
      sourceBedInfo.prevision = newGrdData.prevision;
      sourceBedInfo.especialidadTratante = newGrdData.especialidadTratante;
      sourceBedInfo.aislamiento = newGrdData.aislamiento;
      sourceBedInfo.destino = newGrdData.destino;
      if (newGrdData.interconsultas) {
        sourceBedInfo.interconsultas = newGrdData.interconsultas;
      }
    }

    // Register transfer history logs
    if (onAddTransfers) {
      const formatDateToDDMMYYYY = (dateVal) => {
        if (!dateVal) return '—';
        try {
          const d = new Date(dateVal);
          if (!isNaN(d.getTime())) {
            const day = String(d.getDate()).padStart(2, '0');
            const month = String(d.getMonth() + 1).padStart(2, '0');
            const year = d.getFullYear();
            return `${day}-${month}-${year}`;
          }
        } catch (_err) {
          // ignore invalid date
        }
        return '—';
      };

      const parseEntryDate = (entry) => {
        const idNum = Number(entry.id);
        if (!isNaN(idNum) && idNum > 1000000000000) {
          return new Date(idNum);
        }
        const dateStr = entry.fecha || entry.timestamp || entry.solicitadaAt || entry.cleaningAt || entry.assignedAt;
        if (dateStr) {
          const cleaned = dateStr.replace(/-/g, '/');
          const d = new Date(cleaned);
          if (!isNaN(d.getTime())) return d;
        }
        return new Date(0);
      };

      const newTransfersList = [];

      const sourceService = sourceBedInfo.destino || sourceBedInfo.tag || sourceBedInfo.type || 'No definido';
      const targetService = targetBedInfo.destino || targetBedInfo.tag || targetBedInfo.type || 'No definido';

      // Calculate source estada
      let estadaSource = '—';
      const admDateSource = sourceBedInfo.admissionDate || sourceBedInfo.assignedAt;
      if (admDateSource) {
        try {
          const date = new Date(admDateSource);
          if (!isNaN(date.getTime())) {
            const diffTime = Math.abs(new Date() - date);
            estadaSource = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + ' días';
          }
        } catch (_err) {
          // ignore invalid date
        }
      }

      // Diagnostics source
      let dxListSource = [];
      if (sourceBedInfo.diagnosis) {
        if (Array.isArray(sourceBedInfo.diagnosis)) {
          dxListSource = [...dxListSource, ...sourceBedInfo.diagnosis];
        } else {
          dxListSource.push(sourceBedInfo.diagnosis);
        }
      }
      if (sourceBedInfo.dxPrincipal) dxListSource.push(sourceBedInfo.dxPrincipal);
      if (sourceBedInfo.diagnostics && Array.isArray(sourceBedInfo.diagnostics)) {
        dxListSource = [...dxListSource, ...sourceBedInfo.diagnostics];
      }
      const uniqueDxSource = [...new Set(dxListSource.filter(Boolean))].join(' | ');

      // Specialties source
      let specsSource = [];
      if (sourceBedInfo.especialidadTratante) {
        if (Array.isArray(sourceBedInfo.especialidadTratante)) {
          specsSource = [...specsSource, ...sourceBedInfo.especialidadTratante];
        } else {
          specsSource.push(sourceBedInfo.especialidadTratante);
        }
      }
      if (sourceBedInfo.specialty) specsSource.push(sourceBedInfo.specialty);
      const uniqueSpecsSource = [...new Set(specsSource.filter(Boolean))].join(', ');

      // Precautions source
      let precautionsSource = [];
      if (sourceBedInfo.aislamiento) {
        if (Array.isArray(sourceBedInfo.aislamiento)) {
          precautionsSource = [...sourceBedInfo.aislamiento];
        } else {
          precautionsSource = [sourceBedInfo.aislamiento];
        }
      }
      const precStrSource = precautionsSource.length > 0 ? precautionsSource.join(', ') : 'Ninguna';

      // Format actualizacion source
      let updatesSource = [];
      if (sourceBedInfo.evolutions && Array.isArray(sourceBedInfo.evolutions)) {
        sourceBedInfo.evolutions.forEach(ev => {
          if (ev.note) {
            updatesSource.push({
              texto: `Evolución: ${ev.note}`,
              fecha: formatDateToDDMMYYYY(ev.timestamp),
              rawDate: parseEntryDate(ev)
            });
          }
        });
      }
      if (sourceBedInfo.novedades && Array.isArray(sourceBedInfo.novedades)) {
        sourceBedInfo.novedades.forEach(nov => {
          if (nov.contenido) {
            updatesSource.push({
              texto: nov.contenido,
              fecha: formatDateToDDMMYYYY(nov.fecha),
              rawDate: parseEntryDate(nov)
            });
          }
        });
      }
      updatesSource.sort((a, b) => b.rawDate - a.rawDate);
      if (updatesSource.length === 0) {
        const fallbackDate = sourceBedInfo.updatedAt || sourceBedInfo.assignedAt;
        updatesSource.push({
          texto: 'Ingreso registrado',
          fecha: formatDateToDDMMYYYY(fallbackDate),
          rawDate: fallbackDate ? new Date(fallbackDate) : new Date()
        });
      }

      newTransfersList.push({
        id: `transfer-src-${Date.now()}-${Math.random()}`,
        fechaTraslado: new Date().toISOString(),
        nombre: sourceBedInfo.patient || 'Desconocido',
        run: sourceBedInfo.rut || '—',
        edad: formatAgeDetailed(sourceBedInfo.fechaNacimiento, sourceBedInfo.age || sourceBedInfo.edad),
        comuna: sourceBedInfo.comuna || '—',
        prevision: sourceBedInfo.prevision || '—',
        servicioOrigen: sourceService,
        salaOrigen: sourceRoomId,
        camaOrigen: sourceBedId,
        servicioDestino: targetService,
        salaDestino: targetRoomId,
        camaDestino: targetBedId,
        estada: estadaSource,
        fechaIngreso: admDateSource ? new Date(admDateSource).toISOString() : '—',
        precauciones: precStrSource,
        diagnosticos: uniqueDxSource || 'No registrado',
        especialidades: uniqueSpecsSource || 'No asignada',
        actualizacion: updatesSource
      });

      if (transferType === 'enroque' && targetBedInfo && targetBedInfo.patient) {
        // Calculate target estada
        let estadaTarget = '—';
        const admDateTarget = targetBedInfo.admissionDate || targetBedInfo.assignedAt;
        if (admDateTarget) {
          try {
            const date = new Date(admDateTarget);
            if (!isNaN(date.getTime())) {
              const diffTime = Math.abs(new Date() - date);
              estadaTarget = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + ' días';
            }
          } catch (_err) {
            // ignore invalid date
          }
        }

        // Diagnostics target
        let dxListTarget = [];
        if (targetBedInfo.diagnosis) {
          if (Array.isArray(targetBedInfo.diagnosis)) {
            dxListTarget = [...dxListTarget, ...targetBedInfo.diagnosis];
          } else {
            dxListTarget.push(targetBedInfo.diagnosis);
          }
        }
        if (targetBedInfo.dxPrincipal) dxListTarget.push(targetBedInfo.dxPrincipal);
        if (targetBedInfo.diagnostics && Array.isArray(targetBedInfo.diagnostics)) {
          dxListTarget = [...dxListTarget, ...targetBedInfo.diagnostics];
        }
        const uniqueDxTarget = [...new Set(dxListTarget.filter(Boolean))].join(' | ');

        // Specialties target
        let specsTarget = [];
        if (targetBedInfo.especialidadTratante) {
          if (Array.isArray(targetBedInfo.especialidadTratante)) {
            specsTarget = [...specsTarget, ...targetBedInfo.especialidadTratante];
          } else {
            specsTarget.push(targetBedInfo.especialidadTratante);
          }
        }
        if (targetBedInfo.specialty) specsTarget.push(targetBedInfo.specialty);
        const uniqueSpecsTarget = [...new Set(specsTarget.filter(Boolean))].join(', ');

        // Precautions target
        let precautionsTarget = [];
        if (targetBedInfo.aislamiento) {
          if (Array.isArray(targetBedInfo.aislamiento)) {
            precautionsTarget = [...targetBedInfo.aislamiento];
          } else {
            precautionsTarget = [targetBedInfo.aislamiento];
          }
        }
        const precStrTarget = precautionsTarget.length > 0 ? precautionsTarget.join(', ') : 'Ninguna';

        // Format actualizacion target
        let updatesTarget = [];
        if (targetBedInfo.evolutions && Array.isArray(targetBedInfo.evolutions)) {
          targetBedInfo.evolutions.forEach(ev => {
            if (ev.note) {
              updatesTarget.push({
                texto: `Evolución: ${ev.note}`,
                fecha: formatDateToDDMMYYYY(ev.timestamp),
                rawDate: parseEntryDate(ev)
              });
            }
          });
        }
        if (targetBedInfo.novedades && Array.isArray(targetBedInfo.novedades)) {
          targetBedInfo.novedades.forEach(nov => {
            if (nov.contenido) {
              updatesTarget.push({
                texto: nov.contenido,
                fecha: formatDateToDDMMYYYY(nov.fecha),
                rawDate: parseEntryDate(nov)
              });
            }
          });
        }
        updatesTarget.sort((a, b) => b.rawDate - a.rawDate);
        if (updatesTarget.length === 0) {
          const fallbackDate = targetBedInfo.updatedAt || targetBedInfo.assignedAt;
          updatesTarget.push({
            texto: 'Ingreso registrado',
            fecha: formatDateToDDMMYYYY(fallbackDate),
            rawDate: fallbackDate ? new Date(fallbackDate) : new Date()
          });
        }

        newTransfersList.push({
          id: `transfer-tgt-${Date.now()}-${Math.random()}`,
          fechaTraslado: new Date().toISOString(),
          nombre: targetBedInfo.patient || 'Desconocido',
          run: targetBedInfo.rut || '—',
          edad: formatAgeDetailed(targetBedInfo.fechaNacimiento, targetBedInfo.age || targetBedInfo.edad),
          comuna: targetBedInfo.comuna || '—',
          prevision: targetBedInfo.prevision || '—',
          servicioOrigen: targetService,
          salaOrigen: targetRoomId,
          camaOrigen: targetBedId,
          servicioDestino: sourceService,
          salaDestino: sourceRoomId,
          camaDestino: sourceBedId,
          estada: estadaTarget,
          fechaIngreso: admDateTarget ? new Date(admDateTarget).toISOString() : '—',
          precauciones: precStrTarget,
          diagnosticos: uniqueDxTarget || 'No registrado',
          especialidades: uniqueSpecsTarget || 'No asignada',
          actualizacion: updatesTarget
        });
      }

      onAddTransfers(newTransfersList);
    }

    // Second pass: apply the swap or transfer using updater + deep clone
    setBedsData(prev => {
      const next = JSON.parse(JSON.stringify(prev));
      for (const floor in next) {
        if (typeof next[floor] !== 'object') continue;
        for (const sector in next[floor]) {
          if (!Array.isArray(next[floor][sector])) continue;
          let sectorRooms = next[floor][sector];

          const sRoomIndex = sectorRooms.findIndex(r => String(r.roomId) === String(sourceRoomId));
          if (sRoomIndex !== -1) {
            const room = sectorRooms[sRoomIndex];
            const bIndex = room.beds.findIndex(b => String(b.id) === String(sourceBedId));
            if (bIndex !== -1) {
              if (transferType === 'enroque') {
                const targetEvol = {
                  id: Date.now().toString(),
                  timestamp: new Date().toLocaleString('es-CL'),
                  user: user?.name || 'Gestor de Camas',
                  role: user?.roleName || user?.role || 'Gestor de Camas',
                  note: `🔄 Traslado por enroque hacia Sala ${sourceRoomId} — Cama ${sourceBedId}`
                };
                const {
                  id: _id,
                  type: _t,
                  tag: _tg,
                  canonicalId: _cid,
                  bedNumber: _bn,
                  roomId: _rm,
                  floor: _fl,
                  sector: _sc,
                  dischargeHistory: _dh,
                  previousPatient: _pp,
                  ...targetPatientData
                } = targetBedInfo;
                room.beds[bIndex] = {
                  id: room.beds[bIndex].id,
                  type: room.beds[bIndex].type,
                  tag: room.beds[bIndex].tag,
                  ...targetPatientData,
                  novedades: targetBedInfo.novedades || [],
                  interconsultas: targetBedInfo.interconsultas || [],
                  evolutions: [targetEvol, ...(targetBedInfo.evolutions || [])],
                  transferAt: new Date().toISOString()
                };
              } else {
                room.beds[bIndex] = {
                  id: room.beds[bIndex].id,
                  type: room.beds[bIndex].type,
                  tag: room.beds[bIndex].tag,
                  status: 'cleaning',
                  patient: null,
                  nombreSocial: null,
                  rut: null,
                  age: null,
                  fechaNacimiento: null,
                  sex: null,
                  prevision: null,
                  comuna: null,
                  medicoSol: null,
                  especialidadMedico: null,
                  requisitosUGP: null,
                  reqEnfermeria: null,
                  procedimientosPendientes: null,
                  aislamiento: null,
                  servicioSol: null,
                  destino: null,
                  prioridad: null,
                  diagnosis: null,
                  dxPrincipal: null,
                  dxCie10: null,
                  dxGrupo: null,
                  secondaryCodes: [],
                  grdId: null,
                  grdName: null,
                  severity: null,
                  projectedDays: null,
                  assignedAt: null,
                  projectedReleaseDate: null,
                  waitMinutes: null,
                  info: null,
                  especialidadTratante: null,
                  originalWaitingRequest: null,
                  interconsultas: [],
                  novedades: [],
                  evolutions: [],
                  ubicacionIntermedia: null,
                  movimientosIntermedios: [],
                  notasIntermedias: [],
                  previousPatient: null,
                  cleaningAt: new Date().toISOString()
                };
              }
            }
          }

          const tRoomIndex = sectorRooms.findIndex(r => String(r.roomId) === String(targetRoomId));
          if (tRoomIndex !== -1) {
            const room = sectorRooms[tRoomIndex];
            const bIndex = room.beds.findIndex(b => String(b.id) === String(targetBedId));
            if (bIndex !== -1) {
              const sourceEvol = {
                id: (Date.now() + 1).toString(),
                timestamp: new Date().toLocaleString('es-CL'),
                user: user?.name || 'Gestor de Camas',
                role: user?.roleName || user?.role || 'Gestor de Camas',
                note: `🔄 Traslado ${transferType === 'enroque' ? 'por enroque ' : ''}desde Sala ${sourceRoomId} Cama ${sourceBedId} hacia Sala ${targetRoomId} Cama ${targetBedId}`
              };
              const {
                id: _id,
                type: _t,
                tag: _tg,
                canonicalId: _cid,
                bedNumber: _bn,
                roomId: _rm,
                floor: _fl,
                sector: _sc,
                dischargeHistory: _dh,
                previousPatient: _pp,
                ...sourcePatientData
              } = sourceBedInfo;
              room.beds[bIndex] = {
                id: room.beds[bIndex].id,
                type: room.beds[bIndex].type,
                tag: room.beds[bIndex].tag,
                ...sourcePatientData,
                interconsultas: sourceBedInfo.interconsultas || [],
                novedades: sourceBedInfo.novedades || [],
                evolutions: [sourceEvol, ...(sourceBedInfo.evolutions || [])],
                status: 'occupied',
                transferAt: new Date().toISOString()
              };
            }
          }
        }
      }
      return JSON.parse(JSON.stringify(next));
    });

    // Si alguno de los pacientes trasladados se encontraba simultáneamente en SAIP / Pabellón, actualizar su referencia de cama DEIS
    if (onSyncIntermediateBedRef) {
      if (sourceBedInfo.ubicacionIntermedia?.unitId) {
        onSyncIntermediateBedRef(sourceBedInfo.ubicacionIntermedia.unitId, {
          roomId: String(targetRoomId),
          bedId: String(targetBedId),
          bedType: targetBedInfo.tag || targetBedInfo.type || ''
        }).catch(err => console.warn('[Dashboard] Aviso sincronizando bedRef tras traslado:', err));
      }
      if (transferType === 'enroque' && targetBedInfo.ubicacionIntermedia?.unitId) {
        onSyncIntermediateBedRef(targetBedInfo.ubicacionIntermedia.unitId, {
          roomId: String(sourceRoomId),
          bedId: String(sourceBedId),
          bedType: sourceBedInfo.tag || sourceBedInfo.type || ''
        }).catch(err => console.warn('[Dashboard] Aviso sincronizando bedRef en enroque:', err));
      }
    }

    setEditingGrdBed(null);
  };

  const confirmGrdEdit = async (grdData, transferTarget) => {
    if (transferTarget) {
      handleTransfer(editingGrdBed.roomId, editingGrdBed.bed.id, transferTarget.roomId, transferTarget.bedId, grdData, transferTarget.type);
      toast.success('Traslado de cama registrado correctamente');
    } else {
      await updateBedState(editingGrdBed.roomId, editingGrdBed.bed.id, grdData);
      toast.success('Datos clínicos actualizados');
      setEditingGrdBed(null);
    }
  };

  const allBeds = [];
  Object.keys(bedsData).forEach(floor => {
    Object.keys(bedsData[floor]).forEach(sector => {
      bedsData[floor][sector].forEach(room => {
        room.beds.forEach(bed => {
          if (bed.status === 'available' || bed.status === 'occupied') {
            allBeds.push({
              id: bed.id,
              roomId: room.roomId,
              roomType: room.roomType,
              type: bed.type,
              tag: bed.tag,
              status: bed.status,
              patient: bed.patient,
              grdId: bed.grdId,
              floor: floor.replace('piso', 'Piso ')
            });
          }
        });
      });
    });
  });

  const formatFloor = (f) => f.replace('piso', 'Piso ');
  const formatSector = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const availableFloors = Object.keys(bedsData).sort((a, b) => a.localeCompare(b));
  const availableSectors = Array.from(new Set(Object.keys(bedsData).flatMap(floor => Object.keys(bedsData[floor]))))
    .sort((a, b) => {
      if (a.toLowerCase() === 'poniente') return -1;
      if (b.toLowerCase() === 'poniente') return 1;
      return a.localeCompare(b);
    });
  const sectorsToRender = selectedSector === 'todos' ? availableSectors : [selectedSector];
  const floorsToRender = selectedFloor === 'todos' ? availableFloors : [selectedFloor];

  return (
    <DndContext
      sensors={sensors}
      onDragStart={() => setIsDraggingActive(true)}
      onDragEnd={(event) => {
        setIsDraggingActive(false);
        handleDragEnd(event);
      }}
    >
      <div className={`main-layout ${!showFilters ? 'filters-hidden' : ''} ${!canViewWaitingList ? 'waiting-hidden' : ''} ${isDraggingActive ? 'dragging-active' : ''}`}>
        {showFilters && (
          <aside className="sidebar">
            <div className="glass-panel sidebar-section">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <h3 className="sidebar-title" style={{ marginBottom: 0 }}>Filtros de Dashboard</h3>
                <button
                  onClick={() => setShowFilters(false)}
                  className="glass-button"
                  style={{ padding: '6px' }}
                  title="Ocultar Filtros"
                >
                  <Filter size={16} />
                </button>
              </div>
              <div style={{ marginBottom: '20px' }}>
                <div className="sidebar-title" style={{ fontSize: '0.75rem', marginBottom: '12px', color: 'var(--accent-color)' }}>1. SELECCIÓN DE PISO</div>
                <div className="stack-group">
                  <button className={`stack-btn ${selectedFloor === 'todos' ? 'active' : ''}`} onClick={() => setSelectedFloor('todos')}>Todo el Hospital</button>
                  {availableFloors.map(floor => (
                    <button key={floor} className={`stack-btn ${selectedFloor === floor ? 'active' : ''}`} onClick={() => setSelectedFloor(floor)} style={{ textTransform: 'capitalize' }}>
                      {floor.replace('piso', 'Piso ')}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ marginBottom: '20px' }}>
                <div className="sidebar-title" style={{ fontSize: '0.75rem', marginBottom: '12px', color: 'var(--accent-color)' }}>2. VISTA DE SECTORES</div>
                <div className="stack-group">
                  <button className={`stack-btn ${selectedSector === 'todos' ? 'active' : ''}`} onClick={() => setSelectedSector('todos')}>Mostrar Ambos</button>
                  <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                    {availableSectors.map(sector => (
                      <button key={sector} className={`stack-btn ${selectedSector === sector ? 'active' : ''}`} onClick={() => setSelectedSector(sector)} style={{ flex: 1, textTransform: 'capitalize' }}>
                        {sector}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div style={{ marginBottom: '20px' }}>
                <div className="sidebar-title" style={{ fontSize: '0.75rem', marginBottom: '12px', color: 'var(--accent-color)' }}>3. ESTADO DE CAMA</div>
                <div className="stack-group" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '4px' }}>
                  <button className={`stack-btn ${statusFilter === 'todos' ? 'active' : ''}`} style={{ padding: '8px 2px', fontSize: '0.65rem' }} onClick={() => setStatusFilter('todos')}>Todas</button>
                  <button className={`stack-btn ${statusFilter === 'available' ? 'active' : ''}`} style={{ padding: '8px 2px', fontSize: '0.65rem' }} onClick={() => setStatusFilter('available')}>Disp.</button>
                  <button className={`stack-btn ${statusFilter === 'cleaning' ? 'active' : ''}`} style={{ padding: '8px 2px', fontSize: '0.65rem' }} onClick={() => setStatusFilter('cleaning')}>Aseo</button>
                  <button className={`stack-btn ${statusFilter === 'pending_hodom' ? 'active' : ''}`} style={{ padding: '8px 2px', fontSize: '0.65rem' }} onClick={() => setStatusFilter('pending_hodom')}>Pend. HODOM</button>
                  <button className={`stack-btn ${statusFilter === 'blocked' ? 'active' : ''}`} style={{ padding: '8px 2px', fontSize: '0.65rem' }} onClick={() => setStatusFilter('blocked')}>Bloq.</button>
                </div>
              </div>
              <div style={{ marginBottom: '20px' }}>
                <div className="sidebar-title" style={{ fontSize: '0.75rem', marginBottom: '12px', color: 'var(--accent-color)' }}>4. SERVICIO CLÍNICO</div>
                <select className="glass-input" style={{ width: '100%' }} value={serviceFilter} onChange={(e) => setServiceFilter(e.target.value)}>
                  <option value="todos">Todos los Servicios</option>
                  <option value="upc">UPC (UCI/UTI)</option>
                  <option value="gine/puerperio">GINE/PUERPERIO</option>
                  <option value="infantil">Infantil / Neo</option>
                  <option value="medios">Cuidados Medios</option>
                  <option value="basicos">Cuidados Básicos</option>
                </select>
              </div>
              {canSeeClinicalCard && (
                <>
                  <div>
                    <div className="sidebar-title" style={{ fontSize: '0.75rem', marginBottom: '12px', color: 'var(--accent-color)' }}>5. ESTADO ESTADÍA GRD</div>
                    <select className="glass-input" style={{ width: '100%' }} value={stayFilter} onChange={(e) => setStayFilter(e.target.value)}>
                      <option value="todos">Todos los Estados</option>
                      <option value="inlier">Inlier (Estándar)</option>
                      <option value="riesgo">Riesgo Outlier</option>
                      <option value="outlier">Outlier Superior (Rojo)</option>
                    </select>
                  </div>
                  <div style={{ marginTop: '20px' }}>
                    <div className="sidebar-title" style={{ fontSize: '0.75rem', marginBottom: '12px', color: 'var(--accent-color)' }}>6. IC PENDIENTES</div>
                    <select className="glass-input" style={{ width: '100%' }} value={icFilter} onChange={(e) => setIcFilter(e.target.value)}>
                      <option value="todos">Todas las Camas</option>
                      <option value="con_ic">Todas con IC Pendientes</option>
                      {Array.from(new Set(
                        Object.values(bedsData).flatMap(floor =>
                          Object.values(floor).flatMap(sector =>
                            sector.flatMap(room =>
                              room.beds.flatMap(bed =>
                                (bed.interconsultas || []).filter(ic => ic.estado === 'pendiente').map(ic => ic.especialidadDestino)
                              )
                            )
                          )
                        )
                      )).sort().map(esp => (
                        <option key={esp} value={`ic_${esp}`}>IC {esp}</option>
                      ))}
                    </select>
                  </div>
                  <div style={{ marginTop: '20px' }}>
                    <div className="sidebar-title" style={{ fontSize: '0.75rem', marginBottom: '12px', color: 'var(--accent-color)' }}>7. ESPECIALIDAD TRATANTE</div>
                    <MultiSearchableSelect
                      options={ESPECIALIDADES.map(e => ({ value: e, label: e }))}
                      value={espTratanteFilter}
                      onChange={setEspTratanteFilter}
                      placeholder="Filtrar especialidad..."
                      maxSelections={5}
                    />
                  </div>
                </>
              )}
            </div>
          </aside>
        )}

        <main>
          <div className="glass-panel" style={{ padding: '20px', marginBottom: '24px', display: 'flex', alignItems: 'center', gap: '12px', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              {!showFilters && (
                <button
                  onClick={() => setShowFilters(true)}
                  className="glass-button"
                  style={{ padding: '8px', marginRight: '8px' }}
                  title="Mostrar Filtros"
                >
                  <Filter size={20} />
                </button>
              )}
              <LayoutDashboard size={24} className="icon-logo" />
              <h2 style={{ fontSize: '1.25rem', fontWeight: 600 }}>
                Resumen <span style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>/ {selectedFloor === 'todos' ? 'Todo el Hospital' : formatFloor(selectedFloor)}</span>
              </h2>
            </div>
            {selectedPatient && (
              <div className="selection-badge glass-panel">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <User size={16} />
                  <span>Asignando: <strong>{selectedPatient.name}</strong></span>
                  <button onClick={() => setSelectedPatient(null)} className="clear-selection"><X size={14} /></button>
                </div>
              </div>
            )}
          </div>

          {floorsToRender.map((floor) => {
            let hasRoomsInFloor = false;
            const floorContent = sectorsToRender.map((sector) => {
              const allRoomsInSector = bedsData[floor]?.[sector] || [];
              const roomsWithFilteredBeds = allRoomsInSector.map(room => {
                const filteredBeds = room.beds.filter(bed => {
                  const matchStatus = statusFilter === 'todos' || bed.status === statusFilter;
                  let matchService = true;
                  if (serviceFilter !== 'todos') {
                    const type = (bed.tag || bed.type || '').toLowerCase();
                    if (serviceFilter === 'upc' && !type.includes('uci') && !type.includes('uti') && type !== 'upc') matchService = false;
                    else if (serviceFilter === 'infantil' && !type.includes('infantil') && !type.includes('neonatolog')) matchService = false;
                    else if (serviceFilter === 'gine/puerperio' && !type.includes('gine/puerperio')) matchService = false;
                    else if (serviceFilter === 'medios' && !type.includes('medios') && type !== 'cuidados medios') matchService = false;
                    else if (serviceFilter === 'basicos' && !type.includes('basico') && !type.includes('básicos')) matchService = false;
                  }
                  let matchStay = true;
                  if (stayFilter !== 'todos') {
                    matchStay = getBedStayStatus(bed) === stayFilter;
                  }
                  let matchIc = true;
                  if (icFilter !== 'todos') {
                    const pendingICs = (bed.interconsultas || []).filter(ic => ic.estado === 'pendiente');
                    if (icFilter === 'con_ic') {
                      matchIc = pendingICs.length > 0;
                    } else if (icFilter.startsWith('ic_')) {
                      const esp = icFilter.replace('ic_', '');
                      matchIc = pendingICs.some(ic => ic.especialidadDestino === esp);
                    }
                  }
                  let matchEspTratante = true;
                  if (espTratanteFilter.length > 0) {
                    if (!bed.especialidadTratante || bed.especialidadTratante.length === 0) {
                      matchEspTratante = false;
                    } else {
                      matchEspTratante = espTratanteFilter.some(esp => bed.especialidadTratante.includes(esp));
                    }
                  }
                  let matchSearch = true;
                  if (searchQuery) {
                    const bStr = [
                      bed.patient, bed.nombreSocial, bed.originalWaitingRequest?.nombreSocial, bed.rut, bed.diagnosis, bed.info, bed.grdName, bed.id, room.roomId,
                      ...(bed.especialidadTratante || []),
                      ...(bed.interconsultas?.map(ic => ic.especialidadDestino) || [])
                    ].filter(Boolean).join(' ');
                    matchSearch = matchesSearch(bStr, searchQuery);
                  }
                  return matchStatus && matchService && matchStay && matchIc && matchEspTratante && matchSearch;
                });
                return {
                  ...room,
                  beds: filteredBeds.sort((a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }))
                };
              }).filter(room => room.beds.length > 0)
                .sort((a, b) => String(a.roomId).localeCompare(String(b.roomId), undefined, { numeric: true }));
              if (roomsWithFilteredBeds.length === 0) return null;
              hasRoomsInFloor = true;
              return (
                <div key={`${floor}-${sector}`} style={{ marginBottom: '40px' }}>
                  {selectedSector === 'todos' && <h4 className="sector-label">Ala {formatSector(sector)}</h4>}
                  {roomsWithFilteredBeds.map((room) => (
                    <div key={room.roomId} className="glass-panel room-container" style={{ marginBottom: '16px' }}>
                      <div className="room-header"><div className="room-title">Hab. {room.roomId}</div></div>
                      <div className={`beds-grid ${room.roomId === '201' ? 'beds-grid-wrap-201' : ''}`}>
                        {room.beds.map((bed) => (
                          <DroppableBed
                            key={bed.id}
                            bed={bed}
                            room={room}
                            selectedPatient={selectedPatient}
                            onAssignPatient={handleAssignPatientClick}
                            onDischarge={handleDischarge}
                            onFinishCleaning={handleFinishCleaning}
                            onUndoDischarge={handleUndoDischarge}
                            onUndoAssignment={handleUndoAssignment}
                            onMarkHodomDoneByBed={onMarkHodomDoneByBed}
                            onEditGrd={(rId, b) => perms.open_case_modal && setEditingGrdBed({ roomId: rId, bed: b })}
                            onBlockBed={(rId, bId) => {
                              if (!perms.block_unblock_bed) return;
                              const roomData = bedsData[floor][sector].find(r => r.roomId === rId);
                              const bedData = roomData.beds.find(b => b.id === bId);
                              setBlockingBed({ roomId: rId, bed: bedData });
                            }}
                            onUnblockBed={(rId, bId) => {
                              if (!perms.block_unblock_bed) return;
                              const roomData = bedsData[floor][sector].find(r => r.roomId === rId);
                              const bedData = roomData.beds.find(b => b.id === bId);
                              setUnblockingBed({ roomId: rId, bed: bedData });
                            }}
                            userRole={user.role}
                            user={user}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              );
            });
            if (!hasRoomsInFloor) return null;
            return <div key={floor} style={{ marginBottom: '48px' }}><h3 className="floor-label">{formatFloor(floor)}</h3>{floorContent}</div>;
          })}
        </main>

        {canViewWaitingList && (
          <aside className="waiting-list-section">
            <div className="glass-panel sidebar-section">
              <WaitingList
                patients={waitingList}
                onSelectPatient={(p) => canAssignBed && setSelectedPatient(selectedPatient?.id === p.id ? null : p)}
                onViewPatient={onViewPatient}
                onEditPatient={onEditPatient}
                onDischargeWaiting={handleDischargeWaiting}
                onRequestIC={onRequestWaitingIC}
                selectedPatientId={selectedPatient?.id}
                userRole={userRole}
                searchQuery={searchQuery}
              />
            </div>
          </aside>
        )}

        {pendingAssignment && (
          <AssignmentModal
            patient={pendingAssignment.patient}
            bed={pendingAssignment}
            user={user}
            onConfirm={confirmAssignment}
            onClose={() => setPendingAssignment(null)}
          />
        )}

        {editingGrdBed && (
          <EditGrdModal
            bed={{ ...editingGrdBed.bed, roomId: editingGrdBed.roomId }}
            procedures={activeBedProcedures}
            isLoadingProcedures={loadingBedProcedures}
            allBeds={allBeds}
            user={user}
            onConfirm={confirmGrdEdit}
            onClose={() => setEditingGrdBed(null)}
            onSaveNovedad={(newEntry) => handleSaveNovedad(editingGrdBed.roomId, editingGrdBed.bed.id, newEntry)}
            onUpdateNovedad={async (id, updates) => {
              if (onUpdateProcedure) await onUpdateProcedure(id, updates);
              setActiveBedProcedures(prev => (prev || []).map(p => String(p.id) === String(id) ? { ...p, ...updates } : p));
              if (editingGrdBed?.bed) {
                const cleanRut = (editingGrdBed.bed.rut || editingGrdBed.bed.run || '').replace(/[^0-9kK]/g, '').toLowerCase();
                const cacheKey = cleanRut ? `rut_${cleanRut}` : `bed_${editingGrdBed.roomId}_${editingGrdBed.bed.id}_${editingGrdBed.bed.assignedAt || ''}`;
                const cached = proceduresCacheRef.current.get(cacheKey) || [];
                proceduresCacheRef.current.set(cacheKey, cached.map(p => String(p.id) === String(id) ? { ...p, ...updates } : p));
              }
            }}
            onDeleteNovedad={async (id) => {
              if (onDeleteProcedure) await onDeleteProcedure(id);
              setActiveBedProcedures(prev => (prev || []).filter(p => String(p.id) !== String(id)));
              if (editingGrdBed?.bed) {
                const cleanRut = (editingGrdBed.bed.rut || editingGrdBed.bed.run || '').replace(/[^0-9kK]/g, '').toLowerCase();
                const cacheKey = cleanRut ? `rut_${cleanRut}` : `bed_${editingGrdBed.roomId}_${editingGrdBed.bed.id}_${editingGrdBed.bed.assignedAt || ''}`;
                const cached = proceduresCacheRef.current.get(cacheKey) || [];
                proceduresCacheRef.current.set(cacheKey, cached.filter(p => String(p.id) !== String(id)));
              }
            }}
            onDischargeRequest={(b) => {
              setDischargingPatient({ roomId: editingGrdBed.roomId, bed: b });
              setEditingGrdBed(null);
            }}
            onRequestIC={(b) => {
              setRequestingIC({ roomId: editingGrdBed.roomId, bed: b });
              setEditingGrdBed(null);
            }}
            onFinishCleaning={(roomId, bedId) => {
              handleFinishCleaning(editingGrdBed.roomId, bedId);
              setEditingGrdBed(null);
            }}
          />
        )}

        {dischargingPatient && (
          <DischargeModal
            bed={{ ...dischargingPatient.bed, roomId: dischargingPatient.roomId }}
            isWaiting={Boolean(dischargingPatient.isWaiting)}
            bedsData={bedsData}
            user={user}
            postDischargeUnits={postDischargeUnits}
            onConfirm={handleDischargeConfirm}
            onMovementConfirm={handleMovementConfirm}
            onRequestAssignDeisBed={(patientObj, chosenBed) => {
              setDischargingPatient(null);
              setPendingAssignment({
                patient: patientObj,
                roomId: chosenBed.roomId,
                bedId: chosenBed.bedId,
                serviceMismatch: !chosenBed.isCompatible,
                bedType: chosenBed.bedType
              });
            }}
            onAddNote={onAddIntermediateNote}
            onDeleteNote={onDeleteIntermediateNote}
            onClose={() => setDischargingPatient(null)}
          />
        )}

        {requestingIC && (
          <InterconsultaModal
            bed={requestingIC.bed}
            onConfirm={handleInterconsultaConfirm}
            onClose={() => setRequestingIC(null)}
          />
        )}

        {viewingPatient && (
          <PatientDetailModal
            patient={viewingPatient}
            onClose={() => setViewingPatient(null)}
          />
        )}

        {blockingBed && (
          <BlockBedModal
            bed={blockingBed.bed}
            onConfirm={handleBlockConfirm}
            onClose={() => setBlockingBed(null)}
            user={user}
          />
        )}

        {unblockingBed && (
          <UnblockBedModal
            bed={unblockingBed.bed}
            onConfirm={handleUnblockConfirm}
            onClose={() => setUnblockingBed(null)}
            user={user}
          />
        )}
      </div>
    </DndContext>
  );
}

