import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';

export const INTERMEDIATE_SECTORS = {
  SAIP: 'SAIP',
  PABELLON: 'Pabellón / Recuperación'
};

export const INTERMEDIATE_ACTIONS = {
  RETURN_URGENCIA: 'Retorno a Espera en Urgencia',
  RETURN_BED: 'Retorno a Cama DEIS',
  ASSIGN_DEIS: 'Acueste en Cama DEIS',
  EGRESO_WAITING: 'Egreso de Lista de Espera',
  ALTA_DEIS: 'Alta Médica (Cama DEIS)',
  CHANGE_UNIT: 'Cambio de Unidad Intermedia'
};

export const INTERMEDIATE_EXIT_REASONS = [
  INTERMEDIATE_ACTIONS.RETURN_URGENCIA,
  INTERMEDIATE_ACTIONS.RETURN_BED,
  INTERMEDIATE_ACTIONS.ASSIGN_DEIS,
  INTERMEDIATE_ACTIONS.EGRESO_WAITING,
  INTERMEDIATE_ACTIONS.ALTA_DEIS,
  INTERMEDIATE_ACTIONS.CHANGE_UNIT
];

export const DEFAULT_POST_DISCHARGE_UNITS = [
  { id: 'SAIP-1', sector: INTERMEDIATE_SECTORS.SAIP, number: 1, label: 'SAIP 1', floor: 'Piso 2', status: 'available', patient: null },
  { id: 'SAIP-2', sector: INTERMEDIATE_SECTORS.SAIP, number: 2, label: 'SAIP 2', floor: 'Piso 2', status: 'available', patient: null },
  { id: 'SAIP-3', sector: INTERMEDIATE_SECTORS.SAIP, number: 3, label: 'SAIP 3', floor: 'Piso 2', status: 'available', patient: null },
  { id: 'SAIP-4', sector: INTERMEDIATE_SECTORS.SAIP, number: 4, label: 'SAIP 4', floor: 'Piso 2', status: 'available', patient: null },
  { id: 'REC-1', sector: INTERMEDIATE_SECTORS.PABELLON, number: 1, label: 'Pabellón/Rec. 1', floor: 'Piso 2', status: 'available', patient: null },
  { id: 'REC-2', sector: INTERMEDIATE_SECTORS.PABELLON, number: 2, label: 'Pabellón/Rec. 2', floor: 'Piso 2', status: 'available', patient: null },
  { id: 'REC-3', sector: INTERMEDIATE_SECTORS.PABELLON, number: 3, label: 'Pabellón/Rec. 3', floor: 'Piso 2', status: 'available', patient: null },
  { id: 'REC-4', sector: INTERMEDIATE_SECTORS.PABELLON, number: 4, label: 'Pabellón/Rec. 4', floor: 'Piso 2', status: 'available', patient: null }
];

/**
 * Normaliza la lista de 8 unidades de Piso 2 (4 SAIP + 4 Pabellón / Recuperación)
 */
export function normalizePostDischargeUnits(units) {
  const list = Array.isArray(units) ? units : [];
  const byId = new Map(list.filter(Boolean).map(u => [u.id, u]));
  return DEFAULT_POST_DISCHARGE_UNITS.map(base => {
    const saved = byId.get(base.id);
    if (!saved) return { ...base };
    return {
      ...base,
      status: saved.status === 'occupied' && saved.patient ? 'occupied' : 'available',
      patient: saved.status === 'occupied' && saved.patient ? saved.patient : null,
      updatedAt: saved.updatedAt || null
    };
  });
}

/**
 * Crea una entrada estandarizada de anotación clínica con trazabilidad completa (autor, rol, fecha/hora, unidad)
 */
export function createClinicalNoteEntry(contenido, user, unitInfo = {}) {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const fecha = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return {
    id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    fecha,
    createdAt: now.toISOString(),
    usuario: user?.name || user?.username || 'Usuario',
    username: user?.username || '',
    rol: user?.roleName || user?.role || 'Profesional',
    unidad: unitInfo.unitLabel || unitInfo.label || 'Lista de Espera',
    sector: unitInfo.sector || 'Espera',
    contenido: String(contenido || '').trim()
  };
}

/**
 * Localiza una cama DEIS específica dentro de bedsData por roomId y bedId
 */
export function findBedInBedsData(bedsData, roomId, bedId) {
  if (!bedsData || roomId === undefined || bedId === undefined) return null;
  for (const floor of Object.keys(bedsData)) {
    const floorObj = bedsData[floor];
    if (!floorObj || typeof floorObj !== 'object' || Array.isArray(floorObj)) continue;
    for (const sector of Object.keys(floorObj)) {
      const rooms = floorObj[sector];
      if (!Array.isArray(rooms)) continue;
      const room = rooms.find(r => String(r.roomId) === String(roomId));
      if (room && Array.isArray(room.beds)) {
        const bed = room.beds.find(b => String(b.id) === String(bedId));
        if (bed) {
          return { bed, room, floor, sector };
        }
      }
    }
  }
  return null;
}

/**
 * Extrae las camas DEIS realmente disponibles desde bedsData, marcando compatibilidad con bedTypeRequired
 */
