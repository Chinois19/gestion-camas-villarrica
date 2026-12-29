/**
 * Motor de reconstrucción histórica real para Insights Clínicos — Hospital Villarrica.
 *
 * Reglas de integridad clínica:
 * - Opera estrictamente sobre la dotación oficial de 125 camas DEIS (`bedsData`).
 * - Excluye altas puras de Lista de Espera (sin acueste DEIS), altas revertidas
 *   y unidades No DEIS (Piso 2 SAIP / Pabellón-Recuperación).
 * - Reconstruye intervalos reales de ocupación y bloqueo para generar series
 *   diarias, horarias, mensuales y matriz de calor 7×6 sin datos simulados.
 */

export const TIME_SLOTS = [
  { id: 't1', label: '00:00 - 04:00', name: 'Madrugada', startHour: 0, endHour: 4 },
  { id: 't2', label: '04:00 - 08:00', name: 'Mañana Temprana', startHour: 4, endHour: 8 },
  { id: 't3', label: '08:00 - 12:00', name: 'Ingresos Mañana', startHour: 8, endHour: 12 },
  { id: 't4', label: '12:00 - 16:00', name: 'Egresos & Altas', startHour: 12, endHour: 16 },
  { id: 't5', label: '16:00 - 20:00', name: 'Tarde / Recepción', startHour: 16, endHour: 20 },
  { id: 't6', label: '20:00 - 24:00', name: 'Noche / Guardias', startHour: 20, endHour: 24 },
];

export const WEEK_DAYS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];

const MONTH_NAMES_SHORT = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
];

const MONTH_NAMES_FULL = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

/**
 * Parsea fechas ISO, dd/mm/yyyy hh:mm o dd-mm-yyyy tolerando registros legados.
 */
