import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../firebase';

/**
 * Servicio de consultas históricas estrictamente bajo demanda para Insights Clínicos.
 *
 * Principios de ahorro de lecturas en Firestore (Standard Edition):
 * 1. CERO listeners permanentes (onSnapshot) ni polling automático.
 * 2. Consultas con filtro por rango sobre índices automáticos de un solo campo
 *    (`dischargeAt >= startIso` y `fechaTraslado >= startIso && <= endIso`),
 *    sin requerir índices compuestos adicionales.
 * 3. Caché en memoria por sesión: cambiar categoría, cambiar granularidad o
 *    acotar fechas dentro de un período ya consultado consume 0 lecturas nuevas.
 */

const sessionCache = {
  discharges: {
    coveredFromIso: null, // Fecha más antigua ya descargada (cubre hasta "hoy")
    docs: [],
    fetchedAt: null,
    lastReads: 0,
  },
  blockLogs: {
    loaded: false,
    docs: [],
    fetchedAt: null,
    lastReads: 0,
  },
  transfers: new Map(), // key: `${startDate}|${endDate}` -> { docs, fetchedAt, reads }
};

export function toStartOfLocalDayIso(dateStr) {
  if (!dateStr) return new Date().toISOString();
  const [y, m, d] = String(dateStr).split('-').map(Number);
  if (!y || !m || !d) return new Date(dateStr).toISOString();
  // Restamos 6 horas de margen horario para capturar registros con huso -03:00/-04:00 vs UTC
  const dt = new Date(y, m - 1, d, 0, 0, 0, 0);
  dt.setHours(dt.getHours() - 6);
  return dt.toISOString();
}

export function toEndOfLocalDayIso(dateStr) {
  if (!dateStr) return new Date().toISOString();
  const [y, m, d] = String(dateStr).split('-').map(Number);
  if (!y || !m || !d) return new Date(dateStr).toISOString();
  const dt = new Date(y, m - 1, d, 23, 59, 59, 999);
  dt.setHours(dt.getHours() + 6);
  return dt.toISOString();
}

/**
 * Obtiene altas (`discharges`) y bloqueos (`blockLogs`) necesarios para reconstruir
 * con exactitud la ocupación histórica DEIS en el rango [startDate, endDate].
 *
 * Demostración de completitud:
 * Todo paciente que estuvo acostado en cualquier instante T >= startDate está:
 *  - O bien aún hospitalizado hoy (ya disponible en `bedsData` = 0 lecturas),
 *  - O bien fue dado de alta en un instante `dischargeAt > T >= startDate`.
 * Por lo tanto, `where('dischargeAt', '>=', startIso)` es matemáticamente completo
 * y evita descargar altas antiguas fuera del período consultado.
 */
export async function fetchTemporalHistoryOnDemand({
  startDate,
  forceRefresh = false,
}) {
  const requestedStartIso = toStartOfLocalDayIso(startDate);
  let readsThisCall = 0;
  let dischargesFromCache = false;
  let blocksFromCache = false;

  // 1. Discharges: reutilizar caché si ya cubre desde una fecha igual o anterior
  const canReuseDischarges =
    !forceRefresh &&
    sessionCache.discharges.coveredFromIso !== null &&
    sessionCache.discharges.coveredFromIso <= requestedStartIso;

  if (canReuseDischarges) {
    dischargesFromCache = true;
  } else {
    const qDischarges = query(
      collection(db, 'discharges'),
      where('dischargeAt', '>=', requestedStartIso)
    );
    const snap = await getDocs(qDischarges);
    const docs = [];
    snap.forEach((docSnap) => {
      docs.push({ id: docSnap.id, ...docSnap.data() });
    });

    sessionCache.discharges = {
      coveredFromIso: requestedStartIso,
      docs,
      fetchedAt: new Date().toISOString(),
      lastReads: snap.size,
    };
    readsThisCall += snap.size;
  }

  // 2. BlockLogs: colección pequeña (~30-150 docs), se lee una sola vez por sesión
  const canReuseBlocks = !forceRefresh && sessionCache.blockLogs.loaded;
  if (canReuseBlocks) {
    blocksFromCache = true;
  } else {
    const snap = await getDocs(collection(db, 'blockLogs'));
    const docs = [];
    snap.forEach((docSnap) => {
      docs.push({ id: docSnap.id, ...docSnap.data() });
    });

    sessionCache.blockLogs = {
      loaded: true,
      docs,
      fetchedAt: new Date().toISOString(),
      lastReads: snap.size,
    };
    readsThisCall += snap.size;
  }

  return {
    discharges: sessionCache.discharges.docs,
    blockLogs: sessionCache.blockLogs.docs,
    meta: {
      readsThisCall,
      fromCache: dischargesFromCache && blocksFromCache,
      dischargesCount: sessionCache.discharges.docs.length,
      blockLogsCount: sessionCache.blockLogs.docs.length,
      coveredFromIso: sessionCache.discharges.coveredFromIso,
      fetchedAt: sessionCache.discharges.fetchedAt,
    },
  };
}

/**
 * Obtiene traslados (`transfers`) estrictamente acotados al rango [startDate, endDate]
 * solo cuando el usuario solicita consultar la sección de Trazabilidad de Traslados.
 */
export async function fetchTransfersOnDemand({
  startDate,
  endDate,
  forceRefresh = false,
}) {
  const cacheKey = `${startDate}|${endDate}`;

  if (!forceRefresh && sessionCache.transfers.has(cacheKey)) {
    const cached = sessionCache.transfers.get(cacheKey);
    return {
      transfers: cached.docs,
      meta: {
        readsThisCall: 0,
        fromCache: true,
        count: cached.docs.length,
        fetchedAt: cached.fetchedAt,
      },
    };
  }

  const startIso = toStartOfLocalDayIso(startDate);
  const endIso = toEndOfLocalDayIso(endDate);

  const qTransfers = query(
    collection(db, 'transfers'),
    where('fechaTraslado', '>=', startIso),
    where('fechaTraslado', '<=', endIso)
  );

  const snap = await getDocs(qTransfers);
  const docs = [];
  snap.forEach((docSnap) => {
    docs.push({ id: docSnap.id, ...docSnap.data() });
  });

  // Ordenar descendente en cliente (evita requerir índices compuestos adicionales)
  docs.sort((a, b) => {
    const ta = new Date(a.fechaTraslado || 0).getTime();
    const tb = new Date(b.fechaTraslado || 0).getTime();
    return tb - ta;
  });

  const fetchedAt = new Date().toISOString();
  sessionCache.transfers.set(cacheKey, {
    docs,
    fetchedAt,
    reads: snap.size,
  });

  return {
    transfers: docs,
    meta: {
      readsThisCall: snap.size,
      fromCache: false,
      count: docs.length,
      fetchedAt,
    },
  };
}

/**
 * Inspecciona el estado actual de la caché en sesión (0 lecturas).
 */
export function getInsightsCacheSnapshot() {
  return {
    hasTemporalData: sessionCache.discharges.coveredFromIso !== null,
    coveredFromIso: sessionCache.discharges.coveredFromIso,
    dischargesCount: sessionCache.discharges.docs.length,
    blockLogsCount: sessionCache.blockLogs.docs.length,
    fetchedAt: sessionCache.discharges.fetchedAt,
  };
}