export function extractAvailableDeisBeds(bedsData, bedTypeRequired = '') {
  const reqNorm = String(bedTypeRequired || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const list = [];

  Object.keys(bedsData || {}).forEach(floor => {
    const floorObj = bedsData[floor];
    if (!floorObj || typeof floorObj !== 'object' || Array.isArray(floorObj)) return;
    Object.keys(floorObj).forEach(sector => {
      const rooms = floorObj[sector];
      if (!Array.isArray(rooms)) return;
      rooms.forEach(room => {
        (room.beds || []).forEach(bed => {
          if (bed.status !== 'available') return;
          const bedType = bed.tag || bed.type || '';
          const typeNorm = String(bedType).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          const isCompatible = !reqNorm || typeNorm === reqNorm ||
            (reqNorm.includes('medio') && typeNorm.includes('medio')) ||
            (reqNorm.includes('basico') && typeNorm.includes('basico')) ||
            (reqNorm.includes('uti') && typeNorm.includes('uti')) ||
            (reqNorm.includes('uci') && typeNorm.includes('uci')) ||
            (reqNorm.includes('gine') && typeNorm.includes('gine')) ||
            (reqNorm.includes('infantil') && (typeNorm.includes('infantil') || typeNorm.includes('pediatr'))) ||
            (reqNorm.includes('neo') && typeNorm.includes('neo'));

          list.push({
            key: `${floor}_${sector}_${room.roomId}_${bed.id}`,
            floor,
            floorLabel: floor.replace(/^piso/i, 'Piso '),
            sector,
            roomId: String(room.roomId),
            bedId: String(bed.id),
            bedType: bedType || 'Sin tipo',
            isCompatible
          });
        });
      });
    });
  });

  // Ordenar: primero compatibles, luego por sala y cama
  return list.sort((a, b) => {
    if (a.isCompatible !== b.isCompatible) return a.isCompatible ? -1 : 1;
    const roomCmp = a.roomId.localeCompare(b.roomId, undefined, { numeric: true });
    if (roomCmp !== 0) return roomCmp;
    return a.bedId.localeCompare(b.bedId, undefined, { numeric: true });
  });
}

/**
 * Obtiene la clave mensual YYYY-MM para particionar el historial y minimizar lecturas en Firestore
 */
export function getMonthKeyFromIso(isoDate) {
  const d = isoDate ? new Date(isoDate) : new Date();
  const safe = isNaN(d.getTime()) ? new Date() : d;
  const year = safe.getFullYear();
  const month = String(safe.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Lista todas las claves mensuales YYYY-MM entre dos fechas YYYY-MM-DD (máx. 24 meses)
 */
export function getMonthKeysBetween(startDateStr, endDateStr) {
  if (!startDateStr || !endDateStr) return [];
  const [sy, sm] = startDateStr.split('-').map(Number);
  const [ey, em] = endDateStr.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return [];

  const keys = [];
  let y = sy;
  let m = sm;
  let guard = 0;

  while ((y < ey || (y === ey && m <= em)) && guard < 24) {
    keys.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return keys;
}

/**
 * Registra el cierre de un paso por SAIP o Pabellón / Recuperación en su partición mensual
 * (appState/postDischargeHistory_YYYY-MM). Totalmente aislado de beds (125 DEIS) y discharges.
 */
export async function appendPostDischargeHistory(record) {
  const monthKey = getMonthKeyFromIso(record.fechaSalidaEfectiva || record.fechaIngresoPostAlta);
  const docId = `postDischargeHistory_${monthKey}`;
  const docRef = doc(db, 'appState', docId);

  const snap = await getDoc(docRef);
  const existing = snap.exists() && Array.isArray(snap.data()?.data) ? snap.data().data : [];
  const filtered = existing.filter(item => item?.id !== record.id);
  const cleanRecord = JSON.parse(JSON.stringify(record));

  await setDoc(docRef, {
    data: [cleanRecord, ...filtered],
    monthKey,
    isNonDeis: true,
    updatedAt: new Date().toISOString()
  });

  return cleanRecord;
}

/**
 * Consulta únicamente las particiones mensuales de historial comprendidas en el rango seleccionado
 * por el usuario, evitando lecturas innecesarias en Firestore.
 */
export async function fetchPostDischargeHistoryByRange(startDateStr, endDateStr) {
  const monthKeys = getMonthKeysBetween(startDateStr, endDateStr);
  if (monthKeys.length === 0) return { records: [], docsRead: 0 };

  const [sy, sm, sd] = startDateStr.split('-').map(Number);
  const start = new Date(sy, sm - 1, sd, 0, 0, 0, 0);
  const [ey, em, ed] = endDateStr.split('-').map(Number);
  const end = new Date(ey, em - 1, ed, 23, 59, 59, 999);

  const snaps = await Promise.all(
    monthKeys.map(key => getDoc(doc(db, 'appState', `postDischargeHistory_${key}`)))
  );

  const collected = [];
  snaps.forEach(snap => {
    if (snap.exists() && Array.isArray(snap.data()?.data)) {
      snap.data().data.forEach(item => {
        if (!item) return;
        const refDate = new Date(item.fechaSalidaEfectiva || item.fechaIngresoPostAlta);
        if (!isNaN(refDate.getTime()) && refDate >= start && refDate <= end) {
          collected.push(item);
        }
      });
    }
  });

  collected.sort((a, b) => {
    const da = new Date(a.fechaSalidaEfectiva || a.fechaIngresoPostAlta || 0);
    const dbDate = new Date(b.fechaSalidaEfectiva || b.fechaIngresoPostAlta || 0);
    return dbDate - da;
  });

  return { records: collected, docsRead: monthKeys.length };
}

/**
 * Formatea duración entre dos timestamps ISO
 */
export function formatMonitoringDuration(startIso, endIso = null) {
  if (!startIso) return '—';
  const start = new Date(startIso);
  const end = endIso ? new Date(endIso) : new Date();
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return '—';

  const diffMins = Math.max(0, Math.floor((end - start) / 60000));
  const days = Math.floor(diffMins / 1440);
  const hours = Math.floor((diffMins % 1440) / 60);
  const mins = diffMins % 60;

  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins} min`;
}
