import { useState, useMemo, useCallback } from 'react';
import {
  BarChart2, Activity, Clock, Download, TrendingUp, Users, AlertTriangle,
  Bed, CheckCircle, FileText, ShieldAlert, ArrowRightLeft,
  ArrowUpRight, AlertCircle, Lock, Layers, RefreshCw,
  Flame, Grid, Calendar, Eye, Search, Database
} from 'lucide-react';
import {
  fetchTemporalHistoryOnDemand,
  fetchTransfersOnDemand,
  getInsightsCacheSnapshot,
} from '../utils/insightsQueryService';
import {
  buildRealTemporalAnalytics,
  resolveDeisCategory,
} from '../utils/insightsAnalytics';

function toLocalYmd(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDaysAgoYmd(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return toLocalYmd(d);
}

const PERIOD_PRESETS = [
  { id: '7d', label: 'Últimos 7 días', getStart: () => getDaysAgoYmd(6) },
  { id: '14d', label: 'Últimos 14 días', getStart: () => getDaysAgoYmd(13) },
  { id: '30d', label: 'Últimos 30 días', getStart: () => getDaysAgoYmd(29) },
  { id: '90d', label: 'Últimos 90 días', getStart: () => getDaysAgoYmd(89) },
  { id: 'since_aug', label: 'Desde 01/08/2026', getStart: () => '2026-08-01' },
];

export default function InsightsDashboard({ bedsData = {}, waitingList = [] }) {
  const [snapshotNowMs] = useState(() => Date.now());
  const todayYmd = useMemo(() => toLocalYmd(new Date(snapshotNowMs)), [snapshotNowMs]);
  const defaultStartYmd = useMemo(() => getDaysAgoYmd(29), []);

  const [activeTab, setActiveTab] = useState('summary'); // summary | traceability | temporal_analytics | audit
  const [auditFilter, setAuditFilter] = useState('all'); // all | long_stay | waiting_risk | blocked
  const [searchTerm, setSearchTerm] = useState('');
  const [showSaturationModal, setShowSaturationModal] = useState(false);

  // ── Estado bajo demanda para Dinámica Temporal (0 lecturas hasta que el usuario consulta) ──
  const [temporalCategory, setTemporalCategory] = useState('all');
  const [temporalGranularity, setTemporalGranularity] = useState('month'); // 'month' (diario) | 'continuous' (horario) | 'year' (mensual)
  const [selectedHourlyDayKey, setSelectedHourlyDayKey] = useState(null);
  const [draftStartDate, setDraftStartDate] = useState(defaultStartYmd);
  const [draftEndDate, setDraftEndDate] = useState(todayYmd);
  const [queriedRange, setQueriedRange] = useState(null); // { startDate, endDate }
  const [temporalRecords, setTemporalRecords] = useState(null); // { discharges, blockLogs, meta }
  const [temporalLoading, setTemporalLoading] = useState(false);
  const [temporalError, setTemporalError] = useState(null);
  const [selectedHeatCell, setSelectedHeatCell] = useState(null);
  const [hoveredPoint, setHoveredPoint] = useState(null);

  // ── Estado bajo demanda para Traslados en Tab Trazabilidad (0 lecturas al abrir) ──
  const [transferStartDate, setTransferStartDate] = useState(defaultStartYmd);
  const [transferEndDate, setTransferEndDate] = useState(todayYmd);
  const [transferQueryResult, setTransferQueryResult] = useState(null); // { transfers, meta, range }
  const [transferLoading, setTransferLoading] = useState(false);
  const [transferError, setTransferError] = useState(null);

  const cacheStatus = useMemo(
    () => getInsightsCacheSnapshot(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [temporalRecords]
  );

  // 1. MÉTRICAS EN TIEMPO REAL DESDE MEMORIA (bedsData + waitingList = 0 lecturas adicionales)
  const stats = useMemo(() => {
    let totalBeds = 0;
    let availableBeds = 0;
    let occupiedBeds = 0;
    let cleaningBeds = 0;
    let blockedBeds = 0;
    let longStayPatientsCount = 0;

    const categories = {
      upc: { id: 'upc', name: 'Camas Críticas (UPC)', total: 0, available: 0, occupied: 0, cleaning: 0, blocked: 0, required: 0 },
      medios: { id: 'medios', name: 'Cuidados Medios', total: 0, available: 0, occupied: 0, cleaning: 0, blocked: 0, required: 0 },
      basicos: { id: 'basicos', name: 'Cuidados Básicos', total: 0, available: 0, occupied: 0, cleaning: 0, blocked: 0, required: 0 },
      gine_puerperio: { id: 'gine_puerperio', name: 'GINE/PUERPERIO', total: 0, available: 0, occupied: 0, cleaning: 0, blocked: 0, required: 0 },
      infantil: { id: 'infantil', name: 'Infantil / Neo', total: 0, available: 0, occupied: 0, cleaning: 0, blocked: 0, required: 0 },
    };

    const bedList = [];
    const patientList = [];
    const blockedBedList = [];
    let totalCleaningWaitMins = 0;
    let cleaningCount = 0;

    const icStats = {
      total: 0,
      pendientes: 0,
      totalWaitMins: 0,
      especialidades: {},
    };

    const nowMs = snapshotNowMs;

    Object.keys(bedsData || {}).forEach((floor) => {
      if (!bedsData[floor] || typeof bedsData[floor] !== 'object' || Array.isArray(bedsData[floor])) return;
      Object.keys(bedsData[floor] || {}).forEach((sector) => {
        if (!Array.isArray(bedsData[floor][sector])) return;
        (bedsData[floor][sector] || []).forEach((room) => {
          (room.beds || []).forEach((bed) => {
            totalBeds++;
            const catKey = resolveDeisCategory(bed.tag || bed.type, room.roomId);
            categories[catKey].total++;

            if (bed.status === 'available') {
              availableBeds++;
              categories[catKey].available++;
            } else if (bed.status === 'occupied' || bed.status === 'pending_hodom') {
              occupiedBeds++;
              categories[catKey].occupied++;
            } else if (bed.status === 'cleaning') {
              cleaningBeds++;
              categories[catKey].cleaning++;
              if (bed.cleaningAt) {
                const waitMins = Math.floor((nowMs - new Date(bed.cleaningAt).getTime()) / 60000);
                if (!isNaN(waitMins) && waitMins >= 0) {
                  totalCleaningWaitMins += waitMins;
                  cleaningCount++;
                }
              }
            } else if (bed.status === 'blocked') {
              blockedBeds++;
              categories[catKey].blocked++;
              blockedBedList.push({
                id: bed.id,
                roomId: room.roomId,
                floor,
                sector,
                reason: bed.blockReason || 'Mantención general / Recursos Humanos',
                observation: bed.blockObservation || 'Sin observación adicional',
                blockedAt: bed.blockedAt || bed.assignedAt || new Date().toISOString(),
              });
            }

            if (bed.patient && bed.assignedAt && bed.projectedDays) {
              const elapsedDays = (nowMs - new Date(bed.assignedAt).getTime()) / (1000 * 60 * 60 * 24);
              if (elapsedDays > bed.projectedDays) {
                longStayPatientsCount++;
              }
            }

            if (Array.isArray(bed.interconsultas)) {
              bed.interconsultas.forEach((ic) => {
                icStats.total++;
                if (ic.estado === 'pendiente') {
                  icStats.pendientes++;
                  if (ic.solicitadaAt) {
                    const waitMins = Math.floor((nowMs - new Date(ic.solicitadaAt).getTime()) / 60000);
                    if (!isNaN(waitMins) && waitMins >= 0) icStats.totalWaitMins += waitMins;
                  }
                  icStats.especialidades[ic.especialidadDestino] = (icStats.especialidades[ic.especialidadDestino] || 0) + 1;
                }
              });
            }

            bedList.push({ ...bed, roomId: room.roomId, floor, sector });

            if (bed.patient) {
              patientList.push({
                name: bed.patient,
                rut: bed.rut || '—',
                bedId: bed.id,
                roomId: room.roomId,
                floor,
                sector,
                status: bed.status,
                assignedAt: bed.assignedAt,
                projectedDays: bed.projectedDays || 5,
                elapsedDays: bed.assignedAt ? Math.max(0, Math.round((nowMs - new Date(bed.assignedAt).getTime()) / (1000 * 60 * 60 * 24))) : 0,
                diagnosis: Array.isArray(bed.diagnosis) ? bed.diagnosis.join(' | ') : (bed.diagnosis || bed.dxPrincipal || 'No registrado'),
                category: categories[catKey].name,
                grdId: bed.grdId || '—',
              });
            }
          });
        });
      });
    });

    const waitingTotal = waitingList.length;
    const formattedWaitingList = waitingList.map((p) => {
      const catKey = resolveDeisCategory(p.bedTypeRequired, '');
      let waitHours = 0;
      if (p.requestedAt) {
        const diffHours = (nowMs - new Date(p.requestedAt).getTime()) / (1000 * 60 * 60);
        if (!isNaN(diffHours) && diffHours >= 0) {
          waitHours = diffHours;
        }
      }
      return {
        ...p,
        waitHours,
        catKey,
        category: categories[catKey].name,
      };
    });

    let totalWaitHours = 0;
    let maxWaitHours = 0;
    let waitCount = 0;
    let patientsOver12h = 0;
    let patientsOver24h = 0;

    for (let i = 0; i < formattedWaitingList.length; i++) {
      const p = formattedWaitingList[i];
      categories[p.catKey].required++;
      if (p.requestedAt && p.waitHours >= 0) {
        totalWaitHours += p.waitHours;
        waitCount++;
        if (p.waitHours > maxWaitHours) maxWaitHours = p.waitHours;
        if (p.waitHours > 12) patientsOver12h++;
        if (p.waitHours > 24) patientsOver24h++;
      }
    }

    let totalMismatchDeficit = 0;
    let hasCriticalMismatch = false;
    const mismatches = Object.keys(categories).map((key) => {
      const cat = categories[key];
      const deficit = Math.max(0, cat.required - cat.available);
      totalMismatchDeficit += deficit;
      if (key === 'upc' && deficit > 0) hasCriticalMismatch = true;
      return {
        key,
        name: cat.name,
        available: cat.available,
        required: cat.required,
        deficit,
        occupancy: cat.total ? Math.round((cat.occupied / cat.total) * 100) : 0,
      };
    });

    const activeBeds = totalBeds - blockedBeds;
    const globalOccupancy = activeBeds > 0 ? Math.round((occupiedBeds / activeBeds) * 100) : 0;
    const blockedRate = totalBeds > 0 ? Math.round((blockedBeds / totalBeds) * 100) : 0;
    const upcStats = categories.upc;
    const upcOccupancy = upcStats.total ? Math.round((upcStats.occupied / upcStats.total) * 100) : 0;

    let alertScore = globalOccupancy * 0.55;
    const alertReasons = [];

    if (globalOccupancy >= 85) {
      alertScore += 10;
      alertReasons.push(`Ocupación global supera el umbral crítico de saturación del 85% (Actual: ${globalOccupancy}%)`);
    }
    if (globalOccupancy >= 95) {
      alertScore += 10;
      alertReasons.push(`Establecimiento en saturación general severa de camas habilitadas (Actual: ${globalOccupancy}%)`);
    }
    if (upcOccupancy >= 95) {
      alertScore += 10;
      alertReasons.push(`Área de Cuidados Críticos (UPC/UCI/UTI) saturada al ${upcOccupancy}%`);
    }
    if (hasCriticalMismatch) {
      alertScore += 10;
      alertReasons.push('Déficit de camas de Cuidados Críticos: pacientes esperando UCI/UTI sin camas disponibles');
    }
    if (blockedRate >= 10) {
      alertScore += 5;
      alertReasons.push(`Tasa elevada de camas inhabilitadas: ${blockedRate}% del inventario fuera de servicio (${blockedBeds} camas bloqueadas)`);
    }
    if (patientsOver24h > 0) {
      alertScore += 10;
      alertReasons.push(`Cuello de botella: ${patientsOver24h} paciente(s) en lista de espera superan las 24 horas de demora de acueste`);
    }
    if (totalMismatchDeficit > 3) {
      alertScore += 5;
      alertReasons.push(`Mismatch de oferta vs demanda: hay un déficit acumulado de ${totalMismatchDeficit} camas por especialidad`);
    }

    alertScore = Math.min(100, Math.round(alertScore));

    let alertLevel = 'NORMAL';
    if (alertScore >= 80 || globalOccupancy >= 95) {
      alertLevel = 'ESTADO NEGRO';
    } else if (alertScore >= 60 || globalOccupancy >= 85) {
      alertLevel = 'NARANJA';
    } else if (alertScore >= 35) {
      alertLevel = 'AMARILLA';
    }

    return {
      totalBeds, availableBeds, occupiedBeds, cleaningBeds, blockedBeds, activeBeds,
      globalOccupancy, blockedRate,
      longStayPatientsCount,
      waitingTotal,
      avgWaitHours: waitCount ? (totalWaitHours / waitCount).toFixed(1) : '0.0',
      longestWaitHours: maxWaitHours.toFixed(1),
      patientsOver12h, patientsOver24h,
      categories,
      mismatches,
      totalMismatchDeficit,
      alertScore,
      alertLevel,
      alertReasons,
      avgCleaningWait: cleaningCount ? Math.round(totalCleaningWaitMins / cleaningCount) : 0,
      avgIcWait: icStats.pendientes ? Math.round(icStats.totalWaitMins / icStats.pendientes / 60) : 0,
      icPendientes: icStats.pendientes,
      topIcs: Object.entries(icStats.especialidades).sort((a, b) => b[1] - a[1]).slice(0, 3),
      bedList,
      patientList,
      blockedBedList,
      formattedWaitingList,
    };
  }, [bedsData, waitingList, snapshotNowMs]);

  // 2. CONSULTA BAJO DEMANDA DE TRASLADOS (solo al presionar botón)
  const handleRunTransfersQuery = useCallback(async (forceRefresh = false) => {
    if (!transferStartDate || !transferEndDate || transferStartDate > transferEndDate) {
      setTransferError('Selecciona un rango de fechas válido (Desde debe ser menor o igual a Hasta).');
      return;
    }
    setTransferError(null);
    setTransferLoading(true);
    try {
      const res = await fetchTransfersOnDemand({
        startDate: transferStartDate,
        endDate: transferEndDate,
        forceRefresh,
      });
      setTransferQueryResult({
        ...res,
        range: { startDate: transferStartDate, endDate: transferEndDate },
      });
    } catch (err) {
      console.error('[Insights] Error consultando traslados bajo demanda:', err);
      setTransferError('No fue posible consultar los traslados del período. Intenta nuevamente.');
    } finally {
      setTransferLoading(false);
    }
  }, [transferStartDate, transferEndDate]);

  const transferStats = useMemo(() => {
    const list = transferQueryResult?.transfers || [];
    const totalTransfers = list.length;
    if (totalTransfers === 0) {
      return {
        total: 0,
        topRoutes: [],
        avgPreStayDays: '—',
      };
    }

    let totalDays = 0;
    let parsedCount = 0;
    const routes = {};

    list.forEach((t) => {
      if (t.estada) {
        const m = String(t.estada).match(/(\d+)/);
        if (m) {
          totalDays += parseInt(m[1], 10);
          parsedCount++;
        }
      }
      const origen = t.servicioOrigen || t.sourceRoomType || 'Sin origen';
      const destino = t.servicioDestino || t.targetRoomType || 'Sin destino';
      const route = `${origen} → ${destino}`;
      routes[route] = (routes[route] || 0) + 1;
    });

    const topRoutes = Object.entries(routes)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({
        name,
        count,
        percent: Math.round((count / totalTransfers) * 100),
      }));

    return {
      total: totalTransfers,
      topRoutes,
      avgPreStayDays: parsedCount ? (totalDays / parsedCount).toFixed(1) : '—',
    };
  }, [transferQueryResult]);

  // 3. CONSULTA BAJO DEMANDA DE DINÁMICA TEMPORAL (solo cuando el usuario lo solicita)
  const handleRunTemporalQuery = useCallback(async (customStart = null, customEnd = null, forceRefresh = false) => {
    const startDate = customStart || draftStartDate;
    const endDate = customEnd || draftEndDate;
    if (!startDate || !endDate || startDate > endDate) {
      setTemporalError('Selecciona un rango válido: la fecha "Desde" debe ser anterior o igual a "Hasta".');
      return;
    }

    if (customStart) setDraftStartDate(customStart);
    if (customEnd) setDraftEndDate(customEnd);

    setTemporalError(null);
    setTemporalLoading(true);
    setSelectedHeatCell(null);
    setHoveredPoint(null);

    try {
      const res = await fetchTemporalHistoryOnDemand({ startDate, forceRefresh });
      setTemporalRecords(res);
      setQueriedRange({ startDate, endDate });
      setSelectedHourlyDayKey(null);
    } catch (err) {
      console.error('[Insights] Error consultando histórico temporal:', err);
      setTemporalError('No se pudo consultar el historial en Firestore. Verifica tu conexión e intenta nuevamente.');
    } finally {
      setTemporalLoading(false);
    }
  }, [draftStartDate, draftEndDate]);

  // 4. MOTOR DE RECONSTRUCCIÓN HISTÓRICA REAL 125 CAMAS DEIS (100% en memoria sobre lo consultado)
  const temporalAnalyticsData = useMemo(() => {
    if (!temporalRecords || !queriedRange) return null;

    const categoryTotals = {
      all: stats.totalBeds || 125,
      upc: stats.categories.upc.total,
      medios: stats.categories.medios.total,
      basicos: stats.categories.basicos.total,
      gine_puerperio: stats.categories.gine_puerperio.total,
      infantil: stats.categories.infantil.total,
    };

    return buildRealTemporalAnalytics({
      bedsData,
      discharges: temporalRecords.discharges,
      blockLogs: temporalRecords.blockLogs,
      categoryTotals,
      startDateStr: queriedRange.startDate,
      endDateStr: queriedRange.endDate,
      category: temporalCategory,
      granularity: temporalGranularity,
      selectedHourlyDayKey,
    });
  }, [
    temporalRecords,
    queriedRange,
    bedsData,
    stats.totalBeds,
    stats.categories,
    temporalCategory,
    temporalGranularity,
    selectedHourlyDayKey,
  ]);

  const handleExportCSV = () => {
    const headers = [
      'Tipo Registro', 'Paciente RUT', 'Nombre', 'Servicio/Cama', 'Estado', 'Fecha/Hora Ingreso', 'Dias Estadia', 'Diagnostico', 'GRD',
    ];
    const rows = [];

    stats.formattedWaitingList.forEach((p) => {
      rows.push([
        'Lista de Espera',
        p.rut || '—',
        p.name || '—',
        p.bedTypeRequired || '—',
        'En Espera',
        p.requestedAt || '—',
        `${Math.round(p.waitHours / 24)} dias en espera`,
        p.diagnosis || '—',
        '—',
      ]);
    });

    stats.patientList.forEach((p) => {
      rows.push([
        'Hospitalizado',
        p.rut,
        p.name,
        `${p.category} - Cama ${p.bedId}`,
        p.status,
        p.assignedAt || '—',
        p.elapsedDays,
        p.diagnosis,
        p.grdId,
      ]);
    });

    stats.blockedBedList.forEach((b) => {
      rows.push([
        'Cama Bloqueada',
        '—',
        '—',
        `Hab ${b.roomId} - Cama ${b.id}`,
        'Bloqueada',
        b.blockedAt || '—',
        '—',
        `Motivo: ${b.reason}`,
        '—',
      ]);
    });

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF'
      + headers.join(',') + '\n'
      + rows.map((e) => e.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(',')).join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `reporte_insights_clinicos_${todayYmd}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // 5. AUDITORÍA OPERATIVA (0 lecturas adicionales)
  const filteredAuditData = useMemo(() => {
    let baseData = [];

    if (auditFilter === 'all' || auditFilter === 'long_stay') {
      const longStays = stats.patientList
        .filter((p) => p.elapsedDays > p.projectedDays)
        .map((p) => ({
          type: 'Larga Estadía',
          patient: p.name,
          rut: p.rut,
          location: `${p.category} - Cama ${p.bedId} (Hab ${p.roomId})`,
          timeStr: `${p.elapsedDays} días internado`,
          projected: `Proyectado: ${p.projectedDays} días`,
          detail: p.diagnosis,
          tone: 'danger',
          severity: 'Crítico',
        }));
      baseData = [...baseData, ...longStays];
    }

    if (auditFilter === 'all' || auditFilter === 'waiting_risk') {
      const waitingRisk = stats.formattedWaitingList
        .filter((p) => p.waitHours > 12)
        .map((p) => ({
          type: 'Espera Prolongada',
          patient: p.name,
          rut: p.rut || '—',
          location: `Req: ${p.bedTypeRequired} (Origen: ${p.origin || '—'})`,
          timeStr: `${p.waitHours.toFixed(1)} horas en espera`,
          projected: `Prioridad: ${p.priority || 'Normal'}`,
          detail: Array.isArray(p.diagnosis) ? p.diagnosis.join(' | ') : (p.diagnosis || 'Sin diagnóstico registrado'),
          tone: 'orange',
          severity: p.waitHours > 24 ? 'Crítico' : 'Moderado',
        }));
      baseData = [...baseData, ...waitingRisk];
    }

    if (auditFilter === 'all' || auditFilter === 'blocked') {
      const blocked = stats.blockedBedList.map((b) => ({
        type: 'Cama Bloqueada',
        patient: `Cama ${b.id} (Habitación ${b.roomId})`,
        rut: 'Cama Inhabilitada',
        location: `${b.floor.replace('piso', 'Piso ')} - Sector ${b.sector}`,
        timeStr: `Inactiva desde: ${new Date(b.blockedAt).toLocaleDateString('es-CL')}`,
        projected: `Motivo: ${b.reason}`,
        detail: b.observation,
        tone: 'violet',
        severity: 'Bloqueo',
      }));
      baseData = [...baseData, ...blocked];
    }

    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      return baseData.filter((row) =>
        String(row.patient).toLowerCase().includes(q)
        || String(row.detail).toLowerCase().includes(q)
        || String(row.location).toLowerCase().includes(q)
        || String(row.type).toLowerCase().includes(q)
      );
    }

    return baseData;
  }, [auditFilter, stats, searchTerm]);

  const hasUnsyncedTemporalDraft = Boolean(
    queriedRange && (draftStartDate !== queriedRange.startDate || draftEndDate !== queriedRange.endDate)
  );

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '24px' }}>

      <style>{`
        .insights-tab-btn {
          background: transparent;
          border: none;
          color: var(--text-secondary);
          padding: 11px 18px;
          font-size: 0.88rem;
          font-weight: 600;
          cursor: pointer;
          border-bottom: 2px solid transparent;
          transition: all 0.22s ease;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .insights-tab-btn:hover {
          color: var(--text-primary);
          background: var(--surface-hover);
        }
        .insights-tab-btn.active {
          color: var(--accent);
          border-bottom-color: var(--accent);
          background: var(--accent-dim);
        }
        .alert-card {
          border-radius: 16px;
          padding: 24px;
          box-shadow: var(--shadow-float);
          transition: all 0.3s ease;
          position: relative;
          overflow: hidden;
        }
        .alert-card-negro {
          border: 1px solid var(--tone-danger-border);
          background: var(--tone-danger-bg);
          animation: pulse-red-border 2.5s infinite;
        }
        @keyframes pulse-red-border {
          0%, 100% { border-color: var(--tone-danger-border); box-shadow: var(--shadow-float); }
          50% { border-color: var(--tone-danger-text); box-shadow: 0 0 0 3px var(--tone-danger-bg); }
        }
        .alert-card-naranja {
          border: 1px solid var(--tone-orange-border);
          background: var(--tone-orange-bg);
        }
        .alert-card-amarilla {
          border: 1px solid var(--tone-warning-border);
          background: var(--tone-warning-bg);
        }
        .alert-card-normal {
          border: 1px solid var(--tone-success-border);
          background: var(--tone-success-bg);
        }
        .stats-badge-danger {
          background: var(--tone-danger-bg);
          border: 1px solid var(--tone-danger-border);
          color: var(--tone-danger-text);
          font-weight: 700;
          font-size: 0.72rem;
          padding: 3px 8px;
          border-radius: 6px;
        }
        .stats-badge-warning {
          background: var(--tone-warning-bg);
          border: 1px solid var(--tone-warning-border);
          color: var(--tone-warning-text);
          font-weight: 600;
          font-size: 0.72rem;
          padding: 3px 8px;
          border-radius: 6px;
        }
        .stats-badge-success {
          background: var(--tone-success-bg);
          border: 1px solid var(--tone-success-border);
          color: var(--tone-success-text);
          font-weight: 600;
          font-size: 0.72rem;
          padding: 3px 8px;
          border-radius: 6px;
        }
        .demand-offer-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
          gap: 16px;
        }
        .progress-bar-track {
          width: 100%;
          height: 6px;
          background: var(--surface-inset);
          border: 1px solid var(--border-subtle);
          border-radius: 4px;
          overflow: hidden;
          margin-top: 6px;
        }
        .progress-bar-fill {
          height: 100%;
          border-radius: 4px;
          transition: width 0.6s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .timeline-container {
          display: flex;
          justify-content: space-between;
          position: relative;
          padding: 20px 0;
          margin: 10px 0;
        }
        .timeline-container::before {
          content: '';
          position: absolute;
          top: 50%;
          left: 5%;
          right: 5%;
          height: 2px;
          background: var(--border-light);
          z-index: 1;
          transform: translateY(-50%);
        }
        .timeline-step {
          display: flex;
          flex-direction: column;
          align-items: center;
          position: relative;
          z-index: 2;
          width: 18%;
          text-align: center;
        }
        .timeline-node {
          width: 44px;
          height: 44px;
          border-radius: 50%;
          background: var(--surface-card);
          border: 2px solid var(--border-light);
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--text-secondary);
          transition: all 0.3s ease;
          box-shadow: var(--shadow-float);
        }
        .timeline-step.active .timeline-node {
          border-color: var(--accent);
          color: var(--accent);
          box-shadow: var(--shadow-glow);
          transform: scale(1.06);
        }
        .timeline-step.danger .timeline-node {
          border-color: var(--tone-danger-text);
          color: var(--tone-danger-text);
          box-shadow: 0 0 0 3px var(--tone-danger-bg);
        }
        .insights-preset-chip {
          background: var(--surface-inset);
          border: 1px solid var(--border-subtle);
          color: var(--text-secondary);
          border-radius: 999px;
          padding: 5px 12px;
          font-size: 0.76rem;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.18s ease;
        }
        .insights-preset-chip:hover {
          color: var(--text-primary);
          border-color: var(--accent-border);
          background: var(--accent-dim);
        }
        .insights-preset-chip.active {
          color: var(--accent);
          border-color: var(--accent-border);
          background: var(--accent-dim);
          font-weight: 700;
        }
        .insights-spin {
          animation: insights-spin-kf 0.9s linear infinite;
        }
        @keyframes insights-spin-kf {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>

      {/* HEADER SECTION */}
      <div className="glass-panel" style={{ padding: '22px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div className="avatar" style={{ background: 'var(--accent-dim)', color: 'var(--accent)', border: '1px solid var(--accent-border)' }}>
            <BarChart2 size={24} />
          </div>
          <div>
            <h2 className="text-gradient" style={{ fontSize: '1.45rem', fontWeight: 700, margin: 0 }}>Insights Clínicos</h2>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: '2px 0 0 0' }}>
              Capacidad DEIS ({stats.totalBeds} camas), cuellos de botella y analítica histórica bajo demanda
            </p>
          </div>
        </div>

        {/* TAB NAVIGATION */}
        <div className="glass-panel" style={{ display: 'flex', padding: '3px', background: 'var(--surface-inset)', borderRadius: '12px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setActiveTab('summary')}
            className={`insights-tab-btn ${activeTab === 'summary' ? 'active' : ''}`}
            style={{ borderRadius: '9px' }}
          >
            <Layers size={16} />
            Capacidad y Alertas
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('traceability')}
            className={`insights-tab-btn ${activeTab === 'traceability' ? 'active' : ''}`}
            style={{ borderRadius: '9px' }}
          >
            <Clock size={16} />
            Trazabilidad de Tiempos
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('temporal_analytics')}
            className={`insights-tab-btn ${activeTab === 'temporal_analytics' ? 'active' : ''}`}
            style={{ borderRadius: '9px' }}
          >
            <TrendingUp size={16} />
            Dinámica Temporal & Mapa de Calor
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`insights-tab-btn ${activeTab === 'audit' ? 'active' : ''}`}
            style={{ borderRadius: '9px' }}
          >
            <FileText size={16} />
            Auditoría Operativa
          </button>
        </div>

        <button type="button" onClick={handleExportCSV} className="glass-button primary" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Download size={16} />
          Exportar Reporte
        </button>
      </div>

      {/* ────────────────────────────────────────────────────────── */}
      {/* TAB 1: CAPACIDAD Y ALERTAS (GENERAL · 0 LECTURAS EXTRA)    */}
      {/* ────────────────────────────────────────────────────────── */}
      {activeTab === 'summary' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

          {/* SEMÁFORO DE ESTADO DEL HOSPITAL */}
          <div className={`alert-card ${
            stats.alertLevel === 'ESTADO NEGRO' ? 'alert-card-negro'
              : stats.alertLevel === 'NARANJA' ? 'alert-card-naranja'
                : stats.alertLevel === 'AMARILLA' ? 'alert-card-amarilla' : 'alert-card-normal'
          }`}>
            <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-start' }}>
              <div style={{
                background: 'var(--surface-card)',
                color:
                  stats.alertLevel === 'ESTADO NEGRO' ? 'var(--tone-danger-text)'
                    : stats.alertLevel === 'NARANJA' ? 'var(--tone-orange-text)'
                      : stats.alertLevel === 'AMARILLA' ? 'var(--tone-warning-text)' : 'var(--tone-success-text)',
                padding: '14px',
                borderRadius: '12px',
                border: `1px solid ${
                  stats.alertLevel === 'ESTADO NEGRO' ? 'var(--tone-danger-border)'
                    : stats.alertLevel === 'NARANJA' ? 'var(--tone-orange-border)'
                      : stats.alertLevel === 'AMARILLA' ? 'var(--tone-warning-border)' : 'var(--tone-success-border)'
                }`,
              }}>
                {stats.alertLevel === 'ESTADO NEGRO' ? <ShieldAlert size={32} />
                  : stats.alertLevel === 'NARANJA' || stats.alertLevel === 'AMARILLA' ? <AlertTriangle size={32} />
                    : <CheckCircle size={32} />}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <span style={{ fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    Estado Clínico del Establecimiento (Dotación {stats.totalBeds} Camas DEIS)
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => setShowSaturationModal(true)}
                      style={{
                        background: 'var(--tone-info-bg)',
                        border: '1px solid var(--tone-info-border)',
                        color: 'var(--tone-info-text)',
                        padding: '4px 10px',
                        borderRadius: '8px',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <AlertCircle size={14} /> Definición e Índice de Saturación
                    </button>
                    <span style={{
                      fontSize: '0.85rem',
                      padding: '4px 10px',
                      borderRadius: '8px',
                      fontWeight: 700,
                      background: 'var(--surface-card)',
                      border: '1px solid var(--border-light)',
                      color: 'var(--text-primary)',
                      fontVariantNumeric: 'tabular-nums',
                    }}>
                      Índice de Alerta: {stats.alertScore} / 100
                    </span>
                  </div>
                </div>

                <h3 style={{ fontSize: '1.35rem', fontWeight: 800, marginTop: '4px', color: 'var(--text-primary)' }}>
                  {stats.alertLevel === 'ESTADO NEGRO' ? 'ESTADO NEGRO DETECTADO (Saturación Extrema)'
                    : stats.alertLevel === 'NARANJA' ? 'ALERTA OPERATIVA NARANJA (Saturación Alta)'
                      : stats.alertLevel === 'AMARILLA' ? 'ALERTA PREVENTIVA AMARILLA (Saturación Media)'
                        : 'ESTADO OPERATIVO NORMAL (Estable)'}
                </h3>

                <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: '6px', lineHeight: 1.5 }}>
                  {stats.alertLevel === 'ESTADO NEGRO' ? 'El establecimiento experimenta un bloqueo crítico de flujo de camas. El índice de ocupación global supera el 95%, o se presentan demandas críticas imposibles de absorber. Se requiere activar protocolos de egresos rápidos (HODOM, derivaciones secundarias) y posponer ingresos selectivos.'
                    : stats.alertLevel === 'NARANJA' ? 'Capacidad de camas al límite crítico (>85% ocupación) o desajuste grave de tipos de camas. Riesgo de no disponibilidad inminente ante emergencias complejas. Monitorear altas y agilizar turnaround de aseo.'
                      : stats.alertLevel === 'AMARILLA' ? 'Carga operacional moderada. Se aconseja revisar los pacientes con criterios de egreso a Hospitalización Domiciliaria (HODOM) y dar seguimiento a las camas en limpieza.'
                        : 'El establecimiento dispone de capacidad operativa óptima. El balance entre ingresos de urgencia y egresos se mantiene en rango de estabilidad.'}
                </p>

                {stats.alertReasons.length > 0 && (
                  <div style={{ marginTop: '16px', padding: '14px', background: 'var(--surface-card)', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-secondary)', letterSpacing: '0.04em', display: 'block', marginBottom: '8px' }}>
                      Evidencia en Tiempo Real:
                    </span>
                    <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {stats.alertReasons.map((reason, idx) => (
                        <li key={idx} style={{ fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                          {reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ACCESO RÁPIDO: DINÁMICA TEMPORAL & MAPA DE CALOR REAL BAJO DEMANDA */}
          <div style={{
            background: 'var(--tone-orange-bg)',
            border: '1px solid var(--tone-orange-border)',
            borderRadius: '14px',
            padding: '16px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div style={{ background: 'var(--surface-card)', color: 'var(--tone-orange-text)', border: '1px solid var(--tone-orange-border)', padding: '10px', borderRadius: '10px' }}>
                <Flame size={24} />
              </div>
              <div>
                <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  Dinámica Temporal Histórica y Mapa de Calor Real (Bajo Demanda)
                </h4>
                <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Reconstruye curvas reales de ocupación DEIS, días pico y matriz semanal solo para el rango de fechas que consultes (optimizado para cuidar lecturas de Firebase).
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('temporal_analytics')}
              className="glass-button primary"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', padding: '8px 14px' }}
            >
              <TrendingUp size={15} /> Abrir Analítica Histórica →
            </button>
          </div>

          {/* MAIN INDICATORS GRID */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
            {/* CARD 1: GLOBAL OCCUPANCY */}
            <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', minHeight: '220px' }}>
              <div style={{ position: 'relative', width: '120px', height: '120px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="120" height="120" viewBox="0 0 120 120" style={{ transform: 'rotate(-90deg)' }}>
                  <circle cx="60" cy="60" r="50" fill="transparent" stroke="var(--border-subtle)" strokeWidth="8" />
                  <circle
                    cx="60" cy="60" r="50" fill="transparent"
                    stroke={
                      stats.globalOccupancy >= 95 ? 'var(--tone-danger-text)'
                        : stats.globalOccupancy >= 85 ? 'var(--tone-orange-text)'
                          : stats.globalOccupancy >= 70 ? 'var(--tone-warning-text)' : 'var(--tone-success-text)'
                    }
                    strokeWidth="8"
                    strokeDasharray="314"
                    strokeDashoffset={314 - (314 * stats.globalOccupancy) / 100}
                    style={{ transition: 'stroke-dashoffset 0.8s ease' }}
                  />
                </svg>
                <div style={{ position: 'absolute', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <span style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>{stats.globalOccupancy}%</span>
                  <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Ocupación</span>
                </div>
              </div>
              <span style={{ fontSize: '0.82rem', marginTop: '12px', color: 'var(--text-secondary)', fontWeight: 500 }}>
                {stats.occupiedBeds} de {stats.activeBeds} camas activas ocupadas
              </span>
            </div>

            {/* CARD 2: DEMANDA (LISTA DE ESPERA) */}
            <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '14px', minHeight: '220px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Users size={20} color="var(--accent)" />
                  <h4 style={{ fontSize: '0.9rem', fontWeight: 700, margin: 0 }}>Demanda Esperando Cama</h4>
                </div>
                <span style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--accent)', fontVariantNumeric: 'tabular-nums' }}>{stats.waitingTotal}</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px', background: 'var(--inset-bg)', borderRadius: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Espera Crítica UPC:</span>
                  <strong style={{ color: stats.categories.upc.required > 0 ? 'var(--tone-danger-text)' : 'var(--text-primary)' }}>
                    {stats.categories.upc.required} paciente(s)
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Espera Medios/Básicos:</span>
                  <strong>{stats.categories.medios.required + stats.categories.basicos.required} paciente(s)</strong>
                </div>
              </div>

              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Clock size={14} />
                <span>Tiempo de espera prom: <strong>{stats.avgWaitHours} hrs</strong></span>
              </div>
            </div>

            {/* CARD 3: CAMAS BLOQUEADAS */}
            <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '14px', minHeight: '220px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Lock size={20} color="var(--tone-violet-text)" />
                  <h4 style={{ fontSize: '0.9rem', fontWeight: 700, margin: 0 }}>Camas Bloqueadas</h4>
                </div>
                <span style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--tone-violet-text)', fontVariantNumeric: 'tabular-nums' }}>{stats.blockedBeds}</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px', background: 'var(--inset-bg)', borderRadius: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Tasa de Bloqueo:</span>
                  <strong style={{ color: stats.blockedRate > 10 ? 'var(--tone-violet-text)' : 'var(--text-primary)' }}>{stats.blockedRate}% del total</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Camas en Aseo activo:</span>
                  <strong>{stats.cleaningBeds} cama(s)</strong>
                </div>
              </div>

              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <AlertCircle size={14} color="var(--tone-violet-text)" />
                <span>Causa principal: <strong>Infraestructura / RRHH</strong></span>
              </div>
            </div>
          </div>

          {/* REAL-TIME OFFER VS DEMAND MATCHER */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '18px', fontSize: '1.05rem', fontWeight: 700 }}>
              <RefreshCw size={18} color="var(--accent)" />
              Contraste de Oferta vs Demanda en Tiempo Real (Mismatch de Camas)
            </h3>

            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginBottom: '20px', lineHeight: 1.5 }}>
              La tabla compara las camas clínicamente disponibles en tiempo real (Oferta) contra las solicitudes ingresadas en lista de espera (Demanda). Un desajuste o mismatch ocurre cuando hay camas libres en el hospital, pero de un tipo o servicio que no coincide con las necesidades del paciente.
            </p>

            <div className="demand-offer-grid">
              {stats.mismatches.map((m) => {
                const isDeficit = m.deficit > 0;
                const isSaturated = m.available === 0 && m.required > 0;

                return (
                  <div key={m.key} className="glass-panel" style={{ padding: '16px', background: 'var(--surface-elevated)', border: '1px solid var(--border-subtle)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <strong style={{ fontSize: '0.9rem', color: 'var(--text-primary)' }}>{m.name}</strong>
                      {isDeficit ? (
                        <span className="stats-badge-danger">Déficit: -{m.deficit}</span>
                      ) : isSaturated ? (
                        <span className="stats-badge-danger">Saturada (0 disp.)</span>
                      ) : m.required > 0 ? (
                        <span className="stats-badge-warning">Equilibrado</span>
                      ) : (
                        <span className="stats-badge-success">Disponible</span>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '10px', marginTop: '14px', background: 'var(--inset-bg)', padding: '10px', borderRadius: '8px' }}>
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                        <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Oferta (Disp.)</span>
                        <strong style={{ fontSize: '1.1rem', color: m.available > 0 ? 'var(--accent)' : 'var(--text-muted)' }}>{m.available}</strong>
                      </div>
                      <div style={{ width: '1px', background: 'var(--border-subtle)' }} />
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                        <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Demanda (Req.)</span>
                        <strong style={{ fontSize: '1.1rem', color: m.required > 0 ? 'var(--accent)' : 'var(--text-muted)' }}>{m.required}</strong>
                      </div>
                    </div>

                    <div style={{ marginTop: '12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Uso del Servicio:</span>
                        <strong>{m.occupancy}%</strong>
                      </div>
                      <div className="progress-bar-track">
                        <div
                          className="progress-bar-fill"
                          style={{
                            width: `${m.occupancy}%`,
                            background: m.occupancy >= 95 ? 'var(--tone-danger-text)' : m.occupancy >= 80 ? 'var(--tone-orange-text)' : 'var(--accent)',
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* TAB 2: TRAZABILIDAD DE TIEMPOS (TRASLADOS BAJO DEMANDA)    */}
      {/* ────────────────────────────────────────────────────────── */}
      {activeTab === 'traceability' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

          {/* PATIENT JOURNEY FLOW TIMELINE */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '18px', fontSize: '1.05rem', fontWeight: 700 }}>
              <TrendingUp size={18} color="var(--accent)" />
              Flujo y Trazabilidad del Paciente en el Proceso de Hospitalización
            </h3>

            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginBottom: '24px', lineHeight: 1.5 }}>
              Trazabilidad longitudinal del ciclo de ingreso, asignación de cama, estadía clínica y flujo de egreso/traslado en el establecimiento.
            </p>

            <div className="timeline-container">
              <div className="timeline-step active">
                <div className="timeline-node"><FileText size={20} /></div>
                <strong style={{ fontSize: '0.85rem', marginTop: '10px', color: 'var(--text-primary)' }}>1. Solicitud</strong>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>Ingreso Formulario</span>
              </div>

              <div className={`timeline-step ${stats.waitingTotal > 4 ? 'danger' : 'active'}`}>
                <div className="timeline-node"><Clock size={20} /></div>
                <strong style={{ fontSize: '0.85rem', marginTop: '10px', color: 'var(--text-primary)' }}>2. Espera de Cama</strong>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>Promedio: {stats.avgWaitHours} hrs</span>
              </div>

              <div className="timeline-step active">
                <div className="timeline-node"><Bed size={20} /></div>
                <strong style={{ fontSize: '0.85rem', marginTop: '10px', color: 'var(--text-primary)' }}>3. Preparación</strong>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>Turnaround Aseo: {stats.avgCleaningWait} min</span>
              </div>

              <div className="timeline-step active">
                <div className="timeline-node"><Activity size={20} /></div>
                <strong style={{ fontSize: '0.85rem', marginTop: '10px', color: 'var(--text-primary)' }}>4. Acueste / Estadía</strong>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>GRD Inlier / Outlier</span>
              </div>

              <div className="timeline-step active">
                <div className="timeline-node"><ArrowRightLeft size={20} /></div>
                <strong style={{ fontSize: '0.85rem', marginTop: '10px', color: 'var(--text-primary)' }}>5. Egresos / Traslados</strong>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>Alta / HODOM / Interno</span>
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '20px' }}>

            {/* COLUMN 1: LISTA DE ESPERA EN TIEMPO REAL (0 LECTURAS EXTRA) */}
            <div className="glass-panel" style={{ padding: '24px' }}>
              <h4 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', fontSize: '0.95rem', fontWeight: 700 }}>
                <Clock size={16} color="var(--accent)" />
                Trazabilidad de Tiempos de Acueste (Lista de Espera Activa)
              </h4>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '20px' }}>
                <div style={{ padding: '14px', background: 'var(--inset-bg)', borderRadius: '10px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Demora Promedio</span>
                  <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--accent)', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>{stats.avgWaitHours} hrs</div>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Tiempo transcurrido desde ingreso</span>
                </div>
                <div style={{ padding: '14px', background: 'var(--inset-bg)', borderRadius: '10px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Demora Máxima</span>
                  <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--tone-danger-text)', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>{stats.longestWaitHours} hrs</div>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Paciente con mayor espera activa</span>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--surface-inset)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                  <span style={{ fontSize: '0.85rem' }}>Pacientes con más de 12 horas en espera:</span>
                  <strong style={{ color: stats.patientsOver12h > 0 ? 'var(--tone-orange-text)' : 'var(--text-primary)' }}>{stats.patientsOver12h}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--surface-inset)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                  <span style={{ fontSize: '0.85rem' }}>Pacientes con más de 24 horas en espera:</span>
                  <strong style={{ color: stats.patientsOver24h > 0 ? 'var(--tone-danger-text)' : 'var(--text-primary)' }}>{stats.patientsOver24h}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--surface-inset)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                  <span style={{ fontSize: '0.85rem' }}>Interconsultas activas pendientes:</span>
                  <strong style={{ color: stats.icPendientes > 0 ? 'var(--tone-warning-text)' : 'var(--text-primary)' }}>{stats.icPendientes}</strong>
                </div>
              </div>
            </div>

            {/* COLUMN 2: HISTORIAL DE TRASLADOS BAJO DEMANDA */}
            <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <h4 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>
                  <ArrowRightLeft size={16} color="var(--tone-violet-text)" />
                  Historial de Traslados y Turnaround (Bajo Demanda)
                </h4>
                {transferQueryResult && (
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '3px 8px', borderRadius: 6, background: 'var(--tone-info-bg)', border: '1px solid var(--tone-info-border)', color: 'var(--tone-info-text)' }}>
                    {transferQueryResult.meta.fromCache
                      ? 'En caché (0 lecturas)'
                      : `${transferQueryResult.meta.readsThisCall} lecturas Firestore`}
                  </span>
                )}
              </div>

              {/* Barra de consulta acotada */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', background: 'var(--surface-inset)', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.76rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                  <span>Desde:</span>
                  <input
                    type="date"
                    value={transferStartDate}
                    max={todayYmd}
                    onChange={(e) => setTransferStartDate(e.target.value)}
                    style={{ background: 'var(--surface-input)', border: '1px solid var(--border-subtle)', borderRadius: 6, padding: '4px 8px', color: 'var(--text-primary)', fontSize: '0.78rem', fontFamily: 'inherit' }}
                  />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.76rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                  <span>Hasta:</span>
                  <input
                    type="date"
                    value={transferEndDate}
                    max={todayYmd}
                    onChange={(e) => setTransferEndDate(e.target.value)}
                    style={{ background: 'var(--surface-input)', border: '1px solid var(--border-subtle)', borderRadius: 6, padding: '4px 8px', color: 'var(--text-primary)', fontSize: '0.78rem', fontFamily: 'inherit' }}
                  />
                </label>
                <button
                  type="button"
                  disabled={transferLoading}
                  onClick={() => handleRunTransfersQuery(false)}
                  className="glass-button primary"
                  style={{ padding: '6px 12px', fontSize: '0.78rem', marginLeft: 'auto' }}
                >
                  {transferLoading ? <RefreshCw size={14} className="insights-spin" /> : <Search size={14} />}
                  <span>{transferLoading ? 'Consultando...' : 'Consultar Traslados'}</span>
                </button>
              </div>

              {transferError && (
                <div style={{ padding: '10px 12px', borderRadius: 8, background: 'var(--tone-danger-bg)', border: '1px solid var(--tone-danger-border)', color: 'var(--tone-danger-text)', fontSize: '0.8rem' }}>
                  {transferError}
                </div>
              )}

              {!transferQueryResult ? (
                <div style={{ padding: '24px 16px', textAlign: 'center', background: 'var(--surface-inset)', borderRadius: 12, border: '1px dashed var(--border-light)' }}>
                  <Database size={26} color="var(--tone-violet-text)" style={{ marginBottom: 8 }} />
                  <p style={{ margin: '0 0 6px 0', fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Consulta optimizada sin lecturas automáticas
                  </p>
                  <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    Selecciona el rango de fechas y presiona <strong>Consultar Traslados</strong> para cargar únicamente los movimientos de ese período.
                  </p>
                </div>
              ) : (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div style={{ padding: '14px', background: 'var(--inset-bg)', borderRadius: '10px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Traslados del Período</span>
                      <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--tone-violet-text)', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>{transferStats.total}</div>
                      <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{transferQueryResult.range.startDate} → {transferQueryResult.range.endDate}</span>
                    </div>
                    <div style={{ padding: '14px', background: 'var(--inset-bg)', borderRadius: '10px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Estada Pre-Traslado</span>
                      <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--tone-success-text)', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>{transferStats.avgPreStayDays} días</div>
                      <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Tiempo promedio en cama origen</span>
                    </div>
                  </div>

                  <div>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: '8px' }}>
                      Corredores de Traslado Principales:
                    </span>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {transferStats.topRoutes.length > 0 ? (
                        transferStats.topRoutes.map((route, i) => (
                          <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', padding: '7px 12px', background: 'var(--surface-inset)', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <ArrowUpRight size={14} color="var(--tone-violet-text)" />
                              {route.name}
                            </span>
                            <strong>{route.count} casos ({route.percent}%)</strong>
                          </div>
                        ))
                      ) : (
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                          Sin traslados registrados en el período consultado.
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* TAB 3: DINÁMICA TEMPORAL REAL & MAPA DE CALOR BAJO DEMANDA */}
      {/* ────────────────────────────────────────────────────────── */}
      {activeTab === 'temporal_analytics' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

          {/* CONTROL HEADER & ON-DEMAND QUERY BAR */}
          <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ background: 'var(--tone-orange-bg)', color: 'var(--tone-orange-text)', border: '1px solid var(--tone-orange-border)', padding: '10px', borderRadius: '12px' }}>
                  <Flame size={24} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.22rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                    Dinámica Temporal Real y Mapa de Calor de Saturación
                  </h3>
                  <p style={{ margin: '2px 0 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    Reconstrucción histórica real sobre {stats.totalBeds} camas DEIS a partir de hospitalizaciones, altas y bloqueos registrados.
                  </p>
                </div>
              </div>

              {/* READ-OPTIMIZATION TELEMETRY PILL */}
              <div style={{
                background: temporalRecords ? 'var(--tone-success-bg)' : 'var(--tone-info-bg)',
                border: `1px solid ${temporalRecords ? 'var(--tone-success-border)' : 'var(--tone-info-border)'}`,
                color: temporalRecords ? 'var(--tone-success-text)' : 'var(--tone-info-text)',
                padding: '6px 12px',
                borderRadius: '8px',
                fontSize: '0.76rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}>
                <Database size={14} />
                {temporalRecords ? (
                  <span>
                    {temporalRecords.meta.fromCache
                      ? `En caché de sesión · 0 lecturas nuevas (${temporalRecords.meta.dischargesCount} altas + ${temporalRecords.meta.blockLogsCount} bloqueos)`
                      : `Consulta ejecutada: ${temporalRecords.meta.readsThisCall} lecturas · guardado en caché de sesión`}
                  </span>
                ) : (
                  <span>Modo ahorro activo · 0 lecturas Firestore (consulta solo bajo demanda)</span>
                )}
              </div>
            </div>

            <hr style={{ borderColor: 'var(--border-subtle)', margin: 0 }} />

            {/* ROW 1: PRESETS + DATE PICKERS + EXPLICIT QUERY BUTTON */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', fontWeight: 700, marginRight: 2 }}>Rangos rápidos:</span>
                {PERIOD_PRESETS.map((preset) => {
                  const pStart = preset.getStart();
                  const isActive = draftStartDate === pStart && draftEndDate === todayYmd;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={temporalLoading}
                      onClick={() => handleRunTemporalQuery(pStart, todayYmd, false)}
                      className={`insights-preset-chip ${isActive ? 'active' : ''}`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--surface-inset)', padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                  <Calendar size={14} color="var(--accent)" />
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Desde:</span>
                  <input
                    type="date"
                    value={draftStartDate}
                    max={todayYmd}
                    onChange={(e) => setDraftStartDate(e.target.value)}
                    style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.82rem', fontFamily: 'inherit' }}
                  />
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Hasta:</span>
                  <input
                    type="date"
                    value={draftEndDate}
                    max={todayYmd}
                    onChange={(e) => setDraftEndDate(e.target.value)}
                    style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.82rem', fontFamily: 'inherit' }}
                  />
                </div>

                <button
                  type="button"
                  disabled={temporalLoading}
                  onClick={() => handleRunTemporalQuery(null, null, false)}
                  className="glass-button primary"
                  style={{ padding: '8px 16px', fontSize: '0.82rem', fontWeight: 700 }}
                >
                  {temporalLoading ? <RefreshCw size={15} className="insights-spin" /> : <Search size={15} />}
                  <span>
                    {temporalLoading
                      ? 'Consultando...'
                      : hasUnsyncedTemporalDraft
                        ? 'Aplicar Nuevo Período'
                        : 'Consultar Período'}
                  </span>
                </button>

                {temporalRecords && (
                  <button
                    type="button"
                    disabled={temporalLoading}
                    onClick={() => handleRunTemporalQuery(null, null, true)}
                    className="glass-button secondary"
                    title="Volver a leer datos frescos desde Firestore"
                    style={{ padding: '8px 12px', fontSize: '0.78rem' }}
                  >
                    <RefreshCw size={14} className={temporalLoading ? 'insights-spin' : ''} />
                    <span>Refrescar</span>
                  </button>
                )}
              </div>
            </div>

            {temporalError && (
              <div style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--tone-danger-bg)', border: '1px solid var(--tone-danger-border)', color: 'var(--tone-danger-text)', fontSize: '0.82rem' }}>
                {temporalError}
              </div>
            )}

            {/* ROW 2: CLIENT-SIDE FILTERS (0 EXTRA FIRESTORE READS) */}
            {temporalRecords && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Categoría DEIS:</span>
                  <select
                    className="glass-input"
                    value={temporalCategory}
                    onChange={(e) => {
                      setTemporalCategory(e.target.value);
                      setSelectedHeatCell(null);
                      setHoveredPoint(null);
                    }}
                    style={{ padding: '7px 12px', borderRadius: '10px', fontSize: '0.82rem', fontWeight: 600, width: 'auto' }}
                  >
                    <option value="all">Todas las Categorías ({stats.totalBeds} Camas)</option>
                    <option value="upc">Camas Críticas / UPC ({stats.categories.upc.total})</option>
                    <option value="medios">Cuidados Medios ({stats.categories.medios.total})</option>
                    <option value="basicos">Cuidados Básicos ({stats.categories.basicos.total})</option>
                    <option value="gine_puerperio">GINE / PUERPERIO ({stats.categories.gine_puerperio.total})</option>
                    <option value="infantil">Infantil / Neo ({stats.categories.infantil.total})</option>
                  </select>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'var(--surface-inset)', padding: '4px', borderRadius: '10px', border: '1px solid var(--border-subtle)', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', padding: '0 6px', fontWeight: 600 }}>Desglose (0 lecturas):</span>
                  <button
                    type="button"
                    onClick={() => { setTemporalGranularity('month'); setHoveredPoint(null); }}
                    className={`glass-button ${temporalGranularity === 'month' ? 'primary' : 'secondary'}`}
                    style={{ padding: '6px 12px', fontSize: '0.78rem', borderRadius: '8px' }}
                  >
                    Promedio Diario
                  </button>
                  <button
                    type="button"
                    onClick={() => { setTemporalGranularity('continuous'); setHoveredPoint(null); }}
                    className={`glass-button ${temporalGranularity === 'continuous' ? 'primary' : 'secondary'}`}
                    style={{ padding: '6px 12px', fontSize: '0.78rem', borderRadius: '8px' }}
                  >
                    Desglose Horario (00:00–23:59)
                  </button>
                  <button
                    type="button"
                    onClick={() => { setTemporalGranularity('year'); setHoveredPoint(null); }}
                    className={`glass-button ${temporalGranularity === 'year' ? 'primary' : 'secondary'}`}
                    style={{ padding: '6px 12px', fontSize: '0.78rem', borderRadius: '8px' }}
                  >
                    Promedio Mensual
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* EMPTY STATE BEFORE FIRST ON-DEMAND QUERY */}
          {!temporalAnalyticsData && !temporalLoading && (
            <div className="glass-panel" style={{ padding: '42px 28px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px' }}>
              <div style={{ width: 62, height: 62, borderRadius: '50%', background: 'var(--accent-dim)', border: '1.5px solid var(--accent-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)' }}>
                <Calendar size={28} />
              </div>
              <h4 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Consulta Histórica Bajo Demanda (Protección de Cuota Firebase)
              </h4>
              <p style={{ margin: 0, maxWidth: '620px', fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                Para evitar lecturas innecesarias o actualizaciones permanentes en segundo plano, esta pestaña solo consulta Firestore cuando eliges un período y presionas <strong>Consultar Período</strong>. Una vez descargado, cambiar de categoría, desglose o acotar fechas usa caché local con <strong>0 lecturas adicionales</strong>.
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 6 }}>
                <button
                  type="button"
                  onClick={() => handleRunTemporalQuery(defaultStartYmd, todayYmd, false)}
                  className="glass-button primary"
                  style={{ padding: '10px 20px', fontSize: '0.88rem', fontWeight: 700 }}
                >
                  <Search size={16} />
                  <span>Consultar Últimos 30 Días (Recomendado)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRunTemporalQuery('2026-08-01', todayYmd, false)}
                  className="glass-button secondary"
                  style={{ padding: '10px 18px', fontSize: '0.84rem', fontWeight: 600 }}
                >
                  <Calendar size={15} />
                  <span>Consultar Desde 01/08/2026 a Hoy</span>
                </button>
              </div>
              {cacheStatus.hasTemporalData && (
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Caché disponible en sesión desde {new Date(cacheStatus.coveredFromIso).toLocaleDateString('es-CL')}.
                </span>
              )}
            </div>
          )}

          {/* LOADING STATE */}
          {temporalLoading && (
            <div className="glass-panel" style={{ padding: '44px 24px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
              <RefreshCw size={32} color="var(--accent)" className="insights-spin" />
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Consultando período {draftStartDate} → {draftEndDate} en Firestore...
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Descargando únicamente los registros del rango solicitado (sin listeners permanentes).
              </div>
            </div>
          )}

          {/* REAL ANALYTICS RESULTS */}
          {temporalAnalyticsData && !temporalLoading && (
            <>
              {/* PERIOD REAL KPI STRIP */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px' }}>
                <div className="glass-panel" style={{ padding: '16px 18px' }}>
                  <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--text-secondary)', fontWeight: 700 }}>Ocupación Promedio Real</span>
                  <div style={{ fontSize: '1.55rem', fontWeight: 800, color: 'var(--accent)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                    {temporalAnalyticsData.summary.avgOccupancyRate}%
                  </div>
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    {temporalAnalyticsData.summary.avgOccupied} de {temporalAnalyticsData.curTotalBeds} camas DEIS ({temporalAnalyticsData.summary.daysCount} días)
                  </span>
                </div>

                <div className="glass-panel" style={{ padding: '16px 18px' }}>
                  <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--text-secondary)', fontWeight: 700 }}>Día Pico de Saturación</span>
                  <div style={{ fontSize: '1.55rem', fontWeight: 800, color: temporalAnalyticsData.summary.peakDay?.color || 'var(--text-primary)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                    {temporalAnalyticsData.summary.peakDay ? `${temporalAnalyticsData.summary.peakDay.score} pts` : '—'}
                  </div>
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    {temporalAnalyticsData.summary.peakDay
                      ? `${temporalAnalyticsData.summary.peakDay.fullDate} (${temporalAnalyticsData.summary.peakDay.occupancyRate}% ocup.)`
                      : 'Sin registros'}
                  </span>
                </div>

                <div className="glass-panel" style={{ padding: '16px 18px' }}>
                  <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--text-secondary)', fontWeight: 700 }}>Ingresos DEIS en Período</span>
                  <div style={{ fontSize: '1.55rem', fontWeight: 800, color: 'var(--tone-info-text)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                    {temporalAnalyticsData.summary.totalAdmissions}
                  </div>
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    Acuestes efectivos con fecha registrada
                  </span>
                </div>

                <div className="glass-panel" style={{ padding: '16px 18px' }}>
                  <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--text-secondary)', fontWeight: 700 }}>Altas DEIS en Período</span>
                  <div style={{ fontSize: '1.55rem', fontWeight: 800, color: 'var(--tone-success-text)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                    {temporalAnalyticsData.summary.totalDischarges}
                  </div>
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    Excluye egresos puros de espera y No DEIS
                  </span>
                </div>
              </div>

              {/* DYNAMIC REAL HIGHLIGHT CARDS */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
                <div style={{
                  background: 'var(--tone-danger-bg)',
                  border: '1px solid var(--tone-danger-border)',
                  borderRadius: '14px',
                  padding: '16px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                }}>
                  <div style={{ background: 'var(--surface-card)', color: 'var(--tone-danger-text)', border: '1px solid var(--tone-danger-border)', padding: '10px', borderRadius: '10px' }}>
                    <AlertTriangle size={24} />
                  </div>
                  <div>
                    <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--tone-danger-text)', fontWeight: 800, letterSpacing: '0.05em' }}>
                      Franja de Mayor Presión Asistencial (Real)
                    </span>
                    <h5 style={{ margin: '2px 0 0 0', fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                      {temporalAnalyticsData.peakWindow}
                    </h5>
                    <p style={{ margin: '2px 0 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      {temporalAnalyticsData.peakCell
                        ? `Prom. ${temporalAnalyticsData.peakCell.avgOccupiedBeds} camas ocupadas · ${temporalAnalyticsData.peakCell.admissions} ingresos / ${temporalAnalyticsData.peakCell.discharges} altas registradas en esa franja.`
                        : 'Sin muestras suficientes.'}
                    </p>
                  </div>
                </div>

                <div style={{
                  background: 'var(--tone-success-bg)',
                  border: '1px solid var(--tone-success-border)',
                  borderRadius: '14px',
                  padding: '16px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                }}>
                  <div style={{ background: 'var(--surface-card)', color: 'var(--tone-success-text)', border: '1px solid var(--tone-success-border)', padding: '10px', borderRadius: '10px' }}>
                    <CheckCircle size={24} />
                  </div>
                  <div>
                    <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--tone-success-text)', fontWeight: 800, letterSpacing: '0.05em' }}>
                      Franja de Mayor Disponibilidad Operativa (Real)
                    </span>
                    <h5 style={{ margin: '2px 0 0 0', fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                      {temporalAnalyticsData.quietWindow}
                    </h5>
                    <p style={{ margin: '2px 0 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      {temporalAnalyticsData.quietCell
                        ? `Prom. ${temporalAnalyticsData.quietCell.avgOccupiedBeds} camas ocupadas · mayor holgura real observada en el período consultado.`
                        : 'Sin muestras suficientes.'}
                    </p>
                  </div>
                </div>
              </div>

              {/* VISUAL COMPONENT 1: CURVA REAL DE ÍNDICE DE RIESGO */}
              <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                  <div>
                    <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <TrendingUp size={18} color="var(--tone-orange-text)" />
                      Curva Continua del Índice de Riesgo Asistencial (0 – 100 pts)
                    </h4>
                    <p style={{ margin: '3px 0 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      Período real: <strong>{temporalAnalyticsData.summary.firstDateLabel}</strong> al <strong>{temporalAnalyticsData.summary.lastDateLabel}</strong>
                      {temporalGranularity === 'continuous' && temporalAnalyticsData.isSingleDayHourlyMode && temporalAnalyticsData.hourlyFocusDayKey && (
                        <> · Desglose 24h del día <strong>{temporalAnalyticsData.hourlyFocusDayKey.split('-').reverse().join('/')}</strong></>
                      )}
                    </p>
                  </div>

                  {/* Selector de día específico cuando estamos en Desglose Horario sobre rangos > 10 días */}
                  {temporalGranularity === 'continuous' && temporalAnalyticsData.isSingleDayHourlyMode && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Día en detalle 24h:</span>
                      <select
                        className="glass-input"
                        value={temporalAnalyticsData.hourlyFocusDayKey || ''}
                        onChange={(e) => { setSelectedHourlyDayKey(e.target.value); setHoveredPoint(null); }}
                        style={{ padding: '5px 10px', fontSize: '0.78rem', width: 'auto' }}
                      >
                        {temporalAnalyticsData.dailySummaries.map((d) => (
                          <option key={d.dayKey} value={d.dayKey}>
                            {d.fullDate} ({d.score} pts · {d.occupancyRate}%)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* COLOR LEGEND */}
                  <div style={{ display: 'flex', gap: '12px', fontSize: '0.75rem', fontWeight: 700, flexWrap: 'wrap' }}>
                    <span style={{ color: 'var(--tone-success-text)', display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--tone-success-text)' }} /> Normal (&lt;35)</span>
                    <span style={{ color: 'var(--tone-warning-text)', display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--tone-warning-text)' }} /> Amarilla (35–59)</span>
                    <span style={{ color: 'var(--tone-orange-text)', display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--tone-orange-text)' }} /> Naranja (60–79)</span>
                    <span style={{ color: 'var(--tone-danger-text)', display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--tone-danger-text)' }} /> Estado Negro (≥80)</span>
                  </div>
                </div>

                {/* INTERACTIVE HOVER / SELECTION INSPECTOR BAR */}
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                  padding: '10px 14px',
                  borderRadius: '10px',
                  background: 'var(--surface-inset)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '0.8rem',
                  minHeight: '42px',
                }}>
                  {hoveredPoint ? (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <strong style={{ color: 'var(--text-primary)' }}>{hoveredPoint.fullDate}</strong>
                        <span style={{ color: hoveredPoint.color, fontWeight: 800 }}>
                          {hoveredPoint.score} pts
                        </span>
                        <span style={{ color: 'var(--text-secondary)' }}>
                          Ocupación: <strong style={{ color: 'var(--text-primary)' }}>{hoveredPoint.occupancyRate}%</strong> ({hoveredPoint.occupied}/{hoveredPoint.total} camas)
                        </span>
                        <span style={{ color: 'var(--text-secondary)' }}>
                          Bloqueadas: <strong style={{ color: 'var(--text-primary)' }}>{hoveredPoint.blocked}</strong>
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 12, color: 'var(--text-secondary)' }}>
                        <span>Ingresos: <strong style={{ color: 'var(--tone-info-text)' }}>+{hoveredPoint.admissions}</strong></span>
                        <span>Altas: <strong style={{ color: 'var(--tone-success-text)' }}>{hoveredPoint.discharges}</strong></span>
                      </div>
                    </>
                  ) : (
                    <span style={{ color: 'var(--text-muted)' }}>
                      Pasa el cursor sobre cualquier nodo para inspeccionar ocupación real, ingresos y altas. Haz clic en un día para ver su desglose 24 horas.
                    </span>
                  )}
                </div>

                {/* SVG CHART WITH RIGHT MARGIN PROTECTION (ZERO OVERLAP WITH THRESHOLD LABELS) */}
                <div style={{
                  position: 'relative',
                  width: '100%',
                  overflowX: 'auto',
                  background: 'var(--surface-inset)',
                  borderRadius: '12px',
                  border: '1px solid var(--border-subtle)',
                  padding: '16px 16px 18px 16px',
                  scrollbarWidth: 'thin',
                  scrollbarColor: 'var(--scrollbar-thumb) var(--scrollbar-track)',
                }}>
                  {(() => {
                    const pts = temporalAnalyticsData.points || [];
                    const totalPts = pts.length;
                    if (totalPts === 0) {
                      return (
                        <div style={{ padding: '40px 16px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
                          No existen datos reconstruibles para el rango y categoría seleccionados.
                        </div>
                      );
                    }

                    const isContinuous = temporalGranularity === 'continuous';
                    const leftPad = 32;
                    const rightPad = 175; // Espacio reservado para etiquetas de umbral a la derecha (evita colisión con últimos puntos)
                    const stepPx = isContinuous ? 40 : (temporalGranularity === 'year' ? 120 : 54);
                    const plotWidth = Math.max(700, Math.max(1, totalPts - 1) * stepPx);
                    const chartWidth = leftPad + plotWidth + rightPad;
                    const svgHeight = isContinuous && !temporalAnalyticsData.isSingleDayHourlyMode ? 236 : 206;

                    const getX = (idx) => {
                      if (totalPts === 1) return leftPad + plotWidth / 2;
                      return leftPad + (idx / (totalPts - 1)) * plotWidth;
                    };
                    const getY = (score) => 160 - (score / 100) * 140;

                    let areaD = '';
                    if (totalPts > 1) {
                      areaD = pts.reduce((acc, p, idx) => {
                        const cx = getX(idx);
                        const cy = getY(p.score);
                        return idx === 0 ? `M ${cx} ${cy}` : `${acc} L ${cx} ${cy}`;
                      }, '');
                      areaD += ` L ${getX(totalPts - 1)} 165 L ${getX(0)} 165 Z`;
                    }

                    return (
                      <svg width={chartWidth} height={svgHeight} viewBox={`0 0 ${chartWidth} ${svgHeight}`} style={{ display: 'block', minWidth: '100%' }}>
                        <defs>
                          <linearGradient id="areaRiskGradReal" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.24" />
                            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.0" />
                          </linearGradient>
                        </defs>

                        {/* Horizontal Risk Level Threshold Lines */}
                        <line x1={leftPad - 10} y1={getY(80)} x2={chartWidth - 8} y2={getY(80)} stroke="var(--tone-danger-text)" strokeWidth="1" strokeDasharray="4 4" opacity="0.45" />
                        <text x={chartWidth - 8} y={getY(80) - 5} fill="var(--tone-danger-text)" fontSize="10" textAnchor="end" fontWeight="700">80 pts (Estado Negro)</text>

                        <line x1={leftPad - 10} y1={getY(60)} x2={chartWidth - 8} y2={getY(60)} stroke="var(--tone-orange-text)" strokeWidth="1" strokeDasharray="4 4" opacity="0.45" />
                        <text x={chartWidth - 8} y={getY(60) - 5} fill="var(--tone-orange-text)" fontSize="10" textAnchor="end" fontWeight="700">60 pts (Alerta Naranja)</text>

                        <line x1={leftPad - 10} y1={getY(35)} x2={chartWidth - 8} y2={getY(35)} stroke="var(--tone-warning-text)" strokeWidth="1" strokeDasharray="4 4" opacity="0.45" />
                        <text x={chartWidth - 8} y={getY(35) - 5} fill="var(--tone-warning-text)" fontSize="10" textAnchor="end" fontWeight="700">35 pts (Alerta Amarilla)</text>

                        {areaD && <path d={areaD} fill="url(#areaRiskGradReal)" />}

                        {/* Segmented Polyline */}
                        {pts.map((p, idx) => {
                          if (idx === 0) return null;
                          const prev = pts[idx - 1];
                          return (
                            <line
                              key={`seg-${idx}`}
                              x1={getX(idx - 1)}
                              y1={getY(prev.score)}
                              x2={getX(idx)}
                              y2={getY(p.score)}
                              stroke={p.color}
                              strokeWidth="3"
                              strokeLinecap="round"
                            />
                          );
                        })}

                        {/* Nodes & Labels */}
                        {pts.map((p, idx) => {
                          const cx = getX(idx);
                          const cy = getY(p.score);
                          const isHovered = hoveredPoint?.fullDate === p.fullDate;

                          const handleNodeClick = () => {
                            setHoveredPoint(p);
                            if (temporalGranularity === 'year') {
                              setTemporalGranularity('month');
                            } else if (temporalGranularity === 'month' && p.dayKey) {
                              setSelectedHourlyDayKey(p.dayKey);
                              setTemporalGranularity('continuous');
                            } else if (temporalGranularity === 'continuous') {
                              setTemporalGranularity('month');
                            }
                          };

                          return (
                            <g
                              key={`pt-${idx}`}
                              style={{ cursor: 'pointer' }}
                              onMouseEnter={() => setHoveredPoint(p)}
                              onClick={handleNodeClick}
                            >
                              {/* Day Divider in multi-day hourly continuous mode */}
                              {isContinuous && !temporalAnalyticsData.isSingleDayHourlyMode && p.isNewDay && (
                                <>
                                  <line x1={cx} y1="10" x2={cx} y2="165" stroke="var(--tone-info-border)" strokeWidth="1.2" strokeDasharray="3 3" />
                                  <rect x={cx} y="198" width={Math.min(180, 24 * stepPx - 6)} height="22" rx="4" fill="var(--tone-info-bg)" stroke="var(--tone-info-border)" strokeWidth="1" />
                                  <text x={cx + 8} y="213" fill="var(--tone-info-text)" fontSize="10.5" fontWeight="800" textAnchor="start">
                                    {p.dateShort} (00:00–23:59)
                                  </text>
                                </>
                              )}

                              {/* Invisible larger hit area for effortless hover/click */}
                              <circle cx={cx} cy={cy} r={14} fill="transparent" />

                              {/* Visible point */}
                              <circle
                                cx={cx}
                                cy={cy}
                                r={isHovered ? 7 : (isContinuous ? 4 : 5.5)}
                                fill={p.color}
                                stroke="var(--surface-card)"
                                strokeWidth="2"
                              />

                              {/* Score value above point */}
                              {(!isContinuous || idx % 2 === 0 || p.score >= 80 || isHovered) && (
                                <text
                                  x={cx}
                                  y={cy - 9}
                                  fill="var(--text-primary)"
                                  fontSize={isContinuous ? '8.5' : '9.5'}
                                  textAnchor="middle"
                                  fontWeight="800"
                                >
                                  {p.score}
                                </text>
                              )}

                              {/* X-Axis label */}
                              <text
                                x={cx}
                                y="182"
                                fill={isContinuous ? (p.hour % 4 === 0 ? 'var(--tone-info-text)' : 'var(--text-muted)') : 'var(--tone-info-text)'}
                                fontSize={isContinuous ? '8.5' : '10'}
                                textAnchor="middle"
                                fontWeight={isContinuous ? (p.hour % 4 === 0 ? '800' : '600') : '700'}
                              >
                                {isContinuous ? (p.hour % 2 === 0 ? p.shortHour : '') : p.label}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    );
                  })()}
                </div>

                {/* STACKED BAR: REAL PERIOD BED DISTRIBUTION (ZERO OVERLAPPING LABELS) */}
                {(() => {
                  const total = Math.max(1, temporalAnalyticsData.curTotalBeds);
                  const occ = temporalAnalyticsData.summary.avgOccupied;
                  const avail = temporalAnalyticsData.summary.avgAvailable;
                  const blk = temporalAnalyticsData.summary.avgBlocked;
                  const occPct = Math.round((occ / total) * 100);
                  const blkPct = Math.round((blk / total) * 100);
                  const availPct = Math.max(0, 100 - occPct - blkPct);

                  return (
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                        <h5 style={{ margin: 0, fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                          Distribución Promedio de Camas DEIS en el Período Consultado ({total} camas)
                        </h5>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          Promedios reales del rango {temporalAnalyticsData.summary.firstDateLabel} – {temporalAnalyticsData.summary.lastDateLabel}
                        </span>
                      </div>

                      <div style={{ display: 'flex', height: '26px', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--border-subtle)', background: 'var(--surface-inset)' }}>
                        {occPct > 0 && (
                          <div
                            style={{ width: `${occPct}%`, background: 'var(--accent-solid)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: 800, color: 'var(--accent-on-solid)', whiteSpace: 'nowrap', overflow: 'hidden' }}
                            title={`Ocupadas promedio: ${occ} (${occPct}%)`}
                          >
                            {occPct >= 14 ? `${occ} Ocupadas (${occPct}%)` : ''}
                          </div>
                        )}
                        {availPct > 0 && (
                          <div
                            style={{ width: `${availPct}%`, background: 'var(--status-available)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: 800, color: 'var(--accent-on-solid)', whiteSpace: 'nowrap', overflow: 'hidden' }}
                            title={`Disponibles / Aseo promedio: ${avail} (${availPct}%)`}
                          >
                            {availPct >= 14 ? `${avail} Disponibles (${availPct}%)` : ''}
                          </div>
                        )}
                        {blkPct > 0 && (
                          <div
                            style={{ width: `${blkPct}%`, background: 'var(--status-occupied)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: 800, color: 'var(--accent-on-solid)', whiteSpace: 'nowrap', overflow: 'hidden' }}
                            title={`Inhabilitadas / Bloqueadas promedio: ${blk} (${blkPct}%)`}
                          >
                            {blkPct >= 14 ? `${blk} Bloq. (${blkPct}%)` : ''}
                          </div>
                        )}
                      </div>

                      {/* Leyenda limpia sin solapamientos */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', marginTop: '10px', fontSize: '0.78rem', color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--accent-solid)' }} />
                          <strong>{occ}</strong> Ocupadas ({occPct}%)
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--status-available)' }} />
                          <strong>{avail}</strong> Disponibles / Aseo ({availPct}%)
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--status-occupied)' }} />
                          <strong>{blk}</strong> Inhabilitadas / Bloqueadas ({blkPct}%)
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* VISUAL COMPONENT 2: REAL 7×6 HEATMAP MATRIX */}
              <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                  <div>
                    <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Grid size={18} color="var(--tone-success-text)" />
                      Matriz de Calor Real: Saturación por Día de la Semana y Horario
                    </h4>
                    <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      Calculada sobre todos los días del período consultado. Haz clic en cualquier celda para auditar ingresos, altas y ocupación promedio de esa franja.
                    </p>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', fontSize: '0.74rem', fontWeight: 700, flexWrap: 'wrap' }}>
                    <span style={{ background: 'var(--tone-success-bg)', border: '1px solid var(--tone-success-border)', color: 'var(--tone-success-text)', padding: '4px 8px', borderRadius: '6px' }}>
                      &lt;35 pts Normal
                    </span>
                    <span style={{ background: 'var(--tone-warning-bg)', border: '1px solid var(--tone-warning-border)', color: 'var(--tone-warning-text)', padding: '4px 8px', borderRadius: '6px' }}>
                      35–59 pts Preventiva
                    </span>
                    <span style={{ background: 'var(--tone-orange-bg)', border: '1px solid var(--tone-orange-border)', color: 'var(--tone-orange-text)', padding: '4px 8px', borderRadius: '6px' }}>
                      60–79 pts Alta Tensión
                    </span>
                    <span style={{ background: 'var(--tone-danger-bg)', border: '1px solid var(--tone-danger-border)', color: 'var(--tone-danger-text)', padding: '4px 8px', borderRadius: '6px' }}>
                      ≥80 pts Estado Negro
                    </span>
                  </div>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '6px', textAlign: 'center' }}>
                    <thead>
                      <tr>
                        <th style={{ padding: '10px', textAlign: 'left', color: 'var(--text-secondary)', fontSize: '0.8rem', fontWeight: 700 }}>
                          Día / Franja Horaria
                        </th>
                        {temporalAnalyticsData.timeSlots.map((slot) => (
                          <th key={slot.id} style={{ padding: '10px 6px', color: 'var(--text-primary)', fontSize: '0.78rem', fontWeight: 700 }}>
                            <div>{slot.label}</div>
                            <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', fontWeight: 400 }}>{slot.name}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {temporalAnalyticsData.heatmapMatrix.map((row, rIdx) => (
                        <tr key={rIdx}>
                          <td style={{ padding: '12px 14px', textAlign: 'left', fontWeight: 800, color: 'var(--text-primary)', fontSize: '0.85rem', background: 'var(--surface-inset)', border: '1px solid var(--border-subtle)', borderRadius: '8px' }}>
                            {row.day}
                          </td>
                          {row.slots.map((cell, cIdx) => {
                            const isSelected = selectedHeatCell?.day === cell.day && selectedHeatCell?.slot === cell.slot;
                            return (
                              <td
                                key={cIdx}
                                onClick={() => cell.hasData && setSelectedHeatCell(cell)}
                                style={{
                                  background: cell.bg,
                                  border: `1.5px solid ${cell.border}`,
                                  borderRadius: '10px',
                                  padding: '12px 8px',
                                  cursor: cell.hasData ? 'pointer' : 'default',
                                  opacity: cell.hasData ? 1 : 0.55,
                                  transition: 'all 0.18s ease',
                                  transform: isSelected ? 'scale(1.04)' : 'none',
                                  boxShadow: isSelected ? '0 0 0 2px var(--accent-border)' : 'none',
                                }}
                              >
                                <div style={{ fontSize: '0.98rem', fontWeight: 900, color: cell.color, fontVariantNumeric: 'tabular-nums' }}>
                                  {cell.hasData ? `${cell.score} pts` : '—'}
                                </div>
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-primary)', marginTop: '2px', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                                  {cell.hasData ? `${cell.avgOccupancy}% Ocup.` : 'Sin muestra'}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {selectedHeatCell && (
                  <div style={{
                    background: 'var(--surface-elevated)',
                    border: `1px solid ${selectedHeatCell.border}`,
                    borderRadius: '12px',
                    padding: '16px 20px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '12px',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ background: selectedHeatCell.bg, border: `1px solid ${selectedHeatCell.border}`, color: selectedHeatCell.color, padding: '10px', borderRadius: '10px' }}>
                        <Eye size={20} />
                      </div>
                      <div>
                        <h5 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                          Auditoría Real de Franja: {selectedHeatCell.day} ({selectedHeatCell.slot} · {selectedHeatCell.slotName})
                        </h5>
                        <p style={{ margin: '3px 0 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                          Índice: <strong style={{ color: selectedHeatCell.color }}>{selectedHeatCell.score} pts</strong> ({selectedHeatCell.status}) ·
                          Ocupación prom.: <strong style={{ color: 'var(--text-primary)' }}>{selectedHeatCell.avgOccupancy}%</strong> ({selectedHeatCell.avgOccupiedBeds} camas ocup. / {selectedHeatCell.avgBlockedBeds} bloq.) ·
                          Movimiento acumulado en {selectedHeatCell.samples} día(s): <strong style={{ color: 'var(--tone-info-text)' }}>+{selectedHeatCell.admissions} ingresos</strong> y <strong style={{ color: 'var(--tone-success-text)' }}>{selectedHeatCell.discharges} altas</strong>.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedHeatCell(null)}
                      className="glass-button secondary"
                      style={{ fontSize: '0.78rem', padding: '6px 12px' }}
                    >
                      Cerrar Detalle
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* TAB 4: AUDITORÍA OPERATIVA (0 LECTURAS EXTRA)              */}
      {/* ────────────────────────────────────────────────────────── */}
      {activeTab === 'audit' && (
        <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
            <div style={{ display: 'flex', gap: '8px', background: 'var(--surface-inset)', padding: '4px', borderRadius: '10px', border: '1px solid var(--border-subtle)', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setAuditFilter('all')}
                className={`glass-button ${auditFilter === 'all' ? 'primary' : 'secondary'}`}
                style={{ padding: '6px 12px', fontSize: '0.75rem', borderRadius: '8px' }}
              >
                Todos ({stats.longStayPatientsCount + stats.patientsOver12h + stats.blockedBeds})
              </button>
              <button
                type="button"
                onClick={() => setAuditFilter('long_stay')}
                className={`glass-button ${auditFilter === 'long_stay' ? 'primary' : 'secondary'}`}
                style={{ padding: '6px 12px', fontSize: '0.75rem', borderRadius: '8px' }}
              >
                Larga Estadía ({stats.longStayPatientsCount})
              </button>
              <button
                type="button"
                onClick={() => setAuditFilter('waiting_risk')}
                className={`glass-button ${auditFilter === 'waiting_risk' ? 'primary' : 'secondary'}`}
                style={{ padding: '6px 12px', fontSize: '0.75rem', borderRadius: '8px' }}
              >
                Espera Prolongada ({stats.patientsOver12h})
              </button>
              <button
                type="button"
                onClick={() => setAuditFilter('blocked')}
                className={`glass-button ${auditFilter === 'blocked' ? 'primary' : 'secondary'}`}
                style={{ padding: '6px 12px', fontSize: '0.75rem', borderRadius: '8px' }}
              >
                Bloqueadas ({stats.blockedBeds})
              </button>
            </div>

            <div className="search-container" style={{ margin: 0, width: '280px' }}>
              <BarChart2 size={16} color="var(--text-secondary)" />
              <input
                type="text"
                className="search-input"
                placeholder="Filtrar por paciente, diagnóstico o lugar..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          <div style={{ overflowX: 'auto', border: '1px solid var(--border-subtle)', borderRadius: '12px', background: 'var(--surface-card)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ background: 'var(--surface-inset)', borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ padding: '14px 16px', color: 'var(--accent)', fontWeight: 700 }}>Categoría Alerta</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Paciente / Objeto</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Identificación</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Servicio / Ubicación</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Trazabilidad Tiempo</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Criterio Alerta</th>
                  <th style={{ padding: '14px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Diagnóstico / Causal</th>
                </tr>
              </thead>
              <tbody>
                {filteredAuditData.length > 0 ? (
                  filteredAuditData.map((row, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid var(--border-subtle)', transition: 'background 0.2s' }}>
                      <td style={{ padding: '14px 16px' }}>
                        <span style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: '6px',
                          background: `var(--tone-${row.tone}-bg)`,
                          border: `1px solid var(--tone-${row.tone}-border)`,
                          color: `var(--tone-${row.tone}-text)`,
                        }}>
                          {row.type}
                        </span>
                      </td>
                      <td style={{ padding: '14px 16px', fontWeight: 700, color: 'var(--text-primary)' }}>{row.patient}</td>
                      <td style={{ padding: '14px 16px', color: 'var(--text-secondary)' }}>{row.rut}</td>
                      <td style={{ padding: '14px 16px', color: 'var(--text-secondary)' }}>{row.location}</td>
                      <td style={{ padding: '14px 16px', fontWeight: 600, color: row.severity === 'Crítico' ? 'var(--tone-danger-text)' : 'var(--text-primary)' }}>
                        {row.timeStr}
                      </td>
                      <td style={{ padding: '14px 16px', color: 'var(--text-secondary)' }}>{row.projected}</td>
                      <td style={{ padding: '14px 16px', color: 'var(--text-secondary)' }} title={row.detail}>
                        <div style={{ maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {row.detail}
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="7" style={{ padding: '30px', textAlign: 'center', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                      No se encontraron alertas críticas activas en esta sección bajo los filtros actuales.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL DEFINICIÓN E ÍNDICE DE SATURACIÓN */}
      {showSaturationModal && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && setShowSaturationModal(false)}>
          <div className="modal-content glass-panel" style={{ maxWidth: '750px', width: '95%', maxHeight: '88vh', overflow: 'hidden' }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ padding: 10, borderRadius: 12, background: 'var(--tone-info-bg)', border: '1px solid var(--tone-info-border)', color: 'var(--tone-info-text)', display: 'flex' }}>
                  <Activity size={22} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                    Definición e Índice de Saturación Hospitalaria
                  </h3>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: 0 }}>
                    Metodología de cálculo y categorización de alertas del establecimiento
                  </p>
                </div>
              </div>
              <button type="button" className="close-btn" onClick={() => setShowSaturationModal(false)} aria-label="Cerrar">
                ✕
              </button>
            </div>

            <div className="modal-body" style={{ overflowY: 'auto', padding: '22px 24px', gap: 18 }}>
              <div>
                <h4 style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--tone-info-text)', margin: '0 0 6px 0' }}>
                  1. ¿Qué es el Indicador de Saturación?
                </h4>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-primary)', lineHeight: 1.5, margin: 0 }}>
                  El <strong>Índice de Alerta de Saturación (0 a 100 Puntos)</strong> mide la tensión asistencial global del establecimiento sobre las 125 camas oficiales DEIS, evaluando dinámicamente ocupación, presión en UPC, camas inhabilitadas y flujo de demanda.
                </p>
              </div>

              <div>
                <h4 style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--tone-info-text)', margin: '0 0 8px 0' }}>
                  2. ¿Cómo se calcula? (Ponderación por Factores)
                </h4>
                <div style={{ background: 'var(--surface-inset)', borderRadius: 12, padding: '14px', border: '1px solid var(--border-subtle)' }}>
                  <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.83rem', color: 'var(--text-primary)' }}>
                    <li><strong>Ocupación Global (Hasta 55 pts + Bonificación):</strong> % Ocupación Camas Activas × 0.55. Se suman +10 pts si supera 85% y otros +10 pts si supera 95%.</li>
                    <li><strong>Cuidados Críticos / UPC (Hasta 20 pts):</strong> +10 pts si UPC supera 95% de ocupación; +10 pts si existen pacientes esperando cama UCI/UTI sin disponibilidad.</li>
                    <li><strong>Cuellos de Botella en Espera / Flujo Neto (Hasta 15 pts):</strong> +10 pts si hay pacientes con &gt;24 hrs de espera de acueste; +5 pts ante déficit acumulado de camas.</li>
                    <li><strong>Inhabilitación de Camas (Hasta 5 pts):</strong> +5 pts si ≥10% del total de camas DEIS están bloqueadas.</li>
                  </ul>
                </div>
              </div>

              <div>
                <h4 style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--tone-info-text)', margin: '0 0 8px 0' }}>
                  3. Categorías del Índice según Niveles de Saturación
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--tone-success-bg)', border: '1px solid var(--tone-success-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, flexWrap: 'wrap', gap: 6 }}>
                      <span style={{ fontWeight: 800, color: 'var(--tone-success-text)', fontSize: '0.88rem' }}>ESTADO OPERATIVO NORMAL</span>
                      <span style={{ fontSize: '0.78rem', background: 'var(--surface-card)', border: '1px solid var(--tone-success-border)', padding: '2px 8px', borderRadius: 6, color: 'var(--tone-success-text)', fontWeight: 700 }}>Puntaje &lt; 35 pts | Ocupación &lt; 85%</span>
                    </div>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.4 }}>
                      Capacidad operativa óptima y flujo equilibrado entre ingresos y egresos. Operación estándar.
                    </p>
                  </div>

                  <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--tone-warning-bg)', border: '1px solid var(--tone-warning-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, flexWrap: 'wrap', gap: 6 }}>
                      <span style={{ fontWeight: 800, color: 'var(--tone-warning-text)', fontSize: '0.88rem' }}>ALERTA PREVENTIVA AMARILLA</span>
                      <span style={{ fontSize: '0.78rem', background: 'var(--surface-card)', border: '1px solid var(--tone-warning-border)', padding: '2px 8px', borderRadius: 6, color: 'var(--tone-warning-text)', fontWeight: 700 }}>Puntaje 35 – 59 pts</span>
                    </div>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.4 }}>
                      Carga operacional moderada. Se aconseja agilizar altas médicas, revisar candidatos a HODOM y dar seguimiento al tiempo de aseo.
                    </p>
                  </div>

                  <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--tone-orange-bg)', border: '1px solid var(--tone-orange-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, flexWrap: 'wrap', gap: 6 }}>
                      <span style={{ fontWeight: 800, color: 'var(--tone-orange-text)', fontSize: '0.88rem' }}>ALERTA OPERATIVA NARANJA</span>
                      <span style={{ fontSize: '0.78rem', background: 'var(--surface-card)', border: '1px solid var(--tone-orange-border)', padding: '2px 8px', borderRadius: 6, color: 'var(--tone-orange-text)', fontWeight: 700 }}>Puntaje 60 – 79 pts | Ocupación ≥ 85%</span>
                    </div>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.4 }}>
                      Saturación alta. Priorizar egresos matutinos y acelerar turnaround de aseo terminal.
                    </p>
                  </div>

                  <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--tone-danger-bg)', border: '1px solid var(--tone-danger-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, flexWrap: 'wrap', gap: 6 }}>
                      <span style={{ fontWeight: 800, color: 'var(--tone-danger-text)', fontSize: '0.88rem' }}>ESTADO NEGRO (Saturación Extrema)</span>
                      <span style={{ fontSize: '0.78rem', background: 'var(--surface-card)', border: '1px solid var(--tone-danger-border)', padding: '2px 8px', borderRadius: 6, color: 'var(--tone-danger-text)', fontWeight: 700 }}>Puntaje ≥ 80 pts | Ocupación ≥ 95%</span>
                    </div>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.4 }}>
                      Bloqueo crítico de flujo hospitalario. Requiere activar egresos exprés (HODOM), derivaciones secundarias UGCC y posponer ingresos selectivos no urgentes.
                    </p>
                  </div>
                </div>
              </div>

              <div className="modal-actions" style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="glass-button primary"
                  onClick={() => setShowSaturationModal(false)}
                  style={{ padding: '8px 20px', fontSize: '0.85rem' }}
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
