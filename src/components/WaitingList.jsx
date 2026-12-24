import { useState, useEffect, useMemo } from 'react';
import { Clock, User, AlertCircle, CheckCircle, ArrowRightLeft, Stethoscope, ChevronDown, X } from 'lucide-react';
import { useDraggable } from '@dnd-kit/core';
import { SERVICIOS_SOLICITANTES, ESPECIALIDADES } from '../data/formData';
import cie10Data from '../data/cie10.json';
import { matchesSearch } from '../utils/search';
import { formatAgeDetailed } from '../utils/age';
import { INTERMEDIATE_SECTORS } from '../utils/postDischargeService';
import { getPermissions } from '../utils/permissions';

const calculateWaitTime = (requestedAt) => {
  const diff = Date.now() - new Date(requestedAt).getTime();
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  return { hours, minutes, totalHours: diff / (1000 * 60 * 60) };
};

const formatTime = (time) => {
  return `${time.hours}h ${time.minutes.toString().padStart(2, '0')}m`;
};

const getTierClass = (totalHours) => {
  if (totalHours >= 12) return 'tier-critical';
  if (totalHours >= 4) return 'tier-warning';
  return 'tier-standard';
};

function DraggablePatientCard({ patient, waitTime, isSelected, onSelect, onViewPatient, onEditPatient, onDischargeWaiting, onRequestIC, perms }) {
  const canAssign = perms.assign_bed_deis;
  const canEdit = perms.edit_waiting_patient;
  const canViewDetail = perms.open_waiting_detail;
  const canMovEgreso = perms.discharge_waiting_list || perms.move_waiting_to_intermediate;
  const canRequestIC = perms.request_ic_waiting;

  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `patient-${patient.id}`,
    data: { patient },
    disabled: !canAssign
  });

  const handleCardClick = (e) => {
    e.stopPropagation();
    if (canAssign && onSelect) onSelect(patient);
  };

  const handleCardDoubleClick = (e) => {
    e.stopPropagation();
    if (canEdit && onEditPatient) {
      onEditPatient(patient);
    } else if (canViewDetail && onViewPatient) {
      onViewPatient(patient);
    }
  };

  const tierClass = getTierClass(waitTime.totalHours);
  const style = transform ? {
    transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
  } : undefined;

  const intermediate = patient.ubicacionIntermedia || null;
  const isSaip = intermediate?.sector === INTERMEDIATE_SECTORS.SAIP;

  return (
    <article
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={handleCardClick}
      onDoubleClick={handleCardDoubleClick}
      className={`glass-panel waiting-card ${tierClass} ${isDragging ? 'dragging' : ''} ${isSelected ? 'selected' : ''}`}
    >
      <div className="waiting-card-header" style={{ position: 'relative' }}>
        <div className="wait-timer">
          <Clock size={14} />
          <span>{formatTime(waitTime)}</span>
        </div>
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          <div className={`priority-badge p-${patient.priority}`}>
            P{patient.priority}
          </div>
        </div>
      </div>

      {/* Distinción de ubicación intermedia física (SAIP / Pabellón-Recuperación) sin perder espera DEIS */}
      {intermediate && (
        <div
          className={`wl-intermediate-badge ${isSaip ? 'is-saip' : 'is-pabellon'}`}
          title={`Paciente esperando cama DEIS desde ${intermediate.unitLabel} (Piso 2 · No DEIS)`}
        >
          <span>{isSaip ? '🩺' : '🏥'}</span>
          <span>{intermediate.unitLabel} · En espera sin cama DEIS</span>
        </div>
      )}

      <div className="waiting-card-body">
        <div className="patient-main">
          <div className="patient-avatar-mini">
            <User size={14} />
          </div>
          <div className="patient-info-mini">
            <span className="p-name" style={{ marginRight: '4px' }}>{patient.name}</span>
            {patient.nombreSocial && (
              <div style={{ fontSize: '0.72rem', color: 'var(--accent)', fontWeight: 600, marginTop: '1px', marginBottom: '2px', lineHeight: 1.2 }}>
                <span style={{ opacity: 0.78, fontSize: '0.65rem', textTransform: 'uppercase' }}>N. Social: </span>{patient.nombreSocial}
              </div>
            )}
            <span className="p-age">{formatAgeDetailed(patient.fechaNacimiento, patient.age)} • {patient.origin}</span>
          </div>
        </div>

        <div className="diagnosis-box">
          <p className="diagnosis-text">{patient.dxPrincipal || (Array.isArray(patient.diagnosis) ? patient.diagnosis.join(' • ') : patient.diagnosis)}</p>
          {patient.especialidadTratante && (
            <p className="diagnosis-text" style={{ marginTop: '4px', color: 'var(--tone-info-text)', fontSize: '0.7rem', fontWeight: 600 }}>
              Tratante: {Array.isArray(patient.especialidadTratante) ? patient.especialidadTratante.join(' • ') : String(patient.especialidadTratante)}
            </p>
          )}
        </div>

        {(patient.dxCie10 || (patient.secondaryCodes && patient.secondaryCodes.length > 0)) && (
          <div style={{ fontSize: '0.65rem', color: 'var(--tone-warning-text)', fontWeight: 600, lineHeight: 1.3, marginBottom: '4px' }}>
            {[patient.dxCie10, ...(patient.secondaryCodes || [])].filter(Boolean).map(code => {
              const item = cie10Data.find(c => c.code === code);
              return item ? `${code} - ${item.desc}` : code;
            }).join(' • ')}
          </div>
        )}

        {(() => {
          const aislamientos = Array.isArray(patient.aislamiento)
            ? patient.aislamiento.filter(a => a && a !== 'Sin Precauciones' && a !== 'Requiere Aislamiento')
            : (patient.aislamiento && patient.aislamiento !== 'Sin Precauciones' && patient.aislamiento !== 'Requiere Aislamiento' ? [patient.aislamiento] : []);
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

        <div className="requirement-footer">
          <div className="bed-req">
            <span className="label">Requerido:</span>
            <span className="value">{patient.bedTypeRequired}</span>
          </div>
          {(canMovEgreso || canRequestIC || canEdit || canViewDetail) && (
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {canMovEgreso && (
                <button
                  type="button"
                  className="glass-button secondary"
                  style={{ padding: '4px 8px', fontSize: '0.72rem', position: 'relative', zIndex: 10, display: 'flex', alignItems: 'center', gap: '4px' }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); if (onDischargeWaiting) onDischargeWaiting(patient); }}
                  title="Registrar movimiento intermedio (SAIP / Pabellón-Recuperación) o Egreso de lista de espera"
                >
                  <ArrowRightLeft size={12} /> Mov. / Egreso
                </button>
              )}
              {canRequestIC && (
                <button
                  type="button"
                  className="glass-button"
                  style={{ padding: '4px 8px', fontSize: '0.72rem', position: 'relative', zIndex: 10, background: 'var(--tone-violet-bg)', color: 'var(--tone-violet-text)', borderColor: 'var(--tone-violet-border)', display: 'flex', alignItems: 'center', gap: '4px' }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); if (onRequestIC) onRequestIC(patient); }}
                  title="Interconsulta"
                >
                  <Stethoscope size={12} /> IC
                </button>
              )}
              {canEdit ? (
                <button
                  type="button"
                  className="glass-button"
                  style={{ padding: '4px 8px', fontSize: '0.72rem', position: 'relative', zIndex: 10, background: 'var(--accent-dim)', color: 'var(--accent)', borderColor: 'var(--accent-border)' }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); if (onEditPatient) onEditPatient(patient); }}
                >
                  Editar
                </button>
              ) : canViewDetail ? (
                <button
                  type="button"
                  className="glass-button"
                  style={{ padding: '4px 8px', fontSize: '0.72rem', position: 'relative', zIndex: 10, background: 'var(--surface-inset)', color: 'var(--text-primary)', borderColor: 'var(--border-light)' }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); if (onViewPatient) onViewPatient(patient); }}
                >
                  Ver ficha
                </button>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export default function WaitingList({
  patients,
  onSelectPatient,
  selectedPatientId,
  onViewPatient,
  onEditPatient,
  onDischargeWaiting,
  onRequestIC,
  userRole,
  searchQuery
}) {
  const [timers, setTimers] = useState({});
  const perms = getPermissions(userRole);

  // Filtros integrados
  const [locationFilter, setLocationFilter] = useState('todos'); // 'todos' | 'urgencia' | 'SAIP' | 'Pabellón / Recuperación'
  const [activeTier, setActiveTier] = useState('todos'); // 'critical' | 'warning' | 'standard' | 'todos'
  const [filterReq, setFilterReq] = useState('todos');
  const [filterServicio, setFilterServicio] = useState('todos');
  const [filterEspecialidad, setFilterEspecialidad] = useState('todos');

  useEffect(() => {
    const updateTimers = () => {
      const newTimers = {};
      patients.forEach(p => {
        newTimers[p.id] = calculateWaitTime(p.requestedAt);
      });
      setTimers(newTimers);
    };

    updateTimers();
    const interval = setInterval(updateTimers, 60000);
    return () => clearInterval(interval);
  }, [patients]);

  // Conteos por ubicación física de espera
  const locationCounts = useMemo(() => {
    let urgencia = 0;
    let saip = 0;
    let pabellon = 0;
    patients.forEach(p => {
      const sec = p.ubicacionIntermedia?.sector;
      if (sec === INTERMEDIATE_SECTORS.SAIP) saip++;
      else if (sec === INTERMEDIATE_SECTORS.PABELLON) pabellon++;
      else urgencia++;
    });
    return { total: patients.length, urgencia, saip, pabellon };
  }, [patients]);

  // Conteos por tramo horario
  const stats = useMemo(() => {
    return patients.reduce((acc, p) => {
      const wait = timers[p.id] || calculateWaitTime(p.requestedAt);
      if (wait.totalHours >= 12) acc.critical++;
      else if (wait.totalHours >= 4) acc.warning++;
      else acc.standard++;
      return acc;
    }, { critical: 0, warning: 0, standard: 0 });
  }, [patients, timers]);

  // Conteos por cama requerida (chips clicables)
  const reqStats = useMemo(() => {
    const map = {};
    patients.forEach(p => {
      const key = p.bedTypeRequired || 'Sin definir';
      map[key] = (map[key] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [patients]);

  const filteredPatients = useMemo(() => {
    return patients.filter(p => {
      if (searchQuery) {
        const pStr = [
          p.name, p.nombreSocial, p.rut, p.diagnosis, p.dxPrincipal, p.origin, p.bedTypeRequired,
          p.ubicacionIntermedia?.sector, p.ubicacionIntermedia?.unitLabel,
          ...(Array.isArray(p.especialidadTratante) ? p.especialidadTratante : [p.especialidadTratante])
        ].filter(Boolean).join(' ');
        if (!matchesSearch(pStr, searchQuery)) return false;
      }

      if (locationFilter === 'urgencia' && p.ubicacionIntermedia?.sector) return false;
      if (locationFilter === INTERMEDIATE_SECTORS.SAIP && p.ubicacionIntermedia?.sector !== INTERMEDIATE_SECTORS.SAIP) return false;
      if (locationFilter === INTERMEDIATE_SECTORS.PABELLON && p.ubicacionIntermedia?.sector !== INTERMEDIATE_SECTORS.PABELLON) return false;

      if (filterReq !== 'todos' && (p.bedTypeRequired || 'Sin definir') !== filterReq) return false;
      if (filterServicio !== 'todos' && p.origin !== filterServicio) return false;

      if (filterEspecialidad !== 'todos') {
        const specs = Array.isArray(p.especialidadTratante) ? p.especialidadTratante : [p.especialidadTratante];
        if (!specs.includes(filterEspecialidad)) return false;
      }

      if (activeTier !== 'todos') {
        const wait = timers[p.id] || calculateWaitTime(p.requestedAt);
        const tier = wait.totalHours >= 12 ? 'critical' : wait.totalHours >= 4 ? 'warning' : 'standard';
        if (tier !== activeTier) return false;
      }

      return true;
    });
  }, [patients, searchQuery, locationFilter, filterReq, filterServicio, filterEspecialidad, activeTier, timers]);

  const sortedPatients = useMemo(() => {
    return filteredPatients.toSorted((a, b) => {
      const timeA = new Date(a.requestedAt).getTime();
      const timeB = new Date(b.requestedAt).getTime();
      return timeA - timeB;
    });
  }, [filteredPatients]);

  const activeFilterCount = [locationFilter, activeTier, filterReq, filterServicio, filterEspecialidad].filter(v => v !== 'todos').length;
  const hasAdvancedFilter = filterServicio !== 'todos' || filterEspecialidad !== 'todos';

  const handleClearAllFilters = () => {
    setLocationFilter('todos');
    setActiveTier('todos');
    setFilterReq('todos');
    setFilterServicio('todos');
    setFilterEspecialidad('todos');
  };

  return (
    <div className="waiting-list-panel">
      {/* Cabecera compacta + indicador de filtro activo */}
      <div className="wl-header">
        <div className="wl-header-title">
          <span className="sidebar-title" style={{ margin: 0 }}>Pacientes en Espera</span>
          <span className="wl-count-pill">
            {activeFilterCount > 0 ? `${filteredPatients.length} / ${patients.length}` : patients.length}
          </span>
        </div>
        {activeFilterCount > 0 && (
          <button
            type="button"
            className="wl-clear-btn"
            onClick={handleClearAllFilters}
            title="Limpiar todos los filtros activos"
          >
            <X size={12} />
            <span>Limpiar ({activeFilterCount})</span>
          </button>
        )}
      </div>

      {/* 1. Segmentador rápido de Ubicación Física (Todos · Urgencia · SAIP · Pabellón) */}
      <div
        role="tablist"
        aria-label="Filtrar lista de espera por ubicación física"
        className="wl-location-tabs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={locationFilter === 'todos'}
          className="wl-loc-tab"
          onClick={() => setLocationFilter('todos')}
        >
          <span className="wl-loc-label">Todos</span>
          <span className="wl-loc-count">{locationCounts.total}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={locationFilter === 'urgencia'}
          className="wl-loc-tab"
          onClick={() => setLocationFilter('urgencia')}
        >
          <span className="wl-loc-label">Urgencia</span>
          <span className="wl-loc-count">{locationCounts.urgencia}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={locationFilter === INTERMEDIATE_SECTORS.SAIP}
          className="wl-loc-tab is-saip"
          onClick={() => setLocationFilter(INTERMEDIATE_SECTORS.SAIP)}
        >
          <span className="wl-loc-label">SAIP</span>
          <span className="wl-loc-count">{locationCounts.saip}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={locationFilter === INTERMEDIATE_SECTORS.PABELLON}
          className="wl-loc-tab is-pabellon"
          onClick={() => setLocationFilter(INTERMEDIATE_SECTORS.PABELLON)}
        >
          <span className="wl-loc-label">Pabellón</span>
          <span className="wl-loc-count">{locationCounts.pabellon}</span>
        </button>
      </div>

      {/* 2. Semáforo compacto de tiempos de espera */}
      <div className="wl-tier-strip" role="group" aria-label="Filtrar por tiempo de espera">
        <button
          type="button"
          className="wl-tier-pill tier-critical"
          aria-pressed={activeTier === 'critical'}
          onClick={() => setActiveTier(activeTier === 'critical' ? 'todos' : 'critical')}
        >
          <div className="wl-tier-top">
            <AlertCircle size={12} className="wl-tier-icon" />
            <span className="wl-tier-count">{stats.critical}</span>
          </div>
          <span className="wl-tier-label">&gt; 12h</span>
        </button>

        <button
          type="button"
          className="wl-tier-pill tier-warning"
          aria-pressed={activeTier === 'warning'}
          onClick={() => setActiveTier(activeTier === 'warning' ? 'todos' : 'warning')}
        >
          <div className="wl-tier-top">
            <Clock size={12} className="wl-tier-icon" />
            <span className="wl-tier-count">{stats.warning}</span>
          </div>
          <span className="wl-tier-label">4 – 12h</span>
        </button>

        <button
          type="button"
          className="wl-tier-pill tier-standard"
          aria-pressed={activeTier === 'standard'}
          onClick={() => setActiveTier(activeTier === 'standard' ? 'todos' : 'standard')}
        >
          <div className="wl-tier-top">
            <CheckCircle size={12} className="wl-tier-icon" />
            <span className="wl-tier-count">{stats.standard}</span>
          </div>
          <span className="wl-tier-label">&lt; 4h</span>
        </button>
      </div>

      {/* 3. Chips clicables de Cama Requerida (resumen + filtro 1 clic) */}
      {reqStats.length > 0 && (
        <div className="wl-req-section">
          <div className="wl-section-meta">
            <span>Cama Requerida</span>
            <span>{filterReq !== 'todos' ? 'Filtro activo' : 'Clic para filtrar'}</span>
          </div>
          <div className="wl-req-chips" role="group" aria-label="Filtrar por tipo de cama requerida">
            {reqStats.map(([req, count]) => (
              <button
                key={req}
                type="button"
                className="wl-req-chip"
                aria-pressed={filterReq === req}
                onClick={() => setFilterReq(filterReq === req ? 'todos' : req)}
              >
                <span>{req}</span>
                <strong>{count}</strong>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 4. Filtros avanzados plegables (Servicio Solicitante y Especialidad Tratante) */}
      <details className="wl-advanced-details" open={hasAdvancedFilter}>
        <summary className="wl-advanced-summary">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span>Servicio y Especialidad</span>
            {hasAdvancedFilter && <span className="wl-active-dot" aria-label="Filtro avanzado activo" />}
          </span>
          <ChevronDown size={14} className="wl-chevron" />
        </summary>
        <div className="wl-advanced-body">
          <div className="wl-select-group">
            <label htmlFor="wl-filter-servicio">Servicio Solicitante</label>
            <select
              id="wl-filter-servicio"
              name="wl-filter-servicio"
              className="glass-input wl-modern-select"
              value={filterServicio}
              onChange={e => setFilterServicio(e.target.value)}
            >
              <option value="todos">Todos los Servicios</option>
              {SERVICIOS_SOLICITANTES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="wl-select-group">
            <label htmlFor="wl-filter-especialidad">Especialidad Tratante</label>
            <select
              id="wl-filter-especialidad"
              name="wl-filter-especialidad"
              className="glass-input wl-modern-select"
              value={filterEspecialidad}
              onChange={e => setFilterEspecialidad(e.target.value)}
            >
              <option value="todos">Todas las Especialidades</option>
              {ESPECIALIDADES.map(e => <option key={e} value={e}>{e}</option>)}
            </select>
          </div>
        </div>
      </details>

      {/* 5. Tarjetas de pacientes */}
      <div className="waiting-cards-container">
        {sortedPatients.length === 0 ? (
          <div className="wl-empty-state">
            <span>No hay pacientes en espera con los filtros seleccionados.</span>
            {activeFilterCount > 0 && (
              <button type="button" className="wl-clear-btn" onClick={handleClearAllFilters}>
                Ver todos ({patients.length})
              </button>
            )}
          </div>
        ) : (
          sortedPatients.map(patient => (
            <DraggablePatientCard
              key={patient.id}
              patient={patient}
              waitTime={timers[patient.id] || calculateWaitTime(patient.requestedAt)}
              isSelected={selectedPatientId === patient.id}
              onSelect={onSelectPatient}
              onViewPatient={onViewPatient}
              onEditPatient={onEditPatient}
              onDischargeWaiting={onDischargeWaiting}
              onRequestIC={onRequestIC}
              perms={perms}
            />
          ))
        )}
      </div>
    </div>
  );
}
