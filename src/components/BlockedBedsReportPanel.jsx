import { useState, useMemo, useEffect } from 'react';
import { Lock, Download, Edit2, AlertTriangle, Filter, Search, RefreshCw, X, Save, CheckCircle } from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';
import './DatabasePanel.css';
import { getPermissions } from '../utils/permissions';

/* ─── Causales (must match BlockBedModal) ──────────────────────── */
const CAUSALES = [
  'Recursos Humanos',
  'Equipamiento Médico',
  'Infraestructura',
  'Causales asociadas al paciente Salud Mental',
  'Infecciones Asociadas a la Atención de la Salud',
];

/* ─── Helpers ───────────────────────────────────────────────────── */
const parseDate = (val) => {
  if (!val) return null;
  // dd/mm/yyyy hh:mm
  const m = String(val).match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
  if (m) return new Date(`${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:00`);
  try {
    const d = new Date(val);
    if (!isNaN(d)) return d;
  } catch {
    return null;
  }
  return null;
};

const fmtFull = (isoOrStr) => {
  const d = parseDate(isoOrStr);
  if (!d) return '—';
  return d.toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/* Cut-off: 17:00 of yesterday (local time) */
const getFreezeTimestamp = () => {
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(17, 0, 0, 0);
  return yesterday;
};

/* Is this record "frozen" (date ≤ 17:00 yesterday)? */
const isFrozen = (record) => {
  const d = parseDate(record.blockedAt);
  if (!d) return false;
  return d <= getFreezeTimestamp();
};

/* ─── Edit Modal ────────────────────────────────────────────────── */
function EditBlockModal({ record, onClose, onSave }) {
  const [form, setForm] = useState({
    causal: record.causal || '',
    observation: record.observation || '',
    cama: record.cama || '',
    servicio: record.servicio || '',
    blockedAt: record.blockedAt || '',
    unblockedAt: record.unblockedAt || '',
  });

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  return (
    <div className="modal-overlay" style={{ zIndex: 9999 }}>
      <div className="modal-content glass-panel" style={{
        width: 'min(96vw, 620px)',
        border: '1px solid var(--tone-danger-border)'
      }}>
        <div style={{ padding: '24px 28px' }}>
        {/* Warning banner */}
        <div style={{
          background: 'var(--tone-danger-bg)', border: '1px solid var(--tone-danger-border)',
          borderRadius: '10px', padding: '12px 16px', marginBottom: '20px',
          display: 'flex', gap: '10px', alignItems: 'flex-start'
        }}>
          <AlertTriangle size={18} color="var(--tone-danger-text)" style={{ flexShrink: 0, marginTop: 2 }} />
          <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--tone-danger-text)', lineHeight: 1.5 }}>
            <strong>Modificación Retroactiva.</strong> Todo reporte retroactivo debe ser informado a{' '}
            <strong>Estadística de Atención Cerrada del Depto. de Gestión de Información</strong>{' '}
            para las respectivas modificaciones en aplicativos de censo diario.
          </p>
        </div>

        <h3 style={{ margin: '0 0 20px 0', fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Edit2 size={18} color="var(--tone-danger-text)" /> Editar Registro de Bloqueo
        </h3>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
          <div>
            <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Cama</label>
            <input className="glass-input" name="cama" value={form.cama} onChange={handleChange}
              style={{ width: '100%', marginTop: 4, boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Servicio</label>
            <input className="glass-input" name="servicio" value={form.servicio} onChange={handleChange}
              style={{ width: '100%', marginTop: 4, boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Fecha Bloqueo</label>
            <input className="glass-input" name="blockedAt" value={form.blockedAt} onChange={handleChange}
              style={{ width: '100%', marginTop: 4, boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Fecha Desbloqueo</label>
            <input className="glass-input" name="unblockedAt" value={form.unblockedAt} onChange={handleChange}
              style={{ width: '100%', marginTop: 4, boxSizing: 'border-box' }}
              placeholder="—" />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Causal del Bloqueo</label>
            <select className="glass-input" name="causal" value={form.causal} onChange={handleChange}
              style={{ width: '100%', marginTop: 4, boxSizing: 'border-box' }}>
              <option value="">-- Seleccione --</option>
              {CAUSALES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Observación</label>
            <textarea className="glass-input" name="observation" value={form.observation} onChange={handleChange}
              rows={3} style={{ width: '100%', marginTop: 4, boxSizing: 'border-box', resize: 'vertical' }} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '20px' }}>
          <button className="glass-button" onClick={onClose} style={{ padding: '8px 18px', display: 'flex', alignItems: 'center', gap: 6 }}>
            <X size={15} /> Cancelar
          </button>
          <button className="glass-button primary" onClick={() => onSave(form)}
            style={{ padding: '8px 18px', display: 'flex', alignItems: 'center', gap: 6, background: '#dc2626', borderColor: '#b91c1c' }}>
            <Save size={15} /> Guardar Cambios
          </button>
        </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Breakdown helper ─────────────────────────────────────────── */
const breakdownRecordByDay = (record, currentTime) => {
  const start = parseDate(record.blockedAt);
  if (!start) return [];

  const end = record.unblockedAt ? parseDate(record.unblockedAt) : new Date(currentTime);

  const totalDurationMs = end.getTime() - start.getTime();
  const totalDurationMin = Math.max(0, Math.round(totalDurationMs / 60000));
  const totalHrs = Math.floor(totalDurationMin / 60);
  const totalMins = totalDurationMin % 60;
  const totalDurationText = `${totalHrs}h ${totalMins}m`;

  const dailyItems = [];

  // Normalize start and end to get the calendar days range
  const currentDate = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const endDate = new Date(end.getFullYear(), end.getMonth(), end.getDate());

  // Loop day-by-day
  while (currentDate <= endDate) {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const date = currentDate.getDate();

    // Start and end of this calendar day
    const calStart = new Date(year, month, date, 0, 0, 0, 0);
    const calEnd = new Date(year, month, date, 23, 59, 59, 999);

    // Intersection
    const intersectStart = new Date(Math.max(start.getTime(), calStart.getTime()));
    const intersectEnd = new Date(Math.min(end.getTime(), calEnd.getTime()));

    if (intersectStart < intersectEnd) {
      const durationMs = intersectEnd.getTime() - intersectStart.getTime();
      const durationMin = Math.round(durationMs / 60000);

      // A block is CENSO if it spans the whole day.
      // We check if block started at or before 00:01, and ends at or after 23:59.
      // Or if start is before this day and end is after this day.
      const isStartOfCalDay = intersectStart.getHours() === 0 && intersectStart.getMinutes() <= 1;
      const isEndOfCalDay = (intersectEnd.getHours() === 23 && intersectEnd.getMinutes() >= 59) || (end.getTime() > calEnd.getTime());

      const isCenso = isStartOfCalDay && isEndOfCalDay;

      const formattedDate = currentDate.toLocaleDateString('es-CL', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      });

      // Format duration text
      const durationText = isCenso
        ? '24h (Día Completo)'
        : `${Math.floor(durationMin / 60)}h ${durationMin % 60}m`;

      // Format time range within the day
      const formatTime = (d) => {
        return d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
      };
      const timeRangeText = `${formatTime(intersectStart)} - ${formatTime(intersectEnd)}`;

      dailyItems.push({
        ...record,
        dayId: `${record.id}-${formattedDate}`,
        dateStr: formattedDate,
        currentDate: new Date(currentDate),
        intersectStart,
        intersectEnd,
        durationMin,
        durationText,
        timeRangeText,
        type: isCenso ? 'CENSO' : 'PARCIAL',
        isCenso,
        totalDurationText,
        originalRecord: record // keep reference
      });
    }

    // Next day
    currentDate.setDate(currentDate.getDate() + 1);
  }

  return dailyItems;
};

/* ─── Main Component ────────────────────────────────────────────── */
export default function BlockedBedsReportPanel({ blockLog, setBlockLog, userRole }) {
  const [search, setSearch] = useState('');
  const [filterCausal, setFilterCausal] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [editingRow, setEditingRow] = useState(null);
  const [savedToast, setSavedToast] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => Date.now());

  const todayStr = new Date().toISOString().split('T')[0];
  const hasDateRange = Boolean(startDate && endDate);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(Date.now()), 60000); // refresh every minute
    return () => clearInterval(timer);
  }, []);

  const canEdit = getPermissions(userRole).edit_blocked_log;

  /* ── Filter & sort data ── */
  const rows = useMemo(() => {
    if (!startDate || !endDate) return [];

    const start = new Date(startDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);

    // 1. Expand all raw blockLog records into daily snapshot records intersecting with [start, end]
    const MAX_BLOCK_DAYS = 30; // registros sin cerrar por más de 30 días = anomalía
    const allDailySnapshots = [];
    (blockLog || []).forEach(r => {
      // Excluir registros auto-corregidos (huérfanos históricos)
      if (r._autoFixed) return;

      const bStart = parseDate(r.blockedAt);
      const bEnd = r.unblockedAt ? parseDate(r.unblockedAt) : new Date(currentTime);

      // Excluir anomalías: bloqueo sin cerrar de más de MAX_BLOCK_DAYS días
      if (!r.unblockedAt && bStart) {
        const openDays = (currentTime - bStart.getTime()) / (1000 * 60 * 60 * 24);
        if (openDays > MAX_BLOCK_DAYS) return;
      }

      if (bStart && bEnd && bStart <= end && bEnd >= start) {
        const dailyItems = breakdownRecordByDay(r, currentTime);
        dailyItems.forEach(item => {
          if (item.currentDate >= start && item.currentDate <= end) {
            allDailySnapshots.push(item);
          }
        });
      }
    });

    // 2. Filter the daily snapshots
    let filtered = allDailySnapshots;

    if (filterCausal !== 'all') {
      filtered = filtered.filter(item => item.causal === filterCausal);
    }

    if (search.trim()) {
      const s = search.toLowerCase();
      filtered = filtered.filter(item =>
        (item.cama || '').toLowerCase().includes(s) ||
        (item.servicio || '').toLowerCase().includes(s) ||
        (item.causal || '').toLowerCase().includes(s) ||
        (item.observation || '').toLowerCase().includes(s)
      );
    }

    // 3. Sort by snapshot date descending, then by bed/room id
    return filtered.sort((a, b) => {
      // Sort by currentDate descending
      if (b.currentDate.getTime() !== a.currentDate.getTime()) {
        return b.currentDate.getTime() - a.currentDate.getTime();
      }
      // Then by bed name
      return (a.cama || '').localeCompare(b.cama || '');
    });
  }, [blockLog, search, filterCausal, startDate, endDate, currentTime]);

  /* ── Handle manual save ── */
  const handleSave = (updated) => {
    setBlockLog(prev => prev.map(r => r.id === editingRow.originalRecord.id ? { ...r, ...updated, _manualEdit: true, _editedAt: new Date().toISOString() } : r));
    setEditingRow(null);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 5000);
    toast.success('Registro de bloqueo actualizado correctamente');
    toast.info('Recuerde informar la modificación a Estadística de Atención Cerrada del Depto. de Gestión de Información.');
  };

  /* ── Export XLSX ── */
  const handleExport = () => {
    if (!hasDateRange || rows.length === 0) return;

    const headers = [
      'Día de Registro',
      'Cama',
      'Servicio',
      'Tipo de Bloqueo',
      'Duración Día',
      'Horario Día',
      'Causal del Bloqueo',
      'Observación',
      'Fecha Inicio Original',
      'Fecha Término Original',
      'Tiempo Total Bloqueo',
      'Bloqueado por'
    ];

    const sheetData = [headers, ...rows.map(r => [
      r.dateStr,
      r.cama || '',
      r.servicio || '',
      r.type === 'CENSO' ? 'CENSO' : 'PARCIAL',
      r.durationText,
      r.timeRangeText,
      r.causal || '',
      r.observation || '',
      fmtFull(r.originalRecord.blockedAt),
      r.originalRecord.unblockedAt ? fmtFull(r.originalRecord.unblockedAt) : 'En curso',
      r.totalDurationText,
      r.blockedBy || ''
    ])];

    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Camas Bloqueadas Diarias');
    XLSX.writeFile(wb, `informe_camas_bloqueadas_diarias_${new Date().toISOString().split('T')[0]}.xlsx`);
    toast.success('Informe de camas bloqueadas exportado a Excel');
  };

  /* ── Stats summary ── */
  const stats = useMemo(() => {
    if (!hasDateRange) {
      const byReason = {};
      CAUSALES.forEach(c => { byReason[c] = 0; });
      return { total: 0, activos: 0, censoCount: 0, parcialCount: 0, byReason };
    }

    const total = rows.length; // total daily block snapshots shown in the table
    // Count currently active blocks: count the raw blockLog entries that have no unblockedAt date
    const activos = (blockLog || []).filter(r => !r.unblockedAt).length;

    // Count census blocks and partial blocks in the current filtered rows
    const censoCount = rows.filter(r => r.type === 'CENSO').length;
    const parcialCount = rows.filter(r => r.type === 'PARCIAL').length;

    const byReason = {};
    CAUSALES.forEach(c => { byReason[c] = 0; });
    rows.forEach(r => {
      if (r.causal) byReason[r.causal] = (byReason[r.causal] || 0) + 1;
    });

    return { total, activos, censoCount, parcialCount, byReason };
  }, [rows, blockLog, hasDateRange]);

  const freezeTS = getFreezeTimestamp();

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '24px' }}>

      {/* Toast */}
      {savedToast && (
        <div style={{
          position: 'fixed', top: 24, right: 24, zIndex: 99999,
          background: '#059669', color: '#ffffff', borderRadius: 12, padding: '14px 20px',
          display: 'flex', alignItems: 'center', gap: 10, boxShadow: 'var(--shadow-high)',
          animation: 'fadeInDown 0.3s ease'
        }}>
          <CheckCircle size={18} />
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Registro actualizado</div>
            <div style={{ fontSize: '0.75rem', opacity: 0.9 }}>
              Recuerde informar a Estadística de Atención Cerrada del Depto. de Gestión de Información.
            </div>
          </div>
        </div>
      )}

      {/* ── HEADER ── */}
      <div className="glass-panel" style={{ padding: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="avatar" style={{ background: 'var(--tone-danger-bg)', color: 'var(--tone-danger-text)', border: '1px solid var(--tone-danger-border)' }}>
            <Lock size={22} />
          </div>
          <div>
            <h2 style={{ fontSize: '1.4rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
              Informe de Camas Bloqueadas
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '2px 0 0 0' }}>
              {hasDateRange
                ? `Fotografía diaria de bloqueos (${rows.length} registros cargados) · Corte 17:00 del día anterior`
                : 'Seleccione un periodo de fechas (Desde - Hasta) para generar el informe'}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{
            fontSize: '0.72rem', padding: '5px 12px', borderRadius: 8,
            background: 'var(--tone-danger-bg)', color: 'var(--tone-danger-text)', border: '1px solid var(--tone-danger-border)',
            display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600
          }}>
            <RefreshCw size={12} />
            Congelado al: {freezeTS.toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
          </div>
          <button
            className="glass-button primary"
            onClick={handleExport}
            disabled={!hasDateRange || rows.length === 0}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <Download size={15} /> Exportar XLSX
          </button>
        </div>
      </div>

      {/* ── STATS CARDS ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
        <div className="glass-panel" style={{ padding: '18px 20px' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}>Días-Bloqueo Totales</div>
          <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.2, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{stats.total}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>días registrados en periodo</div>
        </div>
        <div className="glass-panel" style={{ padding: '18px 20px' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}>Camas Bloqueadas Activas</div>
          <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--tone-danger-text)', lineHeight: 1.2, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{stats.activos}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>en tiempo real (sin liberar)</div>
        </div>
        <div className="glass-panel" style={{ padding: '18px 20px' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}>Bloqueos CENSO (24h)</div>
          <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--tone-violet-text)', lineHeight: 1.2, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{stats.censoCount}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>días completos bloqueados</div>
        </div>
        <div className="glass-panel" style={{ padding: '18px 20px' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}>Bloqueos Parciales (&lt;24h)</div>
          <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--tone-warning-text)', lineHeight: 1.2, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{stats.parcialCount}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>uso de horas del día</div>
        </div>
      </div>

      {/* ── FILTERS ── */}
      <div className="glass-panel" style={{ padding: '16px 20px', display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="date-filter-group" style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'var(--surface-input)', padding: '5px 12px', borderRadius: '10px', border: '1px solid var(--border-light)' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Periodo:</span>
          <input
            type="date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
            style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.8rem', outline: 'none' }}
          />
          <span style={{ color: 'var(--text-muted)' }}>-</span>
          <input
            type="date"
            value={endDate}
            onChange={e => setEndDate(e.target.value)}
            style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.8rem', outline: 'none' }}
          />
          <span style={{ width: '1px', height: '20px', background: 'var(--border-subtle)', margin: '0 4px' }} />
          <button
            onClick={() => { setStartDate(todayStr); setEndDate(todayStr); }}
            title="Ver bloqueos de hoy"
            style={{
              background: startDate === todayStr && endDate === todayStr ? '#dc2626' : 'var(--tone-danger-bg)',
              color: startDate === todayStr && endDate === todayStr ? '#ffffff' : 'var(--tone-danger-text)',
              border: `1px solid ${startDate === todayStr && endDate === todayStr ? '#b91c1c' : 'var(--tone-danger-border)'}`,
              borderRadius: '6px',
              padding: '3px 10px',
              fontSize: '0.75rem',
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all 0.16s ease'
            }}
          >
            Hoy
          </button>
          <button
            onClick={() => {
              const now = new Date();
              const y = now.getFullYear();
              const m = String(now.getMonth() + 1).padStart(2, '0');
              const lastDay = new Date(y, now.getMonth() + 1, 0).getDate();
              setStartDate(`${y}-${m}-01`);
              setEndDate(`${y}-${m}-${lastDay}`);
            }}
            title="Ver bloqueos de este mes"
            style={{
              background: 'var(--surface-inset)',
              color: 'var(--text-secondary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '6px',
              padding: '3px 10px',
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: 'pointer',
              whiteSpace: 'nowrap'
            }}
          >
            Este Mes
          </button>
          <button
            onClick={() => {
              const y = new Date().getFullYear();
              setStartDate(`${y}-01-01`);
              setEndDate(todayStr);
            }}
            title="Ver bloqueos de este año"
            style={{
              background: 'var(--surface-inset)',
              color: 'var(--text-secondary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '6px',
              padding: '3px 10px',
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: 'pointer',
              whiteSpace: 'nowrap'
            }}
          >
            Año Actual
          </button>
          {hasDateRange && (
            <button
              onClick={() => { setStartDate(''); setEndDate(''); }}
              title="Limpiar periodo"
              style={{
                background: 'var(--tone-danger-bg)',
                color: 'var(--tone-danger-text)',
                border: '1px solid var(--tone-danger-border)',
                borderRadius: '6px',
                padding: '3px 8px',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Limpiar
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Filter size={14} color="var(--text-secondary)" />
          <select className="glass-input" value={filterCausal} onChange={e => setFilterCausal(e.target.value)} style={{ minWidth: 200 }}>
            <option value="all">Todas las causales</option>
            {CAUSALES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        <div style={{ position: 'relative', flex: 1, minWidth: 180 }}>
          <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
          <input className="glass-input" placeholder="Buscar cama, servicio, observación..."
            value={search} onChange={e => setSearch(e.target.value)}
            style={{ width: '100%', paddingLeft: 36, boxSizing: 'border-box' }} />
        </div>

        <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginLeft: 'auto' }}>
          {hasDateRange ? `${rows.length} registro${rows.length !== 1 ? 's' : ''} cargado${rows.length !== 1 ? 's' : ''}` : 'Sin periodo seleccionado'}
        </div>
      </div>

      {/* ── TABLE ── */}
      <div className="glass-panel" style={{ padding: 0, overflow: 'hidden' }}>
        {rows.length === 0 ? (
          !hasDateRange ? (
            <div style={{ padding: '60px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Lock size={42} style={{ opacity: 0.45, marginBottom: 14, color: 'var(--tone-danger-text)' }} />
              <div style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--text-primary)', marginBottom: 6 }}>
                Seleccione un periodo de fechas
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', maxWidth: '440px', margin: '0 auto', lineHeight: 1.5 }}>
                Ingrese la fecha <strong>Desde</strong> y <strong>Hasta</strong> en el panel de filtros superior (o use los accesos rápidos como "Hoy" o "Este Mes") para calcular y visualizar el informe de camas bloqueadas.
              </div>
            </div>
          ) : (
            <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Lock size={40} style={{ opacity: 0.3, marginBottom: 12 }} />
              <div>No hay registros de bloqueo para el período seleccionado ({startDate} al {endDate}).</div>
            </div>
          )
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                {/* Group header row */}
                <tr style={{ background: 'var(--tone-danger-bg)' }}>
                  <th colSpan={3} style={{ ...thGroupStyle, borderRight: '2px solid var(--tone-danger-border)' }}>
                    📋 Identificación
                  </th>
                  <th colSpan={CAUSALES.length} style={{ ...thGroupStyle, background: 'var(--tone-violet-bg)', color: 'var(--tone-violet-text)', borderRight: '2px solid var(--tone-violet-border)' }}>
                    🔒 Causal del Bloqueo
                  </th>
                  <th colSpan={canEdit ? 7 : 6} style={{ ...thGroupStyle, background: 'var(--tone-info-bg)', color: 'var(--tone-info-text)' }}>
                    📊 Estado y Censo
                  </th>
                </tr>
                {/* Column header row */}
                <tr style={{ background: 'var(--surface-inset)', borderBottom: '2px solid var(--border-light)' }}>
                  <th style={thFixed}>Día de Registro</th>
                  <th style={thFixed}>Cama</th>
                  <th style={{ ...thFixed, borderRight: '2px solid var(--border-light)' }}>Servicio</th>
                  {CAUSALES.map((c, i) => (
                    <th key={i} style={{
                      ...thRotated,
                      borderRight: i === CAUSALES.length - 1 ? '2px solid var(--tone-violet-border)' : '1px solid var(--border-subtle)',
                    }}>
                      <div style={{
                        writingMode: 'vertical-rl',
                        transform: 'rotate(180deg)',
                        whiteSpace: 'nowrap',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        color: 'var(--tone-violet-text)',
                        letterSpacing: '0.04em',
                        padding: '8px 4px',
                        maxHeight: 130,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}>
                        {c}
                      </div>
                    </th>
                  ))}
                  <th style={thFixed}>Tipo Bloqueo</th>
                  <th style={thFixed}>Duración Día</th>
                  <th style={thFixed}>Horario Día</th>
                  <th style={thFixed}>Observación</th>
                  <th style={thFixed}>Rango Original</th>
                  <th style={thFixed}>Bloqueado por</th>
                  {canEdit && <th style={thFixed}>Acc.</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, idx) => {
                  const frozen = isFrozen(r.originalRecord);
                  const isCenso = r.type === 'CENSO';
                  const rowBg = idx % 2 === 0 ? 'transparent' : 'var(--surface-inset)';
                  return (
                    <tr key={r.dayId || idx} style={{
                      borderBottom: '1px solid var(--border-subtle)',
                      background: rowBg,
                      transition: 'background 0.14s ease'
                    }}
                      onMouseEnter={e => e.currentTarget.style.background = 'var(--surface-hover)'}
                      onMouseLeave={e => e.currentTarget.style.background = rowBg}
                    >
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <span style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.8rem' }}>{r.dateStr}</span>
                          <div style={{ display: 'flex', gap: 4 }}>
                            {r.originalRecord._manualEdit && (
                              <span style={{ fontSize: '0.6rem', padding: '1px 5px', borderRadius: 4, background: 'var(--tone-warning-bg)', color: 'var(--tone-warning-text)', border: '1px solid var(--tone-warning-border)', fontWeight: 700 }}>EDITADO</span>
                            )}
                            {!frozen && (
                              <span style={{ fontSize: '0.6rem', padding: '1px 5px', borderRadius: 4, background: 'var(--tone-success-bg)', color: 'var(--tone-success-text)', border: '1px solid var(--tone-success-border)', fontWeight: 700 }}>EN VIVO</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td style={{ ...tdStyle, fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>{r.cama || '—'}</td>
                      <td style={{ ...tdStyle, borderRight: '2px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.78rem' }}>{r.servicio || '—'}</td>
                      {CAUSALES.map((c, i) => (
                        <td key={i} style={{
                          ...tdStyle, textAlign: 'center',
                          borderRight: i === CAUSALES.length - 1 ? '2px solid var(--tone-violet-border)' : '1px solid var(--border-subtle)',
                          background: r.causal === c ? 'var(--tone-violet-bg)' : 'transparent'
                        }}>
                          {r.causal === c ? (
                            <span style={{
                              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                              width: 22, height: 22, borderRadius: '50%',
                              background: 'var(--tone-violet-bg)', border: '1.5px solid var(--tone-violet-border)',
                              color: 'var(--tone-violet-text)', fontSize: '0.8rem', fontWeight: 800
                            }}>✓</span>
                          ) : (
                            <span style={{ color: 'var(--border-light)', fontSize: '1rem' }}>·</span>
                          )}
                        </td>
                      ))}

                      <td style={{ ...tdStyle }}>
                        {isCenso ? (
                          <span style={{ fontSize: '0.7rem', padding: '3px 9px', borderRadius: 6, fontWeight: 700, background: 'var(--tone-violet-bg)', color: 'var(--tone-violet-text)', border: '1px solid var(--tone-violet-border)', whiteSpace: 'nowrap' }}>📊 Bloqueo CENSO</span>
                        ) : (
                          <span style={{ fontSize: '0.7rem', padding: '3px 9px', borderRadius: 6, fontWeight: 700, background: 'var(--tone-warning-bg)', color: 'var(--tone-warning-text)', border: '1px solid var(--tone-warning-border)', whiteSpace: 'nowrap' }}>⏳ Bloqueo Parcial</span>
                        )}
                      </td>

                      <td style={{ ...tdStyle, fontWeight: 700, color: isCenso ? 'var(--tone-violet-text)' : 'var(--tone-warning-text)' }}>
                        {r.durationText}
                      </td>

                      <td style={{ ...tdStyle, fontSize: '0.75rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                        {r.timeRangeText}
                      </td>

                      <td style={{ ...tdStyle, maxWidth: 180, fontSize: '0.75rem', color: 'var(--text-secondary)', fontStyle: r.observation ? 'normal' : 'italic' }}>
                        {r.observation || 'Sin observación'}
                      </td>

                      <td style={{ ...tdStyle, fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.3 }}>
                        <div style={{ fontWeight: 600 }}>Inic: {fmtFull(r.originalRecord.blockedAt)}</div>
                        <div>Térm: {r.originalRecord.unblockedAt ? fmtFull(r.originalRecord.unblockedAt) : <span style={{ fontStyle: 'italic', color: 'var(--tone-success-text)', fontWeight: 600 }}>En curso</span>}</div>
                        <div style={{ color: 'var(--tone-warning-text)', marginTop: 3, fontWeight: 700 }}>Total: {r.totalDurationText}</div>
                      </td>

                      <td style={{ ...tdStyle, fontSize: '0.75rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{r.blockedBy || '—'}</td>

                      {canEdit && (
                        <td style={{ ...tdStyle, textAlign: 'center' }}>
                          <button
                            onClick={() => setEditingRow(r)}
                            style={{
                              background: 'var(--tone-warning-bg)', border: '1px solid var(--tone-warning-border)',
                              color: 'var(--tone-warning-text)', borderRadius: 6, padding: '5px 9px', cursor: 'pointer',
                              display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.72rem', fontWeight: 700,
                              transition: 'opacity 0.16s ease'
                            }}
                            title="Editar registro original"
                          >
                            <Edit2 size={12} /> Editar
                          </button>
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

      {/* ── RETROACTIVE NOTE ── */}
      <div style={{
        padding: '14px 18px', borderRadius: 12, fontSize: '0.8rem', color: 'var(--tone-warning-text)',
        background: 'var(--tone-warning-bg)', border: '1px solid var(--tone-warning-border)',
        display: 'flex', gap: 10, alignItems: 'flex-start'
      }}>
        <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
        <span>
          Los registros se congelan a las <strong>17:00 del día anterior</strong>. Los datos del día actual se presentan
          en tiempo real y quedarán congelados automáticamente a las 17:00 de hoy.
          Cualquier modificación retroactiva por parte de <strong>Super Administrador o Gestor de Camas</strong> debe
          ser comunicada a <strong>Estadística de Atención Cerrada del Depto. de Gestión de Información</strong>.
        </span>
      </div>

      {/* Edit modal */}
      {editingRow && (
        <EditBlockModal
          record={editingRow.originalRecord}
          onClose={() => setEditingRow(null)}
          onSave={handleSave}
        />
      )}
    </div>
  );
}

/* ─── Styles ────────────────────────────────────────────────────── */
const thGroupStyle = {
  padding: '7px 14px',
  textAlign: 'center',
  fontSize: '0.7rem',
  fontWeight: 800,
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  color: 'var(--tone-danger-text)',
  borderBottom: '1px solid var(--border-subtle)',
};

const thFixed = {
  padding: '10px 12px',
  textAlign: 'left',
  fontSize: '0.7rem',
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  color: 'var(--text-secondary)',
  whiteSpace: 'nowrap'
};

const tdStyle = {
  padding: '10px 14px',
  verticalAlign: 'middle',
  color: 'var(--text-primary)',
};

const thRotated = {
  padding: '4px 0',
  textAlign: 'center',
  width: 36,
  minWidth: 36,
  verticalAlign: 'bottom',
};