export function parseClinicalDate(val) {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;

  const str = String(val).trim();
  if (!str || str === '—') return null;

  // dd/mm/yyyy o dd-mm-yyyy con hora opcional
  const dmMatch = str.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[\s,]+(\d{1,2}):(\d{2})(?:\s*(a\.?\s*m\.?|p\.?\s*m\.?))?)?/i
  );
  if (dmMatch) {
    const day = Number(dmMatch[1]);
    const month = Number(dmMatch[2]) - 1;
    const year = Number(dmMatch[3]);
    let hour = dmMatch[4] ? Number(dmMatch[4]) : 12;
    const min = dmMatch[5] ? Number(dmMatch[5]) : 0;
    const ampm = dmMatch[6] ? dmMatch[6].toLowerCase().replace(/[\s.]/g, '') : '';
    if (ampm === 'pm' && hour < 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;
    const d = new Date(year, month, day, hour, min, 0, 0);
    return isNaN(d.getTime()) ? null : d;
  }

  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Clasifica una cama, sala o registro de alta/bloqueo en una de las 5 categorías DEIS.
 */
export function resolveDeisCategory(tagOrType = '', roomId = '') {
  const type = String(tagOrType || '').toLowerCase();
  const roomStr = String(roomId || '').trim();
  const roomMatch = roomStr.match(/(\d{3})/);
  const roomNum = roomMatch ? roomMatch[1] : roomStr;

  if (
    type.includes('uci') ||
    type.includes('uti') ||
    type.includes('upc') ||
    type.includes('crítica') ||
    type.includes('critica') ||
    roomNum === '201'
  ) {
    return 'upc';
  }
  if (
    type.includes('gine') ||
    type.includes('puerperio') ||
    type.includes('maternidad') ||
    ['301', '302', '303', '306', '307'].includes(roomNum)
  ) {
    return 'gine_puerperio';
  }
  if (
    type.includes('infantil') ||
    type.includes('neonatolog') ||
    type.includes('pediatr') ||
    type.includes('neo') ||
    ['304', '305', '310'].includes(roomNum)
  ) {
    return 'infantil';
  }
  if (type.includes('medio') || type.includes('medios')) {
    return 'medios';
  }
  if (type.includes('basico') || type.includes('básico') || type.includes('básicos')) {
    return 'basicos';
  }
  // Salas MQ Adulto (308-314, 401-418): fallback por sala
  const n = parseInt(roomNum, 10);
  if (!isNaN(n)) {
    if (n >= 401 && n <= 404) return 'basicos';
    if ((n >= 308 && n <= 314) || (n >= 405 && n <= 418)) return 'medios';
  }
  return 'medios';
}

export function getRiskColorToken(score) {
  if (score >= 80) return 'var(--tone-danger-text)';
  if (score >= 60) return 'var(--tone-orange-text)';
  if (score >= 35) return 'var(--tone-warning-text)';
  return 'var(--tone-success-text)';
}

export function getHeatmapVisual(score) {
  if (score >= 80) {
    return {
      bg: 'var(--tone-danger-bg)',
      border: 'var(--tone-danger-border)',
      color: 'var(--tone-danger-text)',
      status: 'Saturación Crítica (Estado Negro)',
    };
  }
  if (score >= 60) {
    return {
      bg: 'var(--tone-orange-bg)',
      border: 'var(--tone-orange-border)',
      color: 'var(--tone-orange-text)',
      status: 'Alta Tensión Operativa (Naranja)',
    };
  }
  if (score >= 35) {
    return {
      bg: 'var(--tone-warning-bg)',
      border: 'var(--tone-warning-border)',
      color: 'var(--tone-warning-text)',
      status: 'Alerta Preventiva (Amarilla)',
    };
  }
  return {
    bg: 'var(--tone-success-bg)',
    border: 'var(--tone-success-border)',
    color: 'var(--tone-success-text)',
    status: 'Operación Normal (Estable)',
  };
}

/**
 * Calcula el Índice de Riesgo Asistencial (0-100 pts) para un instante histórico real,
 * alineado con la metodología oficial documentada en el modal de saturación.
 */
function computeHistoricalRiskScore({
  occupancyRate,
  upcOccupancyRate,
  blockedRate,
  admissionsCount,
  dischargesCount,
  isAllCategories,
}) {
  let score = occupancyRate * 0.55;
  if (occupancyRate >= 85) score += 10;
  if (occupancyRate >= 95) score += 10;

  // Presión de camas críticas (UPC)
  if (isAllCategories && upcOccupancyRate >= 95) {
    score += 10;
  } else if (isAllCategories && upcOccupancyRate >= 85) {
    score += 5;
  }

  // Tasa de camas inhabilitadas/bloqueadas
  if (blockedRate >= 10) {
    score += 5;
  }

  // Presión de flujo neto (ingresos vs egresos en la ventana)
  const netInflow = Math.max(0, admissionsCount - dischargesCount);
  const flowPressure = Math.min(10, netInflow * 2 + (admissionsCount >= 4 ? 3 : 0));
  score += flowPressure;

  return Math.max(0, Math.min(100, Math.round(score)));
}

function isWaitingOnlyDischarge(rec) {
  if (!rec) return true;
  if (rec._reverted) return true;
  if (rec.isWaitingListDischarge) return true;
  if (rec._source === 'waitingList') return true;
  const hab = String(rec.habitacion || rec.sala || rec.roomId || '').trim().toLowerCase();
  if (hab === 'lista de espera' || hab === 'espera') return true;
  return false;
}

/**
 * Extrae todos los intervalos reales de estadía DEIS [startMs, endMs, category]
 * combinando pacientes actualmente hospitalizados (`bedsData`) + altas reales (`discharges`).
 */
function buildRealStayIntervals(bedsData, discharges, nowMs) {
  const intervals = [];
  const seenKeys = new Set();

  // 1. Pacientes actualmente hospitalizados en camas DEIS
  Object.keys(bedsData || {}).forEach((floor) => {
    if (!bedsData[floor] || typeof bedsData[floor] !== 'object' || Array.isArray(bedsData[floor])) return;
    Object.keys(bedsData[floor] || {}).forEach((sector) => {
      if (!Array.isArray(bedsData[floor][sector])) return;
      bedsData[floor][sector].forEach((room) => {
        (room.beds || []).forEach((bed) => {
          if (!bed.patient) return;
          if (bed.status !== 'occupied' && bed.status !== 'pending_hodom') return;

          const startDate = parseClinicalDate(
            bed.assignedAt || bed.fechaIngreso || bed.originalWaitingRequest?.requestedAt
          );
          if (!startDate) return;

          const startMs = Math.min(startDate.getTime(), nowMs);
          const category = resolveDeisCategory(bed.tag || bed.type, room.roomId);
          const key = `live|${String(bed.rut || bed.patient).toLowerCase().trim()}|${room.roomId}|${bed.id}`;
          if (seenKeys.has(key)) return;
          seenKeys.add(key);

          intervals.push({
            startMs,
            endMs: nowMs + 60_000, // Activo hasta el instante presente
            category,
            isLive: true,
          });
        });
      });
    });
  });

  // 2. Pacientes dados de alta desde camas DEIS en `discharges`
  (discharges || []).forEach((d) => {
    if (isWaitingOnlyDischarge(d)) return;

    const exitDate = parseClinicalDate(d.dischargeAt || d.cleaningAt || d.fechaAlta);
    if (!exitDate) return;
    const endMs = exitDate.getTime();

    let startDate = parseClinicalDate(
      d.assignedAt || d.fechaIngreso || d.admissionDate
    );

    // Fallback clínico: si falta assignedAt pero existe `estada` ("3 días"), reconstruir inicio
    if (!startDate && d.estada) {
      const m = String(d.estada).match(/(\d+)/);
      if (m) {
        const estadaDays = Math.max(1, Math.min(120, Number(m[1])));
        startDate = new Date(endMs - estadaDays * 86_400_000);
      }
    }

    // Último fallback seguro: 24 h previas al alta para no inflar semanas previas
    const startMs = startDate
      ? Math.min(startDate.getTime(), endMs - 3_600_000)
      : endMs - 86_400_000;

    const dedupKey = `dis|${String(d.rut || d.patient || d.nombre || d.id).toLowerCase().trim()}|${Math.floor(endMs / 60_000)}`;
    if (seenKeys.has(dedupKey)) return;
    seenKeys.add(dedupKey);

    const category = resolveDeisCategory(
      d.bedType || d.tag || d.type || d.servicio || d.sector,
      d.habitacion || d.sala || d.roomId
    );

    intervals.push({
      startMs,
      endMs,
      category,
      isLive: false,
    });
  });

  return intervals;
}

/**
 * Extrae intervalos reales de camas bloqueadas [startMs, endMs, category]
 * desde `blockLogs` + bloqueos vigentes en `bedsData`.
 */
function buildRealBlockIntervals(bedsData, blockLogs, nowMs) {
  const intervals = [];
  const seen = new Set();

  (blockLogs || []).forEach((b) => {
    const start = parseClinicalDate(b.blockedAt);
    if (!start) return;
    const end = b.unblockedAt ? parseClinicalDate(b.unblockedAt) : null;
    const startMs = start.getTime();
    const endMs = end && end.getTime() > startMs ? end.getTime() : nowMs + 60_000;
    const category = resolveDeisCategory(b.servicio || b.bedType, b.cama || b.roomId);

    const key = `${b.cama || b.id}|${Math.floor(startMs / 60_000)}`;
    if (seen.has(key)) return;
    seen.add(key);

    intervals.push({ startMs, endMs, category });
  });

  // Asegurar bloqueos actualmente activos en bedsData aunque no tengan log
  Object.keys(bedsData || {}).forEach((floor) => {
    if (!bedsData[floor] || typeof bedsData[floor] !== 'object' || Array.isArray(bedsData[floor])) return;
    Object.keys(bedsData[floor] || {}).forEach((sector) => {
      if (!Array.isArray(bedsData[floor][sector])) return;
      bedsData[floor][sector].forEach((room) => {
        (room.beds || []).forEach((bed) => {
          if (bed.status !== 'blocked') return;
          const start = parseClinicalDate(bed.blockedAt || bed.assignedAt) || new Date(nowMs - 86_400_000);
          const key = `Hab. ${room.roomId} — Cama ${bed.id}|${Math.floor(start.getTime() / 60_000)}`;
          if (seen.has(key)) return;
          seen.add(key);
          intervals.push({
            startMs: start.getTime(),
            endMs: nowMs + 60_000,
            category: resolveDeisCategory(bed.tag || bed.type, room.roomId),
          });
        });
      });
    });
  });

  return intervals;
}

function formatDayKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDayShort(dateObj) {
  const d = String(dateObj.getDate()).padStart(2, '0');
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  return `${d}/${m}`;
}

function formatDayFull(dateObj) {
  const d = String(dateObj.getDate()).padStart(2, '0');
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  return `${d}/${m}/${dateObj.getFullYear()}`;
}

/**
 * Construye toda la analítica temporal real para el rango [startDateStr, endDateStr]
 * y la categoría DEIS seleccionada.
 */
export function buildRealTemporalAnalytics({
  bedsData,
  discharges,
  blockLogs,
  categoryTotals,
  startDateStr,
  endDateStr,
  category = 'all',
  granularity = 'month', // 'month' (promedio diario), 'continuous' (horas), 'year' (promedio mensual)
  selectedHourlyDayKey = null,
}) {
  const now = new Date();
  const nowMs = now.getTime();

  const [sy, sm, sd] = String(startDateStr).split('-').map(Number);
  const [ey, em, ed] = String(endDateStr).split('-').map(Number);

  const rangeStart = new Date(sy, (sm || 1) - 1, sd || 1, 0, 0, 0, 0);
  const rawRangeEnd = new Date(ey, (em || 1) - 1, ed || 1, 23, 59, 59, 999);
  const rangeEnd = rawRangeEnd.getTime() > nowMs ? now : rawRangeEnd;

  if (rangeStart.getTime() > rangeEnd.getTime()) {
    return null;
  }

  const totalBedsAll = categoryTotals.all || 125;
  const totalBedsCat = category === 'all' ? totalBedsAll : (categoryTotals[category] || 1);
  const totalBedsUpc = categoryTotals.upc || 1;
  const isAllCategories = category === 'all';

  const allStays = buildRealStayIntervals(bedsData, discharges, nowMs);
  const allBlocks = buildRealBlockIntervals(bedsData, blockLogs, nowMs);

  const catStays = isAllCategories
    ? allStays
    : allStays.filter((s) => s.category === category);
  const upcStays = allStays.filter((s) => s.category === 'upc');
  const catBlocks = isAllCategories
    ? allBlocks
    : allBlocks.filter((b) => b.category === category);

  // Recorrer cada día calendario del rango
  const dailySummaries = [];
  const monthlyMap = new Map();
  const heatmapAcc = Array.from({ length: 7 }, () =>
    Array.from({ length: 6 }, () => ({
      scoreSum: 0,
      occRateSum: 0,
      occBedsSum: 0,
      blockedBedsSum: 0,
      admissions: 0,
      discharges: 0,
      samples: 0,
    }))
  );

  // Filtrar estancias relevantes al rango completo para acelerar el muestreo
  const rangeStartMs = rangeStart.getTime();
  const rangeEndMs = rangeEnd.getTime();

  const relevantCatStays = catStays.filter(
    (s) => s.endMs >= rangeStartMs && s.startMs <= rangeEndMs
  );
  const relevantUpcStays = upcStays.filter(
    (s) => s.endMs >= rangeStartMs && s.startMs <= rangeEndMs
  );
  const relevantCatBlocks = catBlocks.filter(
    (b) => b.endMs >= rangeStartMs && b.startMs <= rangeEndMs
  );

  // Eventos totales reales dentro del rango
  let totalPeriodAdmissions = 0;
  let totalPeriodDischarges = 0;
  relevantCatStays.forEach((s) => {
    if (s.startMs >= rangeStartMs && s.startMs <= rangeEndMs) totalPeriodAdmissions++;
    if (!s.isLive && s.endMs >= rangeStartMs && s.endMs <= rangeEndMs) totalPeriodDischarges++;
  });

  // Iterar día por día usando clave calendario YYYY-MM-DD (100% inmune al cambio de horario DST de Chile en septiembre)
  const endDayKey = formatDayKey(rangeEnd);
  let curYear = rangeStart.getFullYear();
  let curMonth = rangeStart.getMonth();
  let curDate = rangeStart.getDate();

  while (true) {
    const dayNoon = new Date(curYear, curMonth, curDate, 12, 0, 0, 0);
    const dayKey = formatDayKey(dayNoon);
    if (dayKey > endDayKey) break;

    const dayY = dayNoon.getFullYear();
    const dayM = dayNoon.getMonth();
    const dayD = dayNoon.getDate();
    const dayEndMs = Math.min(new Date(dayY, dayM, dayD, 23, 59, 59, 999).getTime(), nowMs);
    const jsDay = dayNoon.getDay(); // 0=Dom ... 6=Sab
    const weekDayIdx = jsDay === 0 ? 6 : jsDay - 1; // 0=Lun ... 6=Dom

    let dayScoreSum = 0;
    let dayScoreMax = 0;
    let dayOccRateSum = 0;
    let dayOccSum = 0;
    let dayBlockedSum = 0;
    let daySlotSamples = 0;
    let dayAdmissions = 0;
    let dayDischarges = 0;

    for (let slotIdx = 0; slotIdx < TIME_SLOTS.length; slotIdx++) {
      const slot = TIME_SLOTS[slotIdx];
      const slotStartMs = new Date(dayY, dayM, dayD, slot.startHour, 0, 0, 0).getTime();
      const slotEndMs = slot.endHour === 24
        ? new Date(dayY, dayM, dayD + 1, 0, 0, 0, 0).getTime()
        : new Date(dayY, dayM, dayD, slot.endHour, 0, 0, 0).getTime();
      if (slotStartMs > nowMs) break;

      const sampleMs = Math.min(Math.round((slotStartMs + slotEndMs) / 2), nowMs);

      let occ = 0;
      let slotAdm = 0;
      let slotDis = 0;
      for (let i = 0; i < relevantCatStays.length; i++) {
        const s = relevantCatStays[i];
        if (s.startMs <= sampleMs && s.endMs > sampleMs) occ++;
        if (s.startMs >= slotStartMs && s.startMs < slotEndMs) slotAdm++;
        if (!s.isLive && s.endMs >= slotStartMs && s.endMs < slotEndMs) slotDis++;
      }

      let blk = 0;
      for (let i = 0; i < relevantCatBlocks.length; i++) {
        const b = relevantCatBlocks[i];
        if (b.startMs <= sampleMs && b.endMs > sampleMs) blk++;
      }
      blk = Math.min(blk, totalBedsCat);

      const activeBeds = Math.max(1, totalBedsCat - blk);
      const clampedOcc = Math.min(occ, activeBeds);
      const occRate = Math.min(100, Math.round((clampedOcc / activeBeds) * 100));
      const blockedRate = Math.round((blk / totalBedsCat) * 100);

      let upcOccRate = 0;
      if (isAllCategories) {
        let upcOcc = 0;
        for (let i = 0; i < relevantUpcStays.length; i++) {
          const s = relevantUpcStays[i];
          if (s.startMs <= sampleMs && s.endMs > sampleMs) upcOcc++;
        }
        upcOccRate = Math.min(100, Math.round((Math.min(upcOcc, totalBedsUpc) / totalBedsUpc) * 100));
      }

      const score = computeHistoricalRiskScore({
        occupancyRate: occRate,
        upcOccupancyRate: upcOccRate,
        blockedRate,
        admissionsCount: slotAdm,
        dischargesCount: slotDis,
        isAllCategories,
      });

      dayScoreSum += score;
      if (score > dayScoreMax) dayScoreMax = score;
      dayOccRateSum += occRate;
      dayOccSum += clampedOcc;
      dayBlockedSum += blk;
      dayAdmissions += slotAdm;
      dayDischarges += slotDis;
      daySlotSamples++;

      const cell = heatmapAcc[weekDayIdx][slotIdx];
      cell.scoreSum += score;
      cell.occRateSum += occRate;
      cell.occBedsSum += clampedOcc;
      cell.blockedBedsSum += blk;
      cell.admissions += slotAdm;
      cell.discharges += slotDis;
      cell.samples++;
    }

    if (daySlotSamples > 0) {
      const avgScore = Math.round(dayScoreSum / daySlotSamples);
      const avgOccRate = Math.round(dayOccRateSum / daySlotSamples);
      const avgOcc = Math.round(dayOccSum / daySlotSamples);
      const avgBlk = Math.round(dayBlockedSum / daySlotSamples);
      const avgAvail = Math.max(0, totalBedsCat - avgOcc - avgBlk);

      const dayPoint = {
        dayKey,
        label: formatDayShort(dayNoon),
        fullDate: formatDayFull(dayNoon),
        score: avgScore,
        peakScore: dayScoreMax,
        occupancyRate: avgOccRate,
        occupied: avgOcc,
        available: avgAvail,
        blocked: avgBlk,
        total: totalBedsCat,
        admissions: dayAdmissions,
        discharges: dayDischarges,
        color: getRiskColorToken(avgScore),
        isDailyAverage: true,
        dayEndMs,
      };
      dailySummaries.push(dayPoint);

      // Acumulador mensual
      const monthKey = `${dayY}-${String(dayM + 1).padStart(2, '0')}`;
      if (!monthlyMap.has(monthKey)) {
        monthlyMap.set(monthKey, {
          monthKey,
          label: `${MONTH_NAMES_SHORT[dayM]} ${dayY}`,
          fullDate: `${MONTH_NAMES_FULL[dayM]} ${dayY}`,
          scoreSum: 0,
          peakScore: 0,
          occRateSum: 0,
          occSum: 0,
          blkSum: 0,
          admissions: 0,
          discharges: 0,
          days: 0,
        });
      }
      const mAcc = monthlyMap.get(monthKey);
      mAcc.scoreSum += avgScore;
      if (dayScoreMax > mAcc.peakScore) mAcc.peakScore = dayScoreMax;
      mAcc.occRateSum += avgOccRate;
      mAcc.occSum += avgOcc;
      mAcc.blkSum += avgBlk;
      mAcc.admissions += dayAdmissions;
      mAcc.discharges += dayDischarges;
      mAcc.days++;
    }

    const nextDay = new Date(dayY, dayM, dayD + 1, 12, 0, 0, 0);
    curYear = nextDay.getFullYear();
    curMonth = nextDay.getMonth();
    curDate = nextDay.getDate();
  }

  // Serie mensual real
  const monthlyPoints = Array.from(monthlyMap.values()).map((m) => {
    const score = Math.round(m.scoreSum / Math.max(1, m.days));
    const occRate = Math.round(m.occRateSum / Math.max(1, m.days));
    const occupied = Math.round(m.occSum / Math.max(1, m.days));
    const blocked = Math.round(m.blkSum / Math.max(1, m.days));
    const available = Math.max(0, totalBedsCat - occupied - blocked);
    return {
      monthKey: m.monthKey,
      label: m.label,
      fullDate: `${m.fullDate} (${m.days} días)`,
      score,
      peakScore: m.peakScore,
      occupancyRate: occRate,
      occupied,
      available,
      blocked,
      total: totalBedsCat,
      admissions: m.admissions,
      discharges: m.discharges,
      days: m.days,
      color: getRiskColorToken(score),
      isMonthlyAverage: true,
    };
  });

  // Serie horaria real:
  // - Si el rango es <= 10 días y no se forzó un día único, muestra horas continuas de todos los días.
  // - Si el rango es > 10 días, muestra las 24 horas del día seleccionado (o el último día del período)
  //   para evitar renderizar miles de nodos SVG lentos.
  let hourlyPoints = [];
  let hourlyFocusDayKey = selectedHourlyDayKey;
  const isSingleDayHourlyMode = dailySummaries.length > 10;

  if (granularity === 'continuous') {
    const targetDays = isSingleDayHourlyMode
      ? (() => {
          const valid = dailySummaries.find((d) => d.dayKey === selectedHourlyDayKey);
          const chosen = valid || dailySummaries[dailySummaries.length - 1];
          hourlyFocusDayKey = chosen?.dayKey || null;
          return chosen ? [chosen] : [];
        })()
      : dailySummaries;

    targetDays.forEach((dayInfo) => {
      const [dy, dm, dd] = dayInfo.dayKey.split('-').map(Number);

      for (let h = 0; h < 24; h++) {
        const hourStartMs = new Date(dy, dm - 1, dd, h, 0, 0, 0).getTime();
        const hourEndMs = h === 23
          ? new Date(dy, dm - 1, dd + 1, 0, 0, 0, 0).getTime()
          : new Date(dy, dm - 1, dd, h + 1, 0, 0, 0).getTime();
        if (hourStartMs > nowMs) break;
        const sampleMs = Math.min(Math.round((hourStartMs + hourEndMs) / 2), nowMs);

        let occ = 0;
        let hAdm = 0;
        let hDis = 0;
        for (let i = 0; i < relevantCatStays.length; i++) {
          const s = relevantCatStays[i];
          if (s.startMs <= sampleMs && s.endMs > sampleMs) occ++;
          if (s.startMs >= hourStartMs && s.startMs < hourEndMs) hAdm++;
          if (!s.isLive && s.endMs >= hourStartMs && s.endMs < hourEndMs) hDis++;
        }

        let blk = 0;
        for (let i = 0; i < relevantCatBlocks.length; i++) {
          const b = relevantCatBlocks[i];
          if (b.startMs <= sampleMs && b.endMs > sampleMs) blk++;
        }
        blk = Math.min(blk, totalBedsCat);

        const activeBeds = Math.max(1, totalBedsCat - blk);
        const clampedOcc = Math.min(occ, activeBeds);
        const occRate = Math.min(100, Math.round((clampedOcc / activeBeds) * 100));
        const blockedRate = Math.round((blk / totalBedsCat) * 100);

        let upcOccRate = 0;
        if (isAllCategories) {
          let upcOcc = 0;
          for (let i = 0; i < relevantUpcStays.length; i++) {
            const s = relevantUpcStays[i];
            if (s.startMs <= sampleMs && s.endMs > sampleMs) upcOcc++;
          }
          upcOccRate = Math.min(100, Math.round((Math.min(upcOcc, totalBedsUpc) / totalBedsUpc) * 100));
        }

        const score = computeHistoricalRiskScore({
          occupancyRate: occRate,
          upcOccupancyRate: upcOccRate,
          blockedRate,
          admissionsCount: hAdm,
          dischargesCount: hDis,
          isAllCategories,
        });

        const hh = String(h).padStart(2, '0');
        hourlyPoints.push({
          dayKey: dayInfo.dayKey,
          label: `${hh}:00`,
          shortHour: hh,
          hour: h,
          dateShort: dayInfo.label,
          fullDate: `${dayInfo.fullDate} · ${hh}:00`,
          isNewDay: h === 0,
          score,
          occupancyRate: occRate,
          occupied: clampedOcc,
          available: Math.max(0, totalBedsCat - clampedOcc - blk),
          blocked: blk,
          total: totalBedsCat,
          admissions: hAdm,
          discharges: hDis,
          color: getRiskColorToken(score),
        });
      }
    });
  }

  // Matriz de Calor 7×6 real + detección automática de franjas pico y holgura
  let peakCell = null;
  let quietCell = null;

  const heatmapMatrix = WEEK_DAYS.map((day, dIdx) => {
    const slots = TIME_SLOTS.map((slot, sIdx) => {
      const acc = heatmapAcc[dIdx][sIdx];
      const hasData = acc.samples > 0;
      const score = hasData ? Math.round(acc.scoreSum / acc.samples) : 0;
      const avgOccupancy = hasData ? Math.round(acc.occRateSum / acc.samples) : 0;
      const avgOccupiedBeds = hasData ? (acc.occBedsSum / acc.samples).toFixed(1) : '0.0';
      const avgBlockedBeds = hasData ? (acc.blockedBedsSum / acc.samples).toFixed(1) : '0.0';
      const visual = hasData
        ? getHeatmapVisual(score)
        : {
            bg: 'var(--surface-inset)',
            border: 'var(--border-subtle)',
            color: 'var(--text-muted)',
            status: 'Sin días muestreados en el período',
          };

      const cellObj = {
        day,
        slot: slot.label,
        slotName: slot.name,
        score,
        avgOccupancy,
        avgOccupiedBeds,
        avgBlockedBeds,
        admissions: acc.admissions,
        discharges: acc.discharges,
        samples: acc.samples,
        hasData,
        ...visual,
      };

      if (hasData) {
        if (!peakCell || cellObj.score > peakCell.score || (cellObj.score === peakCell.score && cellObj.avgOccupancy > peakCell.avgOccupancy)) {
          peakCell = cellObj;
        }
        if (!quietCell || cellObj.score < quietCell.score || (cellObj.score === quietCell.score && cellObj.avgOccupancy < quietCell.avgOccupancy)) {
          quietCell = cellObj;
        }
      }

      return cellObj;
    });
    return { day, slots };
  });

  // Resumen consolidado del período seleccionado
  const daysCount = dailySummaries.length;
  const avgPeriodOccRate = daysCount
    ? Math.round(dailySummaries.reduce((s, d) => s + d.occupancyRate, 0) / daysCount)
    : 0;
  const avgPeriodScore = daysCount
    ? Math.round(dailySummaries.reduce((s, d) => s + d.score, 0) / daysCount)
    : 0;
  const avgPeriodOccupied = daysCount
    ? Math.round(dailySummaries.reduce((s, d) => s + d.occupied, 0) / daysCount)
    : 0;
  const avgPeriodBlocked = daysCount
    ? Math.round(dailySummaries.reduce((s, d) => s + d.blocked, 0) / daysCount)
    : 0;
  const avgPeriodAvailable = Math.max(0, totalBedsCat - avgPeriodOccupied - avgPeriodBlocked);

  const peakDay = dailySummaries.reduce(
    (best, d) => (!best || d.score > best.score ? d : best),
    null
  );

  const activePoints =
    granularity === 'year'
      ? monthlyPoints
      : granularity === 'continuous'
        ? hourlyPoints
        : dailySummaries;

  return {
    points: activePoints,
    dailySummaries,
    monthlyPoints,
    isSingleDayHourlyMode,
    hourlyFocusDayKey,
    timeSlots: TIME_SLOTS,
    heatmapMatrix,
    curTotalBeds: totalBedsCat,
    summary: {
      daysCount,
      avgOccupancyRate: avgPeriodOccRate,
      avgScore: avgPeriodScore,
      avgOccupied: avgPeriodOccupied,
      avgBlocked: avgPeriodBlocked,
      avgAvailable: avgPeriodAvailable,
      totalAdmissions: totalPeriodAdmissions,
      totalDischarges: totalPeriodDischarges,
      peakDay,
      firstDateLabel: dailySummaries[0]?.fullDate || startDateStr,
      lastDateLabel: dailySummaries[daysCount - 1]?.fullDate || endDateStr,
    },
    peakCell,
    quietCell,
    peakWindow: peakCell
      ? `${peakCell.day} de ${peakCell.slot} hrs (${peakCell.score} pts · ${peakCell.avgOccupancy}% ocupación)`
      : 'Sin datos suficientes en el período',
    quietWindow: quietCell
      ? `${quietCell.day} de ${quietCell.slot} hrs (${quietCell.score} pts · ${quietCell.avgOccupancy}% ocupación)`
      : 'Sin datos suficientes en el período',
  };
}
