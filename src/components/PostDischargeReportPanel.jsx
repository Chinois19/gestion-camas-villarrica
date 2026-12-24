import { useState, useMemo, useEffect } from 'react';
import {
  ShieldAlert, Search, Download, Printer, Calendar,
  Clock, AlertCircle, RefreshCw
} from 'lucide-react';
import * as XLSX from 'xlsx';
import './DatabasePanel.css';
import { matchesSearch } from '../utils/search';
import { toast } from 'sonner';
import {
  INTERMEDIATE_SECTORS,
  normalizePostDischargeUnits,
  fetchPostDischargeHistoryByRange,
  formatMonitoringDuration
} from '../utils/postDischargeService';
import { getPermissions } from '../utils/permissions';

const formatDateTime = (isoString) => {
  if (!isoString) return '—';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;
    return date.toLocaleString('es-CL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return isoString;
  }
};

const formatNotesTrail = (notes, fallbackText) => {
  if (Array.isArray(notes) && notes.length > 0) {
    return notes.map(n => `[${n.fecha}] ${n.usuario}: ${n.contenido}`).join(' || ');
  }
  return fallbackText || '';
};

export default function PostDischargeReportPanel({ postDischargeUnits = [], userRole }) {
  const hideClinicalSensitive = !getPermissions(userRole).view_bed_clinical_card;
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sectorFilter, setSectorFilter] = useState('all'); // all | SAIP | Recuperación
  const [searchTerm, setSearchTerm] = useState('');
  const [historyRecords, setHistoryRecords] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [lastDocsRead, setLastDocsRead] = useState(0);

  const hasDateRange = Boolean(startDate && endDate);

  const normalizedUnits = useMemo(
    () => normalizePostDischargeUnits(postDischargeUnits),
    [postDischargeUnits]
  );

  const activePatients = useMemo(() => {
    return normalizedUnits
      .filter(u => u.status === 'occupied' && u.patient)
      .filter(u => sectorFilter === 'all' || u.sector === sectorFilter);
  }, [normalizedUnits, sectorFilter]);

  const saipActiveCount = normalizedUnits.filter(u => u.sector === INTERMEDIATE_SECTORS.SAIP && u.status === 'occupied').length;
  const recActiveCount = normalizedUnits.filter(u => u.sector === INTERMEDIATE_SECTORS.PABELLON && u.status === 'occupied').length;

  // Consultar Firestore SOLO cuando el usuario define explícitamente un rango Desde–Hasta
  useEffect(() => {
    if (!startDate || !endDate) return;

    let cancelled = false;
    const loadHistory = async () => {
      setIsLoadingHistory(true);
      try {
        const { records, docsRead } = await fetchPostDischargeHistoryByRange(startDate, endDate);
        if (!cancelled) {
          setHistoryRecords(records);
          setLastDocsRead(docsRead);
        }
      } catch (err) {
        console.error('[PostDischargeReportPanel] Error consultando historial post-alta:', err);
        if (!cancelled) {
          toast.error('No se pudo consultar el historial de monitoreo post-alta.');
        }
      } finally {
        if (!cancelled) setIsLoadingHistory(false);
      }
    };

    loadHistory();

    return () => {
      cancelled = true;
    };
  }, [startDate, endDate]);

  const filteredHistory = useMemo(() => {
    if (!hasDateRange) return [];
    let list = historyRecords;
    if (sectorFilter !== 'all') {
      list = list.filter(r => r.sector === sectorFilter);
    }
    if (searchTerm.trim()) {
      list = list.filter(r => {
        const hay = hideClinicalSensitive
          ? `${r.sector || ''} ${r.unitLabel || ''} ${r.nombre || ''} ${r.rut || ''} ${r.origenAlta || ''} ${r.destinoRetiro || ''}`
          : `${r.sector || ''} ${r.unitLabel || ''} ${r.nombre || ''} ${r.rut || ''} ${r.origenAlta || ''} ${r.destinoRetiro || ''} ${r.dxPrincipal || ''} ${r.notasEnfermeria || ''} ${r.observacionesSalida || ''}`;
        return matchesSearch(hay, searchTerm);
      });
    }
    return list;
  }, [hasDateRange, historyRecords, sectorFilter, searchTerm, hideClinicalSensitive]);

  const handleExportExcel = () => {
    if (activePatients.length === 0 && filteredHistory.length === 0) {
      toast.warning('No hay registros de monitoreo post-alta para exportar.');
      return;
    }

    const wb = XLSX.utils.book_new();

    // Hoja 1: Pacientes presentes actualmente
    const activeHeaders = hideClinicalSensitive
      ? ['SECTOR (NO DEIS)', 'CUPO', 'TIPO ORIGEN', 'PACIENTE', 'RUT', 'EDAD', 'ORIGEN / CAMA DEIS', 'FECHA INGRESO A SALA', 'TIEMPO EN SALA']
      : ['SECTOR (NO DEIS)', 'CUPO', 'TIPO ORIGEN', 'PACIENTE', 'RUT', 'EDAD', 'ORIGEN / CAMA DEIS', 'DIAGNÓSTICO', 'FECHA INGRESO A SALA', 'TIEMPO EN SALA', 'NOTAS ENFERMERÍA / OBSERVACIONES'];
    const activeRows = activePatients.map(u => {
      const p = u.patient || {};
      const isInpatient = p.origenTipo === 'inpatient';
      if (hideClinicalSensitive) {
        return [
          u.sector, u.label,
          isInpatient ? 'Hospitalizado (Conserva Cama DEIS)' : 'Lista de Espera (Sin Cama DEIS)',
          p.nombre || '', p.rut || '', p.edad || '', p.origenAlta || '',
          formatDateTime(p.fechaIngresoPostAlta), formatMonitoringDuration(p.fechaIngresoPostAlta)
        ];
      }
      return [
        u.sector, u.label,
        isInpatient ? 'Hospitalizado (Conserva Cama DEIS)' : 'Lista de Espera (Sin Cama DEIS)',
        p.nombre || '', p.rut || '', p.edad || '', p.origenAlta || '',
        p.dxPrincipal || p.diagnostico || '', formatDateTime(p.fechaIngresoPostAlta),
        formatMonitoringDuration(p.fechaIngresoPostAlta),
        formatNotesTrail(p.notasIntermedias, p.notasEnfermeria || p.observaciones)
      ];
    });
    const wsActive = XLSX.utils.aoa_to_sheet([activeHeaders, ...activeRows]);
    wsActive['!cols'] = activeHeaders.map((_, i) => ({ wch: i === 2 || i === 3 || i === 7 || i === 10 ? 32 : 20 }));
    XLSX.utils.book_append_sheet(wb, wsActive, 'Presentes Actuales');

    // Hoja 2: Historial del periodo (si se consultó un rango)
    if (hasDateRange) {
      const histHeaders = hideClinicalSensitive
        ? ['SECTOR (NO DEIS)', 'CUPO', 'TIPO ORIGEN', 'PACIENTE', 'RUT', 'EDAD', 'ORIGEN / CAMA DEIS', 'FECHA INGRESO A SALA', 'FECHA SALIDA EFECTIVA', 'PERMANENCIA', 'DESTINO / RETORNO']
        : ['SECTOR (NO DEIS)', 'CUPO', 'TIPO ORIGEN', 'PACIENTE', 'RUT', 'EDAD', 'ORIGEN / CAMA DEIS', 'DIAGNÓSTICO', 'FECHA INGRESO A SALA', 'FECHA SALIDA EFECTIVA', 'PERMANENCIA', 'DESTINO / RETORNO', 'NOTAS / OBSERVACIONES'];
      const histRows = filteredHistory.map(r => (
        hideClinicalSensitive
          ? [
              r.sector || '', r.unitLabel || '',
              r.origenTipo === 'inpatient' ? 'Hospitalizado (Conserva Cama DEIS)' : 'Lista de Espera (Sin Cama DEIS)',
              r.nombre || '', r.rut || '', r.edad || '', r.origenAlta || '',
              formatDateTime(r.fechaIngresoPostAlta), formatDateTime(r.fechaSalidaEfectiva),
              formatMonitoringDuration(r.fechaIngresoPostAlta, r.fechaSalidaEfectiva), r.destinoRetiro || ''
            ]
          : [
              r.sector || '', r.unitLabel || '',
              r.origenTipo === 'inpatient' ? 'Hospitalizado (Conserva Cama DEIS)' : 'Lista de Espera (Sin Cama DEIS)',
              r.nombre || '', r.rut || '', r.edad || '', r.origenAlta || '',
              r.dxPrincipal || r.diagnostico || '', formatDateTime(r.fechaIngresoPostAlta),
              formatDateTime(r.fechaSalidaEfectiva),
              formatMonitoringDuration(r.fechaIngresoPostAlta, r.fechaSalidaEfectiva),
              r.destinoRetiro || '',
              [formatNotesTrail(r.notasIntermedias, r.notasEnfermeria), r.observacionesSalida].filter(Boolean).join(' | ')
            ]
      ));
      const wsHist = XLSX.utils.aoa_to_sheet([histHeaders, ...histRows]);
      wsHist['!cols'] = histHeaders.map((_, i) => ({ wch: i === 2 || i === 3 || i === 7 || i === 12 ? 32 : 20 }));
      XLSX.utils.book_append_sheet(wb, wsHist, 'Historial Periodo');
    }

    const suffix = hasDateRange ? `${startDate}_al_${endDate}` : new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `Resumen_SAIP_Pabellon_Recuperacion_${suffix}.xlsx`);
    toast.success('Informe SAIP / Pabellón-Recuperación (No DEIS) exportado a Excel');
  };

  return (
    <div className="database-panel-container">
      {/* Cabecera matizada para distinguir reporte NO DEIS */}
      <div
        className="database-header"
        style={{
          background: 'var(--surface-card)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '16px',
          padding: '16px 20px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div
            className="db-icon-wrapper"
            style={{
              background: 'var(--tone-violet-bg)',
              borderColor: 'var(--tone-violet-border)',
              color: 'var(--tone-violet-text)',
              boxShadow: 'none'
            }}
          >
            <ShieldAlert size={24} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h2 className="db-title" style={{ margin: 0 }}>Resumen SAIP / Pabellón-Recuperación</h2>
              <span
                style={{
                  background: 'var(--tone-warning-bg)',
                  color: 'var(--tone-warning-text)',
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  padding: '2px 8px',
                  borderRadius: '6px',
                  border: '1px solid var(--tone-warning-border)',
                  letterSpacing: '0.04em'
                }}
              >
                NO DEIS · TRAZABILIDAD INTERMEDIA
              </span>
            </div>
            <p className="db-subtitle" style={{ margin: '2px 0 0 0' }}>
              Pacientes en espera física en SAIP y Pabellón/Recuperación (Piso 2) e historial de trazabilidad por periodo, sin alterar las 125 camas DEIS
            </p>
          </div>
        </div>

        <div className="db-actions">
          <button
            className="glass-button primary"
            onClick={handleExportExcel}
          >
            <Download size={16} />
            <span>Exportar Excel</span>
          </button>
          <button className="glass-button" onClick={() => window.print()}>
            <Printer size={16} />
            <span>Imprimir</span>
          </button>
        </div>
      </div>

      {/* Bloque 1: Resumen de Pacientes Actualmente Presentes (Tiempo Real) */}
      <div className="glass-panel" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: 'var(--tone-violet-text)' }}>
              1. Pacientes Presentes Actualmente en SAIP / Pabellón-Recuperación (Tiempo Real)
            </h3>
            <p style={{ margin: '2px 0 0 0', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              SAIP: <strong style={{ color: 'var(--tone-violet-text)' }}>{saipActiveCount} / 4</strong> · Pabellón / Recuperación: <strong style={{ color: 'var(--tone-warning-text)' }}>{recActiveCount} / 4</strong> · Total presentes: <strong style={{ color: 'var(--text-primary)' }}>{saipActiveCount + recActiveCount} / 8</strong>
            </p>
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            {['all', INTERMEDIATE_SECTORS.SAIP, INTERMEDIATE_SECTORS.PABELLON].map(sec => (
              <button
                key={sec}
                type="button"
                className={`glass-button ${sectorFilter === sec ? 'primary' : ''}`}
                style={{ padding: '5px 12px', fontSize: '0.76rem' }}
                onClick={() => setSectorFilter(sec)}
              >
                {sec === 'all' ? 'Todos los sectores' : sec}
              </button>
            ))}
          </div>
        </div>

        {activePatients.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '18px', fontSize: '0.84rem', color: 'var(--text-secondary)', background: 'var(--surface-inset)', border: '1px solid var(--border-subtle)', borderRadius: '10px' }}>
            No hay pacientes actualmente en {sectorFilter === 'all' ? 'SAIP ni Pabellón / Recuperación' : sectorFilter}.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="db-table">
              <thead>
                <tr>
                  <th>Sector</th>
                  <th>Cupo</th>
                  <th>Condición</th>
                  <th>Paciente</th>
                  <th>RUT</th>
                  <th>Edad</th>
                  <th>Origen / Cama DEIS</th>
                  <th>Ingreso a Sala</th>
                  <th>Permanencia</th>
                  {!hideClinicalSensitive && <th>Notas / Observaciones</th>}
                </tr>
              </thead>
              <tbody>
                {activePatients.map(u => {
                  const p = u.patient || {};
                  const isInpatient = p.origenTipo === 'inpatient';
                  return (
                    <tr key={u.id}>
                      <td>
                        <span style={{
                          padding: '2px 8px',
                          borderRadius: '6px',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          background: u.sector === 'SAIP' ? 'var(--tone-violet-bg)' : 'var(--tone-warning-bg)',
                          color: u.sector === 'SAIP' ? 'var(--tone-violet-text)' : 'var(--tone-warning-text)',
                          border: `1px solid ${u.sector === 'SAIP' ? 'var(--tone-violet-border)' : 'var(--tone-warning-border)'}`
                        }}>
                          {u.sector}
                        </span>
                      </td>
                      <td style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{u.label}</td>
                      <td>
                        <span style={{
                          padding: '2px 7px',
                          borderRadius: '999px',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          background: isInpatient ? 'var(--tone-info-bg)' : 'var(--tone-neutral-bg)',
                          color: isInpatient ? 'var(--tone-info-text)' : 'var(--tone-neutral-text)',
                          border: `1px solid ${isInpatient ? 'var(--tone-info-border)' : 'var(--tone-neutral-border)'}`
                        }}>
                          {isInpatient ? '🛏️ En Acueste DEIS' : '⏳ Lista de Espera'}
                        </span>
                      </td>
                      <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{p.nombre || '—'}</td>
                      <td style={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{p.rut || '—'}</td>
                      <td>{p.edad || '—'}</td>
                      <td>{p.origenAlta || '—'}</td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem' }}>{formatDateTime(p.fechaIngresoPostAlta)}</td>
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--tone-warning-text)', fontWeight: 700 }}>
                        <Clock size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                        {formatMonitoringDuration(p.fechaIngresoPostAlta)}
                      </td>
                      {!hideClinicalSensitive && (
                        <td style={{ maxWidth: '280px', fontSize: '0.76rem' }}>
                          {Array.isArray(p.notasIntermedias) && p.notasIntermedias.length > 0
                            ? `(${p.notasIntermedias.length}) ${p.notasIntermedias[0].usuario}: ${p.notasIntermedias[0].contenido}`
                            : (p.notasEnfermeria || p.observaciones || '—')}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bloque 2: Barra de Rango de Fechas para Consulta Optimizada de Historial */}
      <div
        className="database-filter-bar glass-panel"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '16px',
          alignItems: 'center',
          padding: '12px 18px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--tone-violet-text)', fontWeight: 700, fontSize: '0.85rem' }}>
            <Calendar size={18} />
            <span>Historial por Periodo (Lectura Optimizada):</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Desde:</label>
            <input
              type="date"
              className="glass-input"
              style={{ padding: '6px 10px', fontSize: '0.85rem', width: 'auto' }}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Hasta:</label>
            <input
              type="date"
              className="glass-input"
              style={{ padding: '6px 10px', fontSize: '0.85rem', width: 'auto' }}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          {(startDate || endDate) && (
            <button
              type="button"
              className="glass-button"
              style={{ padding: '4px 10px', fontSize: '0.75rem' }}
              onClick={() => { setStartDate(''); setEndDate(''); }}
            >
              Limpiar
            </button>
          )}
        </div>

        {hasDateRange && (
          <div className="search-container" style={{ margin: 0, flex: 1, minWidth: '220px' }}>
            <Search size={16} color="var(--text-secondary)" />
            <input
              type="text"
              className="search-input"
              placeholder="Buscar en historial post-alta..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        )}

        {hasDateRange && !isLoadingHistory && (
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginLeft: 'auto' }}>
            <strong style={{ color: 'var(--tone-violet-text)' }}>{filteredHistory.length}</strong> registros ({lastDocsRead} {lastDocsRead === 1 ? 'mes consultado' : 'meses consultados'})
          </div>
        )}
      </div>

      {/* Tabla de Historial del Periodo */}
      <div className="database-table-wrapper glass-panel">
        {!hasDateRange ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '48px 20px', color: 'var(--text-secondary)', textAlign: 'center', gap: '10px' }}>
            <Calendar size={28} color="var(--tone-violet-text)" />
            <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--text-primary)' }}>Seleccione un rango de fechas para consultar el historial</h3>
            <p style={{ margin: 0, maxWidth: '460px', fontSize: '0.84rem', lineHeight: 1.5 }}>
              Para minimizar lecturas en la base de datos, el historial de retiros efectivos de SAIP y Recuperación solo se consulta para los meses comprendidos entre <strong>Desde</strong> y <strong>Hasta</strong>.
            </p>
          </div>
        ) : isLoadingHistory ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', padding: '48px 20px', color: 'var(--tone-violet-text)' }}>
            <RefreshCw size={18} className="animate-spin" />
            <span>Consultando historial del periodo...</span>
          </div>
        ) : filteredHistory.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '48px 20px', color: 'var(--text-secondary)', gap: '8px' }}>
            <AlertCircle size={28} color="var(--text-muted)" />
            <p style={{ margin: 0, fontSize: '0.9rem' }}>No se registraron salidas efectivas de SAIP / Recuperación en el periodo seleccionado.</p>
          </div>
        ) : (
          <table className="db-table">
            <thead>
              <tr>
                <th>Sector</th>
                <th>Cupo</th>
                <th>Condición</th>
                <th>Paciente</th>
                <th>RUT</th>
                <th>Edad</th>
                <th>Origen / Cama DEIS</th>
                <th>Ingreso a Sala</th>
                <th>Salida Efectiva</th>
                <th>Permanencia</th>
                <th>Destino / Retorno</th>
                {!hideClinicalSensitive && <th>Observaciones</th>}
              </tr>
            </thead>
            <tbody>
              {filteredHistory.map(r => {
                const isInpatient = r.origenTipo === 'inpatient';
                return (
                <tr key={r.id}>
                  <td>
                    <span style={{
                      padding: '2px 8px',
                      borderRadius: '6px',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      background: r.sector === 'SAIP' ? 'var(--tone-violet-bg)' : 'var(--tone-warning-bg)',
                      color: r.sector === 'SAIP' ? 'var(--tone-violet-text)' : 'var(--tone-warning-text)',
                      border: `1px solid ${r.sector === 'SAIP' ? 'var(--tone-violet-border)' : 'var(--tone-warning-border)'}`
                    }}>
                      {r.sector}
                    </span>
                  </td>
                  <td style={{ fontWeight: 600 }}>{r.unitLabel}</td>
                  <td>
                    <span style={{
                      padding: '2px 7px',
                      borderRadius: '999px',
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                      background: isInpatient ? 'var(--tone-info-bg)' : 'var(--tone-neutral-bg)',
                      color: isInpatient ? 'var(--tone-info-text)' : 'var(--tone-neutral-text)',
                      border: `1px solid ${isInpatient ? 'var(--tone-info-border)' : 'var(--tone-neutral-border)'}`
                    }}>
                      {isInpatient ? '🛏️ En Acueste DEIS' : '⏳ Lista de Espera'}
                    </span>
                  </td>
                  <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{r.nombre}</td>
                  <td style={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{r.rut || '—'}</td>
                  <td>{r.edad || '—'}</td>
                  <td>{r.origenAlta || '—'}</td>
                  <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem' }}>{formatDateTime(r.fechaIngresoPostAlta)}</td>
                  <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem', color: 'var(--tone-success-text)', fontWeight: 700 }}>{formatDateTime(r.fechaSalidaEfectiva)}</td>
                  <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{formatMonitoringDuration(r.fechaIngresoPostAlta, r.fechaSalidaEfectiva)}</td>
                  <td>{r.destinoRetiro || '—'}</td>
                  {!hideClinicalSensitive && (
                    <td style={{ maxWidth: '280px', fontSize: '0.76rem' }}>
                      {[formatNotesTrail(r.notasIntermedias, r.notasEnfermeria), r.observacionesSalida].filter(Boolean).join(' | ') || '—'}
                    </td>
                  )}
                </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
