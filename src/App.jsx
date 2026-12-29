import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Activity, Search, User, LogOut, KeyRound, Palette
} from 'lucide-react';
import './App.css';
import Login from './components/Login';
import ChangePasswordModal from './components/ChangePasswordModal';
import Dashboard from './components/Dashboard';
import SolicitudForm from './components/SolicitudForm';
import HodomPanel from './components/HodomPanel';
import InterconsultasPanel from './components/InterconsultasPanel';
import AseoPanel from './components/AseoPanel';
import UserManagement from './components/UserManagement';
import InfrastructureManagement from './components/InfrastructureManagement';
import InsightsDashboard from './components/InsightsDashboard';
import InterconsultaModal from './components/InterconsultaModal';
import DatabasePanel from './components/DatabasePanel';
import DischargesDatabasePanel from './components/DischargesDatabasePanel';
import MqiDatabasePanel from './components/MqiDatabasePanel';
import TransfersDatabasePanel from './components/TransfersDatabasePanel';
import BlockedBedsReportPanel from './components/BlockedBedsReportPanel';
import PostDischargePanel from './components/PostDischargePanel';
import PostDischargeReportPanel from './components/PostDischargeReportPanel';
import GeneralBedStatusPanel from './components/GeneralBedStatusPanel';
import GeneralDatabasePanel from './components/GeneralDatabasePanel';
import ManualAndFlowPanel from './components/ManualAndFlowPanel';
import Navbar from './components/Navbar';
import { useBedsCollection } from './hooks/useBedsCollection';
import { useFirebaseSync } from './hooks/useFirebaseSync';
import {
  DEFAULT_POST_DISCHARGE_UNITS,
  normalizePostDischargeUnits,
  appendPostDischargeHistory,
  createClinicalNoteEntry,
  findBedInBedsData
} from './utils/postDischargeService';
import {
  useFirestoreCollection,
  addFirestoreDoc,
  updateFirestoreDoc,
  deleteFirestoreDoc,
  bulkAddFirestoreDocs
} from './hooks/useFirestoreCollection';
import { sanitizeBedsStructure } from './utils/bedSanitizer';
import { getProcedureTimestamp } from './utils/procedureUtils';
import { DUMMY_DATA, WAITING_LIST } from './data/dummy';
import { MOCK_TRANSFERS } from './data/mockTransfers';
import { Toaster, toast } from 'sonner';

import { logoutUser, findUserProfileInList, getRoleLabel } from './utils/authService';
import { getPermissions, buildNavPermissions } from './utils/permissions';
import { checkAndMigrateWaitingList } from './utils/waitingListMigration';
import { auth, db } from './firebase';
import { doc, getDoc } from 'firebase/firestore';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import InactivityModal from './components/InactivityModal';
import AppUpdateOverlay from './components/AppUpdateOverlay';
import { useInactivityTimeout, ACTIVITY_STORAGE_KEY } from './hooks/useInactivityTimeout';
import { useAppVersionCheck } from './hooks/useAppVersionCheck';

// Pre-fill some realistic interconsultas in the DUMMY_DATA to make the initial view visually rich
const initialBedsData = JSON.parse(JSON.stringify(DUMMY_DATA));

// Dos temas oficiales del aplicativo (Edición Clínica Pro)
const DEFAULT_THEME_ID = 'clinical-dark';
const THEME_STORAGE_PREFIX = 'gestion-camas-theme-v2:';

const THEMES = [
  { id: 'clinical-dark', label: 'Clínico Nocturno', desc: 'Zafiro marino · Turno noche', cls: 'theme-clinical-dark', dots: ['#38bdf8', '#1668e3', '#071426'], dark: true },
  { id: 'clinical-light', label: 'Clínico Día', desc: 'Porcelana clínica · Turno día', cls: 'theme-clinical-light', dots: ['#0b57d0', '#0b2545', '#f4f7fb'], dark: false },
];

const getUserThemeStorageKey = (user) => {
  const rawId = user?.username || user?.email || user?.id;
  if (!rawId) return null;
  return `${THEME_STORAGE_PREFIX}${String(rawId).trim().toLowerCase()}`;
};

const getSavedThemeForUser = (user) => {
  try {
    const key = getUserThemeStorageKey(user);
    if (!key) return DEFAULT_THEME_ID;
    const saved = localStorage.getItem(key);
    return saved === 'clinical-light' ? 'clinical-light' : DEFAULT_THEME_ID;
  } catch {
    return DEFAULT_THEME_ID;
  }
};

function App() {
  // Auth state
  const [currentUser, setCurrentUser] = useState(() => {
    const saved = localStorage.getItem('villarrica_session');
    if (saved) {
      const user = JSON.parse(saved);
      if (user && user.role === 'admin') {
        user.role = 'superadmin';
      }
      return user;
    }
    return null;
  });

  const [currentView, setCurrentView] = useState('dashboard');
  const [editingPatient, setEditingPatient] = useState(null);
  const [viewingPatient, setViewingPatient] = useState(null);
  const [requestingWaitingIC, setRequestingWaitingIC] = useState(null);
  const [pendingExternalAssignment, setPendingExternalAssignment] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [theme, setTheme] = useState(() => getSavedThemeForUser(currentUser));
  const [showThemeSelector, setShowThemeSelector] = useState(false);
  const themeBtnRef = useRef(null);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [isPublicRoute] = useState(() => {
    const path = window.location.pathname.toLowerCase();
    return (
      window.location.hash.includes('#solicitud-publica') ||
      window.location.search.includes('public=solicitud') ||
      path === '/solicitud' ||
      path === '/solicitud-publica' ||
      path.startsWith('/solicitud')
    );
  });

  // Keep Firebase Auth state synchronized
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser && !firebaseUser.isAnonymous && currentUser && !isPublicRoute) {
        try {
          const snap = await getDoc(doc(db, 'appState', 'users'));
          if (snap.exists()) {
            const usersList = snap.data().data || [];
            const profile = findUserProfileInList(usersList, currentUser.username || firebaseUser.email, firebaseUser.email);
            if (profile) {
              const nextRoleName = getRoleLabel(profile.role, profile.roleName);
              if (profile.role !== currentUser.role || nextRoleName !== currentUser.roleName || profile.name !== currentUser.name) {
                const syncedUser = {
                  ...currentUser,
                  name: profile.name || currentUser.name,
                  email: profile.email || currentUser.email,
                  role: profile.role,
                  roleName: nextRoleName
                };
                delete syncedUser.password;
                setCurrentUser(syncedUser);
                localStorage.setItem('villarrica_session', JSON.stringify(syncedUser));
              }
            }
          }
        } catch {
          // Ignorar errores de sincronización silenciosa de perfil
        }
      }
      if (!firebaseUser && !isPublicRoute) {
        if (currentUser) {
          setCurrentUser(null);
          localStorage.removeItem('villarrica_session');
          setTheme(DEFAULT_THEME_ID);
        }
      }
    });
    return () => unsubscribe();
  }, [currentUser, isPublicRoute]);

  // ── LOGIN ANÓNIMO PARA RUTA PÚBLICA ──────────────────────────────────────
  // El formulario público (/solicitud) necesita acceder a Firestore sin que
  // el usuario esté logueado. Firebase Auth Anónimo satisface la regla
  // "request.auth != null" sin exponer credenciales ni datos sensibles.
  useEffect(() => {
    if (!isPublicRoute) return;
    signInAnonymously(auth).catch(err => {
      console.error('[App] Error al iniciar sesión anónima para formulario público:', err);
    });
  }, [isPublicRoute]);

  // Sincronizar datos clínicos exclusivamente si el usuario está formalmente autenticado
  const isSyncEnabled = !!currentUser;

  // Control de versión en tiempo real (Live Version Check + Aviso de Actualización)
  const { updateState, applyUpdateNow, currentVersion } = useAppVersionCheck({
    isAuthenticated: Boolean(currentUser && !isPublicRoute)
  });


  // ── ESTADO OPERATIVO DE CAMAS (Colección granular 'beds' con documentos individuales) ──
  const [bedsData, setBedsData, bedsLoading, bedsWritingRef] = useBedsCollection({ enabled: isSyncEnabled, initialData: initialBedsData });

  // ── COLECCIÓN INDEPENDIENTE DE LISTA DE ESPERA (Tiempo Real) ───────────────
  const waitingCol = useFirestoreCollection('waitingList', {
    realtime: true,
    enabled: isSyncEnabled,
    initialData: WAITING_LIST
  });
  const waitingList = waitingCol.data;
  const waitingLoading = waitingCol.loading;

  // ── MÓDULO NO DEIS: MONITOREO POST-ALTA PISO 2 (SAIP 4 + RECUPERACIÓN 4) ──
  // Totalmente aislado de beds (125 camas DEIS), discharges y estadísticas DEIS
  const [rawPostDischargeUnits, setPostDischargeUnits] = useFirebaseSync(
    'appState',
    'postDischargeUnits',
    DEFAULT_POST_DISCHARGE_UNITS,
    { realtime: true, enabled: isSyncEnabled }
  );
  const postDischargeUnits = useMemo(
    () => normalizePostDischargeUnits(rawPostDischargeUnits),
    [rawPostDischargeUnits]
  );

  const updateDeisBedFields = useCallback(async (roomId, bedId, updaterFn) => {
    if (roomId === undefined || bedId === undefined) return false;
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
                beds: room.beds.map(b => {
                  if (String(b.id) === String(bedId)) {
                    const patch = typeof updaterFn === 'function' ? updaterFn(b) : updaterFn;
                    const safePatch = { ...(patch || {}) };
                    delete safePatch.id;
                    return { ...b, ...safePatch, id: b.id };
                  }
                  return b;
                })
              };
            }
            return room;
          });
        }
      }
      return JSON.parse(JSON.stringify(next));
    });
  }, [setBedsData]);

  const handleReleaseIntermediateUnit = useCallback(async (unitId, exitInfo = {}) => {
    const unit = postDischargeUnits.find(u => u.id === unitId);
    if (!unit || !unit.patient) return;
    const nowIso = new Date().toISOString();
    const isInpatient = unit.patient.origenTipo === 'inpatient' && Boolean(unit.patient.bedRef);
    const bedRef = unit.patient.bedRef || null;
    const defaultReason = isInpatient
      ? `Retorno a Cama DEIS (Hab ${bedRef.roomId} — Cama ${bedRef.bedId})`
      : 'Retorno a Espera en Urgencia';
    const reasonText = exitInfo?.destinoRetiro || defaultReason;

    const historyRecord = {
      id: `pd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      isNonDeis: true,
      origenTipo: isInpatient ? 'inpatient' : 'waiting',
      bedRef,
      unitId: unit.id,
      unitLabel: unit.label,
      sector: unit.sector,
      floor: unit.floor,
      waitingPatientId: unit.patient.waitingPatientId || null,
      nombre: unit.patient.nombre || 'Paciente',
      rut: unit.patient.rut || '—',
      edad: unit.patient.edad || '—',
      sexo: unit.patient.sexo || '—',
      diagnostico: unit.patient.diagnostico || '',
      dxPrincipal: unit.patient.dxPrincipal || '',
      origenAlta: unit.patient.origenAlta || (isInpatient ? `Hab ${bedRef.roomId} — Cama ${bedRef.bedId}` : 'Lista de Espera'),
      requestedAt: unit.patient.requestedAt || null,
      assignedAt: unit.patient.assignedAt || null,
      fechaIngresoPostAlta: unit.patient.fechaIngresoPostAlta || nowIso,
      fechaSalidaEfectiva: nowIso,
      destinoRetiro: reasonText,
      notasEnfermeria: unit.patient.notasEnfermeria || '',
      notasIntermedias: Array.isArray(unit.patient.notasIntermedias) ? unit.patient.notasIntermedias : [],
      observacionesSalida: exitInfo?.observacionesSalida || '',
      ingresadoPor: unit.patient.ingresadoPor || '',
      egresadoPor: exitInfo?.registradoPor || currentUser?.name || currentUser?.username || ''
    };

    await appendPostDischargeHistory(historyRecord);

    // Liberar el cupo en appState/postDischargeUnits
    await setPostDischargeUnits(prev => {
      const normalized = normalizePostDischargeUnits(prev);
      return normalized.map(u =>
        u.id === unitId ? { ...u, status: 'available', patient: null, updatedAt: nowIso } : u
      );
    });

    // Si el paciente es hospitalizado en cama DEIS (conserva su cama, estadía y gestiones), actualizar trazabilidad en beds
    if (!exitInfo.skipBedClear && isInpatient && bedRef) {
      await updateDeisBedFields(bedRef.roomId, bedRef.bedId, (b) => {
        const closedMovs = Array.isArray(b.movimientosIntermedios)
          ? b.movimientosIntermedios.map(m =>
              !m.exitedAt ? { ...m, exitedAt: nowIso, exitReason: reasonText } : m
            )
          : [];
        const returnEv = {
          id: Date.now().toString(),
          timestamp: new Date().toLocaleString('es-CL'),
          user: exitInfo?.registradoPor || currentUser?.name || 'Gestor',
          role: currentUser?.roleName || currentUser?.role || 'Gestor',
          note: `🔄 Salida de ${unit.label}: ${reasonText}.${exitInfo?.observacionesSalida ? ` Obs: ${exitInfo.observacionesSalida}` : ''} Paciente continúa hospitalizado en su cama DEIS.`
        };
        return {
          ubicacionIntermedia: null,
          movimientosIntermedios: closedMovs,
          evolutions: [returnEv, ...(Array.isArray(b.evolutions) ? b.evolutions : [])]
        };
      }).catch(err => console.warn('[App] Aviso actualizando cama DEIS al liberar cupo intermedio:', err));
      return;
    }

    // Si el paciente sigue en Lista de Espera (ej. liberado desde el panel SAIP/Pabellón), actualizar waitingList conservando su requestedAt
    const waitId = unit.patient.waitingPatientId;
    if (!exitInfo.skipWaitingListClear && waitId) {
      const waitPatient = waitingList.find(p => String(p.id) === String(waitId));
      if (waitPatient) {
        const closedMovs = Array.isArray(waitPatient.movimientosIntermedios)
          ? waitPatient.movimientosIntermedios.map(m =>
              !m.exitedAt ? { ...m, exitedAt: nowIso, exitReason: reasonText } : m
            )
          : [];
        const newEv = {
          id: Date.now().toString(),
          timestamp: new Date().toLocaleString('es-CL'),
          user: exitInfo?.registradoPor || currentUser?.name || 'Gestor',
          role: currentUser?.roleName || currentUser?.role || 'Gestor',
          note: `🔄 Salida de espera intermedia (${unit.label}): ${reasonText}. Continúa en Lista de Espera DEIS.`
        };
        await updateFirestoreDoc('waitingList', waitId, {
          ubicacionIntermedia: null,
          movimientosIntermedios: closedMovs,
          evolutions: [newEv, ...(Array.isArray(waitPatient.evolutions) ? waitPatient.evolutions : [])]
        }).catch(err => console.warn('[App] Aviso actualizando waitingList al liberar cupo:', err));
      }
    }
  }, [postDischargeUnits, setPostDischargeUnits, waitingList, currentUser, updateDeisBedFields]);

  const handleMoveInpatientIntermediate = useCallback(async (roomId, bed, movementData) => {
    if (!bed || roomId === undefined || bed.id === undefined) return;
    const nowIso = new Date().toISOString();
    const found = findBedInBedsData(bedsData, roomId, bed.id);
    const liveBed = found?.bed || bed;
    const prevUnitId = liveBed.ubicacionIntermedia?.unitId || null;

    if (movementData.action === 'clear') {
      if (prevUnitId) {
        await handleReleaseIntermediateUnit(prevUnitId, {
          destinoRetiro: `Retorno a Cama DEIS (Hab ${roomId} — Cama ${bed.id})`,
          observacionesSalida: movementData.observaciones || '',
          registradoPor: currentUser?.name || currentUser?.username || 'Usuario'
        });
      } else {
        await updateDeisBedFields(roomId, bed.id, (b) => ({
          ubicacionIntermedia: null,
          movimientosIntermedios: Array.isArray(b.movimientosIntermedios)
            ? b.movimientosIntermedios.map(m => !m.exitedAt ? { ...m, exitedAt: nowIso, exitReason: `Retorno a Cama DEIS (Hab ${roomId} — Cama ${bed.id})` } : m)
            : []
        }));
      }
      return;
    }

    const bedType = liveBed.tag || liveBed.type || '';
    const bedRef = {
      roomId: String(roomId),
      bedId: String(bed.id),
      bedType,
      floor: found?.floor || '',
      sector: found?.sector || ''
    };

    // 1. Si ya estaba en otro cupo intermedio, cerrar tramo anterior en historial mensual
    if (prevUnitId && prevUnitId !== movementData.unitId) {
      const prevUnit = postDischargeUnits.find(u => u.id === prevUnitId);
      if (prevUnit?.patient) {
        await appendPostDischargeHistory({
          id: `pd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          isNonDeis: true,
          origenTipo: 'inpatient',
          bedRef,
          unitId: prevUnit.id,
          unitLabel: prevUnit.label,
          sector: prevUnit.sector,
          floor: prevUnit.floor,
          waitingPatientId: null,
          nombre: prevUnit.patient.nombre || liveBed.patient || 'Paciente',
          rut: prevUnit.patient.rut || liveBed.rut || '—',
          edad: prevUnit.patient.edad || (liveBed.age ? `${liveBed.age} años` : '—'),
          sexo: prevUnit.patient.sexo || liveBed.sex || liveBed.sexo || '—',
          diagnostico: prevUnit.patient.diagnostico || '',
          dxPrincipal: prevUnit.patient.dxPrincipal || liveBed.dxPrincipal || '',
          origenAlta: `Hab ${roomId} — Cama ${bed.id}${bedType ? ` (${bedType})` : ''}`,
          assignedAt: liveBed.assignedAt || null,
          requestedAt: liveBed.originalWaitingRequest?.requestedAt || null,
          fechaIngresoPostAlta: prevUnit.patient.fechaIngresoPostAlta || nowIso,
          fechaSalidaEfectiva: nowIso,
          destinoRetiro: `Cambio a ${movementData.sector}`,
          notasEnfermeria: prevUnit.patient.notasEnfermeria || '',
          notasIntermedias: Array.isArray(prevUnit.patient.notasIntermedias) ? prevUnit.patient.notasIntermedias : (Array.isArray(liveBed.notasIntermedias) ? liveBed.notasIntermedias : []),
          observacionesSalida: movementData.observaciones || '',
          ingresadoPor: prevUnit.patient.ingresadoPor || '',
          egresadoPor: currentUser?.name || currentUser?.username || ''
        });
      }
    }

    // 2. Ocupar el cupo intermedio en SAIP / Pabellón-Recuperación CONSERVANDO intacta su cama DEIS
    const targetUnit = postDischargeUnits.find(u => u.id === movementData.unitId);
    const unitLabel = targetUnit?.label || movementData.unitId;
    const sector = targetUnit?.sector || movementData.sector;

    const unitPatientPayload = {
      origenTipo: 'inpatient',
      waitingPatientId: null,
      bedRef,
      nombre: liveBed.patient || 'Paciente',
      rut: liveBed.rut || '—',
      edad: liveBed.age ? `${liveBed.age} años` : (liveBed.edad || '—'),
      sexo: liveBed.sex || liveBed.sexo || '—',
      diagnostico: Array.isArray(liveBed.diagnosis) ? liveBed.diagnosis.join(' | ') : (liveBed.diagnosis || ''),
      dxPrincipal: liveBed.dxPrincipal || '',
      origenAlta: `Hab ${roomId} — Cama ${bed.id}${bedType ? ` (${bedType})` : ''}`,
      bedTypeRequired: bedType || '—',
      assignedAt: liveBed.assignedAt || nowIso,
      requestedAt: liveBed.originalWaitingRequest?.requestedAt || null,
      fechaIngresoPostAlta: nowIso,
      observaciones: movementData.observaciones || '',
      notasEnfermeria: movementData.observaciones || '',
      notasIntermedias: Array.isArray(liveBed.notasIntermedias) ? liveBed.notasIntermedias : [],
      ingresadoPor: currentUser?.name || currentUser?.username || 'Usuario'
    };

    await setPostDischargeUnits(prev => {
      const normalized = normalizePostDischargeUnits(prev);
      return normalized.map(u => {
        if (prevUnitId && u.id === prevUnitId && prevUnitId !== movementData.unitId) {
          return { ...u, status: 'available', patient: null, updatedAt: nowIso };
        }
        if (u.id === movementData.unitId) {
          return { ...u, status: 'occupied', patient: unitPatientPayload, updatedAt: nowIso };
        }
        return u;
      });
    });

    const newLocation = {
      sector,
      unitId: movementData.unitId,
      unitLabel,
      enteredAt: nowIso,
      user: currentUser?.name || currentUser?.username || 'Usuario'
    };

    const newMovEntry = {
      id: `mov_${Date.now()}`,
      ...newLocation,
      origenTipo: 'inpatient',
      observaciones: movementData.observaciones || '',
      exitedAt: null,
      exitReason: null
    };

    await updateDeisBedFields(roomId, bed.id, (b) => {
      const priorMovs = Array.isArray(b.movimientosIntermedios)
        ? b.movimientosIntermedios.map(m =>
            !m.exitedAt ? { ...m, exitedAt: nowIso, exitReason: `Cambio a ${unitLabel}` } : m
          )
        : [];
      const moveEv = {
        id: Date.now().toString(),
        timestamp: new Date().toLocaleString('es-CL'),
        user: currentUser?.name || 'Gestor',
        role: currentUser?.roleName || currentUser?.role || 'Gestor',
        note: `🔄 Derivación temporal (No DEIS): Paciente trasladado a ${unitLabel} (${sector}) conservando Cama DEIS (Hab ${roomId} — Cama ${bed.id}) y estadía.${movementData.observaciones ? ` Obs: ${movementData.observaciones}` : ''}`
      };
      return {
        ubicacionIntermedia: newLocation,
        movimientosIntermedios: [...priorMovs, newMovEntry],
        evolutions: [moveEv, ...(Array.isArray(b.evolutions) ? b.evolutions : [])]
      };
    });
  }, [bedsData, postDischargeUnits, setPostDischargeUnits, currentUser, handleReleaseIntermediateUnit, updateDeisBedFields]);

  const handleSyncIntermediateBedRef = useCallback(async (unitId, newBedRef) => {
    if (!unitId || !newBedRef) return;
    const nowIso = new Date().toISOString();
    await setPostDischargeUnits(prev => {
      const normalized = normalizePostDischargeUnits(prev);
      return normalized.map(u => {
        if (u.id !== unitId || !u.patient || u.patient.origenTipo !== 'inpatient') return u;
        return {
          ...u,
          patient: {
            ...u.patient,
            bedRef: {
              roomId: String(newBedRef.roomId),
              bedId: String(newBedRef.bedId),
              bedType: newBedRef.bedType || u.patient.bedRef?.bedType || '',
              floor: newBedRef.floor || u.patient.bedRef?.floor || '',
              sector: newBedRef.sector || u.patient.bedRef?.sector || ''
            },
            origenAlta: `Hab ${newBedRef.roomId} — Cama ${newBedRef.bedId}${newBedRef.bedType ? ` (${newBedRef.bedType})` : ''}`
          },
          updatedAt: nowIso
        };
      });
    });
  }, [setPostDischargeUnits]);

  const handleMoveWaitingIntermediate = useCallback(async (patient, movementData) => {
    if (!patient?.id) return;
    const nowIso = new Date().toISOString();
    const prevUnitId = patient.ubicacionIntermedia?.unitId || null;

    // 1. Si ya estaba en un cupo intermedio distinto (o se pidió liberar), cerrar tramo previo en historial y liberar cupo anterior
    if (prevUnitId && (movementData.action === 'clear' || prevUnitId !== movementData.unitId)) {
      const prevUnit = postDischargeUnits.find(u => u.id === prevUnitId);
      if (prevUnit?.patient) {
        const exitReason = movementData.action === 'clear'
          ? 'Retorno a Espera en Urgencia'
          : `Cambio a ${movementData.sector}`;
        await appendPostDischargeHistory({
          id: `pd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          isNonDeis: true,
          unitId: prevUnit.id,
          unitLabel: prevUnit.label,
          sector: prevUnit.sector,
          floor: prevUnit.floor,
          waitingPatientId: patient.id,
          nombre: prevUnit.patient.nombre || patient.name || 'Paciente',
          rut: prevUnit.patient.rut || patient.rut || '—',
          edad: prevUnit.patient.edad || (patient.age ? `${patient.age} años` : '—'),
          sexo: prevUnit.patient.sexo || patient.sexo || patient.sex || '—',
          diagnostico: prevUnit.patient.diagnostico || '',
          dxPrincipal: prevUnit.patient.dxPrincipal || patient.dxPrincipal || '',
          origenAlta: prevUnit.patient.origenAlta || patient.origin || 'Lista de Espera',
          requestedAt: patient.requestedAt || null,
          fechaIngresoPostAlta: prevUnit.patient.fechaIngresoPostAlta || nowIso,
          fechaSalidaEfectiva: nowIso,
          destinoRetiro: exitReason,
          notasEnfermeria: prevUnit.patient.notasEnfermeria || '',
          notasIntermedias: Array.isArray(prevUnit.patient.notasIntermedias) ? prevUnit.patient.notasIntermedias : (Array.isArray(patient.notasIntermedias) ? patient.notasIntermedias : []),
          observacionesSalida: movementData.observaciones || '',
          ingresadoPor: prevUnit.patient.ingresadoPor || '',
          egresadoPor: currentUser?.name || currentUser?.username || ''
        });
      }
    }

    const priorMovs = Array.isArray(patient.movimientosIntermedios)
      ? patient.movimientosIntermedios.map(m =>
          !m.exitedAt
            ? {
                ...m,
                exitedAt: nowIso,
                exitReason: movementData.action === 'clear'
                  ? 'Retorno a Espera en Urgencia'
                  : `Cambio a ${movementData.sector}`
              }
            : m
        )
      : [];

    if (movementData.action === 'clear') {
      await setPostDischargeUnits(prev => {
        const normalized = normalizePostDischargeUnits(prev);
        return normalized.map(u =>
          u.id === prevUnitId ? { ...u, status: 'available', patient: null, updatedAt: nowIso } : u
        );
      });

      const returnEv = {
        id: Date.now().toString(),
        timestamp: new Date().toLocaleString('es-CL'),
        user: currentUser?.name || 'Gestor',
        role: currentUser?.roleName || currentUser?.role || 'Gestor',
        note: `🔄 Retorno desde ${patient.ubicacionIntermedia?.unitLabel || 'sala intermedia'} a espera estándar en Urgencia.${movementData.observaciones ? ` Obs: ${movementData.observaciones}` : ''}`
      };

      await updateFirestoreDoc('waitingList', patient.id, {
        ubicacionIntermedia: null,
        movimientosIntermedios: priorMovs,
        evolutions: [returnEv, ...(Array.isArray(patient.evolutions) ? patient.evolutions : [])]
      });
      return;
    }

    // 2. Ocupar nuevo cupo en SAIP o Pabellón / Recuperación sin tocar requestedAt
    const targetUnit = postDischargeUnits.find(u => u.id === movementData.unitId);
    const unitLabel = targetUnit?.label || movementData.unitId;
    const sector = targetUnit?.sector || movementData.sector;

    const unitPatientPayload = {
      origenTipo: 'waiting',
      waitingPatientId: patient.id,
      bedRef: null,
      nombre: patient.name || patient.patient || 'Paciente',
      rut: patient.rut || '—',
      edad: patient.age ? `${patient.age} años` : (patient.edad || '—'),
      sexo: patient.sexo || patient.sex || '—',
      diagnostico: Array.isArray(patient.diagnosis) ? patient.diagnosis.join(' | ') : (patient.diagnosis || ''),
      dxPrincipal: patient.dxPrincipal || '',
      origenAlta: patient.origin || 'Lista de Espera Urgencia',
      bedTypeRequired: patient.bedTypeRequired || '—',
      requestedAt: patient.requestedAt || nowIso,
      fechaIngresoPostAlta: nowIso,
      observaciones: movementData.observaciones || '',
      notasEnfermeria: movementData.observaciones || '',
      notasIntermedias: Array.isArray(patient.notasIntermedias) ? patient.notasIntermedias : [],
      ingresadoPor: currentUser?.name || currentUser?.username || 'Usuario'
    };

    await setPostDischargeUnits(prev => {
      const normalized = normalizePostDischargeUnits(prev);
      return normalized.map(u => {
        if (prevUnitId && u.id === prevUnitId && prevUnitId !== movementData.unitId) {
          return { ...u, status: 'available', patient: null, updatedAt: nowIso };
        }
        if (u.id === movementData.unitId) {
          return { ...u, status: 'occupied', patient: unitPatientPayload, updatedAt: nowIso };
        }
        return u;
      });
    });

    const newLocation = {
      sector,
      unitId: movementData.unitId,
      unitLabel,
      enteredAt: nowIso,
      user: currentUser?.name || currentUser?.username || 'Usuario'
    };

    const newMovEntry = {
      id: `mov_${Date.now()}`,
      ...newLocation,
      observaciones: movementData.observaciones || '',
      exitedAt: null,
      exitReason: null
    };

    const moveEv = {
      id: Date.now().toString(),
      timestamp: new Date().toLocaleString('es-CL'),
      user: currentUser?.name || 'Gestor',
      role: currentUser?.roleName || currentUser?.role || 'Gestor',
      note: `🔄 Movimiento intermedio (No DEIS): Paciente trasladado a ${unitLabel} (${sector}) manteniendo espera activa por cama DEIS.${movementData.observaciones ? ` Obs: ${movementData.observaciones}` : ''}`
    };

    await updateFirestoreDoc('waitingList', patient.id, {
      ubicacionIntermedia: newLocation,
      movimientosIntermedios: [...priorMovs, newMovEntry],
      evolutions: [moveEv, ...(Array.isArray(patient.evolutions) ? patient.evolutions : [])]
    });
  }, [postDischargeUnits, setPostDischargeUnits, currentUser]);

  const handleAddIntermediateNote = useCallback(async (patient, contenido, unitOverride = null) => {
    const cleanText = String(contenido || '').trim();
    if (!cleanText || !patient) return null;

    const unitId = unitOverride?.id || patient.ubicacionIntermedia?.unitId || null;
    const matchedUnit = unitId ? postDischargeUnits.find(u => u.id === unitId) : null;
    const inpatientBedRef =
      unitOverride?.patient?.bedRef ||
      matchedUnit?.patient?.bedRef ||
      (patient.roomId && patient.roomId !== 'Espera' && patient.id !== undefined
        ? { roomId: String(patient.roomId), bedId: String(patient.id) }
        : null);
    const isInpatient = Boolean(inpatientBedRef && !patient.isWaiting);

    const unitInfo = {
      unitLabel: unitOverride?.label || matchedUnit?.label || patient.ubicacionIntermedia?.unitLabel || (isInpatient ? `Hab ${inpatientBedRef.roomId} — Cama ${inpatientBedRef.bedId}` : 'Lista de Espera'),
      sector: unitOverride?.sector || matchedUnit?.sector || patient.ubicacionIntermedia?.sector || (isInpatient ? 'Cama DEIS' : 'Espera')
    };

    const noteEntry = createClinicalNoteEntry(cleanText, currentUser, unitInfo);

    // 1A. Si es paciente hospitalizado en cama DEIS, guardar en beds (notasIntermedias + evolutions)
    if (isInpatient && inpatientBedRef) {
      await updateDeisBedFields(inpatientBedRef.roomId, inpatientBedRef.bedId, (b) => {
        const nextNotes = [noteEntry, ...(Array.isArray(b.notasIntermedias) ? b.notasIntermedias : [])];
        const evEntry = {
          id: noteEntry.id,
          timestamp: new Date().toLocaleString('es-CL'),
          user: noteEntry.usuario,
          role: noteEntry.rol,
          note: `📝 [${unitInfo.unitLabel}] ${cleanText}`
        };
        return {
          notasIntermedias: nextNotes,
          evolutions: [evEntry, ...(Array.isArray(b.evolutions) ? b.evolutions : [])]
        };
      }).catch(err => console.warn('[App] Aviso guardando nota en cama DEIS:', err));
    } else {
      // 1B. Si es paciente en Lista de Espera, guardar en waitingList/{id}
      const waitPatient = waitingList.find(p => String(p.id) === String(patient.id));
      if (waitPatient) {
        const nextNotes = [noteEntry, ...(Array.isArray(waitPatient.notasIntermedias) ? waitPatient.notasIntermedias : [])];
        const evEntry = {
          id: noteEntry.id,
          timestamp: new Date().toLocaleString('es-CL'),
          user: noteEntry.usuario,
          role: noteEntry.rol,
          note: `📝 [${unitInfo.unitLabel}] ${cleanText}`
        };
        await updateFirestoreDoc('waitingList', waitPatient.id, {
          notasIntermedias: nextNotes,
          evolutions: [evEntry, ...(Array.isArray(waitPatient.evolutions) ? waitPatient.evolutions : [])]
        }).catch(err => console.warn('[App] Aviso guardando nota en waitingList:', err));
      }
    }

    // 2. Sincronizar en el cupo activo de SAIP / Pabellón-Recuperación
    if (unitId) {
      await setPostDischargeUnits(prev => {
        const normalized = normalizePostDischargeUnits(prev);
        return normalized.map(u => {
          if (u.id !== unitId || !u.patient) return u;
          const prevUnitNotes = Array.isArray(u.patient.notasIntermedias) ? u.patient.notasIntermedias : [];
          return {
            ...u,
            patient: {
              ...u.patient,
              notasEnfermeria: cleanText,
              notasIntermedias: [noteEntry, ...prevUnitNotes.filter(n => n?.id !== noteEntry.id)]
            },
            updatedAt: new Date().toISOString()
          };
        });
      });
    }

    return noteEntry;
  }, [postDischargeUnits, setPostDischargeUnits, waitingList, currentUser, updateDeisBedFields]);

  const handleDeleteIntermediateNote = useCallback(async (patient, noteId, unitOverride = null) => {
    if (!noteId || !patient) return;
    const unitId = unitOverride?.id || patient.ubicacionIntermedia?.unitId || null;
    const matchedUnit = unitId ? postDischargeUnits.find(u => u.id === unitId) : null;
    const inpatientBedRef =
      unitOverride?.patient?.bedRef ||
      matchedUnit?.patient?.bedRef ||
      (patient.roomId && patient.roomId !== 'Espera' && patient.id !== undefined
        ? { roomId: String(patient.roomId), bedId: String(patient.id) }
        : null);
    const isInpatient = Boolean(inpatientBedRef && !patient.isWaiting);

    if (isInpatient && inpatientBedRef) {
      await updateDeisBedFields(inpatientBedRef.roomId, inpatientBedRef.bedId, (b) => ({
        notasIntermedias: (Array.isArray(b.notasIntermedias) ? b.notasIntermedias : []).filter(n => n?.id !== noteId),
        evolutions: (Array.isArray(b.evolutions) ? b.evolutions : []).filter(e => e?.id !== noteId)
      })).catch(err => console.warn('[App] Aviso eliminando nota en cama DEIS:', err));
    } else {
      const waitPatient = waitingList.find(p => String(p.id) === String(patient.id));
      if (waitPatient) {
        const nextNotes = (Array.isArray(waitPatient.notasIntermedias) ? waitPatient.notasIntermedias : []).filter(n => n?.id !== noteId);
        const nextEvs = (Array.isArray(waitPatient.evolutions) ? waitPatient.evolutions : []).filter(e => e?.id !== noteId);
        await updateFirestoreDoc('waitingList', waitPatient.id, {
          notasIntermedias: nextNotes,
          evolutions: nextEvs
        }).catch(err => console.warn('[App] Aviso eliminando nota en waitingList:', err));
      }
    }

    if (unitId) {
      await setPostDischargeUnits(prev => {
        const normalized = normalizePostDischargeUnits(prev);
        return normalized.map(u => {
          if (u.id !== unitId || !u.patient) return u;
          const nextUnitNotes = (Array.isArray(u.patient.notasIntermedias) ? u.patient.notasIntermedias : []).filter(n => n?.id !== noteId);
          return {
            ...u,
            patient: {
              ...u.patient,
              notasEnfermeria: nextUnitNotes[0]?.contenido || '',
              notasIntermedias: nextUnitNotes
            },
            updatedAt: new Date().toISOString()
          };
        });
      });
    }
  }, [postDischargeUnits, setPostDischargeUnits, waitingList, updateDeisBedFields]);

  const handleMovePostDischargeUnit = useCallback(async (fromUnitId, toUnitId, observation = '') => {
    const source = postDischargeUnits.find(u => u.id === fromUnitId);
    const target = postDischargeUnits.find(u => u.id === toUnitId);
    if (!source?.patient || !target || target.status === 'occupied') return;
    const nowIso = new Date().toISOString();
    const isInpatient = source.patient.origenTipo === 'inpatient' && Boolean(source.patient.bedRef);
    const bedRef = source.patient.bedRef || null;

    // 1. Cerrar tramo previo en historial mensual (trazabilidad completa del cambio de unidad intermedia)
    await appendPostDischargeHistory({
      id: `pd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      isNonDeis: true,
      origenTipo: isInpatient ? 'inpatient' : 'waiting',
      bedRef,
      unitId: source.id,
      unitLabel: source.label,
      sector: source.sector,
      floor: source.floor,
      waitingPatientId: source.patient.waitingPatientId || null,
      nombre: source.patient.nombre || 'Paciente',
      rut: source.patient.rut || '—',
      edad: source.patient.edad || '—',
      sexo: source.patient.sexo || '—',
      diagnostico: source.patient.diagnostico || '',
      dxPrincipal: source.patient.dxPrincipal || '',
      origenAlta: source.patient.origenAlta || (isInpatient ? `Hab ${bedRef.roomId} — Cama ${bedRef.bedId}` : 'Lista de Espera'),
      requestedAt: source.patient.requestedAt || null,
      assignedAt: source.patient.assignedAt || null,
      fechaIngresoPostAlta: source.patient.fechaIngresoPostAlta || nowIso,
      fechaSalidaEfectiva: nowIso,
      destinoRetiro: `Cambio de Unidad Intermedia (${target.label})`,
      notasEnfermeria: source.patient.notasEnfermeria || '',
      notasIntermedias: Array.isArray(source.patient.notasIntermedias) ? source.patient.notasIntermedias : [],
      observacionesSalida: observation || '',
      ingresadoPor: source.patient.ingresadoPor || '',
      egresadoPor: currentUser?.name || currentUser?.username || ''
    });

    const movedPatientPayload = {
      ...source.patient,
      fechaIngresoPostAlta: nowIso,
      observaciones: observation || source.patient.observaciones || ''
    };

    await setPostDischargeUnits(prev => {
      const normalized = normalizePostDischargeUnits(prev);
      return normalized.map(u => {
        if (u.id === fromUnitId) return { ...u, status: 'available', patient: null, updatedAt: nowIso };
        if (u.id === toUnitId) return { ...u, status: 'occupied', patient: movedPatientPayload, updatedAt: nowIso };
        return u;
      });
    });

    const updatedLocation = {
      sector: target.sector,
      unitId: target.id,
      unitLabel: target.label,
      enteredAt: nowIso,
      user: currentUser?.name || currentUser?.username || 'Usuario'
    };

    // 2A. Sincronizar en cama DEIS si es paciente hospitalizado (conserva su cama y estadía)
    if (isInpatient && bedRef) {
      await updateDeisBedFields(bedRef.roomId, bedRef.bedId, (b) => {
        const updatedMovs = Array.isArray(b.movimientosIntermedios)
          ? [
              ...b.movimientosIntermedios.map(m =>
                !m.exitedAt ? { ...m, exitedAt: nowIso, exitReason: `Cambio a ${target.label}` } : m
              ),
              { id: `mov_${Date.now()}`, ...updatedLocation, origenTipo: 'inpatient', observaciones: observation || '', exitedAt: null, exitReason: null }
            ]
          : [{ id: `mov_${Date.now()}`, ...updatedLocation, origenTipo: 'inpatient', observaciones: observation || '', exitedAt: null, exitReason: null }];
        const moveEv = {
          id: Date.now().toString(),
          timestamp: new Date().toLocaleString('es-CL'),
          user: currentUser?.name || 'Gestor',
          role: currentUser?.roleName || currentUser?.role || 'Gestor',
          note: `🔄 Cambio de unidad intermedia (No DEIS): ${source.label} → ${target.label}.${observation ? ` Obs: ${observation}` : ''} Conserva Cama DEIS (Hab ${bedRef.roomId} — Cama ${bedRef.bedId}).`
        };
        return {
          ubicacionIntermedia: updatedLocation,
          movimientosIntermedios: updatedMovs,
          evolutions: [moveEv, ...(Array.isArray(b.evolutions) ? b.evolutions : [])]
        };
      }).catch(err => console.warn('[App] Aviso actualizando cama DEIS al reubicar cupo:', err));
      return;
    }

    // 2B. Sincronizar en waitingList conservando requestedAt y agregando trazabilidad
    const waitId = source.patient.waitingPatientId;
    if (waitId) {
      const waitPatient = waitingList.find(p => String(p.id) === String(waitId));
      if (waitPatient) {
        const updatedMovs = Array.isArray(waitPatient.movimientosIntermedios)
          ? [
              ...waitPatient.movimientosIntermedios.map(m =>
                !m.exitedAt ? { ...m, exitedAt: nowIso, exitReason: `Cambio a ${target.label}` } : m
              ),
              { id: `mov_${Date.now()}`, ...updatedLocation, observaciones: observation || '', exitedAt: null, exitReason: null }
            ]
          : [{ id: `mov_${Date.now()}`, ...updatedLocation, observaciones: observation || '', exitedAt: null, exitReason: null }];
        const moveEv = {
          id: Date.now().toString(),
          timestamp: new Date().toLocaleString('es-CL'),
          user: currentUser?.name || 'Gestor',
          role: currentUser?.roleName || currentUser?.role || 'Gestor',
          note: `🔄 Cambio de unidad intermedia (No DEIS): ${source.label} → ${target.label}.${observation ? ` Obs: ${observation}` : ''} Mantiene espera activa por cama DEIS.`
        };
        await updateFirestoreDoc('waitingList', waitId, {
          ubicacionIntermedia: updatedLocation,
          movimientosIntermedios: updatedMovs,
          evolutions: [moveEv, ...(Array.isArray(waitPatient.evolutions) ? waitPatient.evolutions : [])]
        }).catch(err => console.warn('[App] Aviso actualizando waitingList al reubicar cupo:', err));
      }
    }
  }, [postDischargeUnits, setPostDischargeUnits, waitingList, currentUser, updateDeisBedFields]);

  const handleConfirmAltaInpatientFromPanel = useCallback(async (unit, formData) => {
    const bedRef = unit?.patient?.bedRef;
    if (!bedRef) return;
    const found = findBedInBedsData(bedsData, bedRef.roomId, bedRef.bedId);
    const liveBed = found?.bed;
    if (!liveBed) {
      toast.error('No se encontró la cama DEIS asociada a este paciente.');
      return;
    }

    const nowIso = formData.fechaAlta || new Date().toISOString();
    const closedMovs = Array.isArray(liveBed.movimientosIntermedios)
      ? liveBed.movimientosIntermedios.map(m =>
          !m.exitedAt ? { ...m, exitedAt: nowIso, exitReason: `Alta Médica desde ${unit.label} (${formData.destino || 'Sin destino'})` } : m
        )
      : [];
    const notas = Array.isArray(liveBed.notasIntermedias)
      ? liveBed.notasIntermedias
      : (Array.isArray(unit?.patient?.notasIntermedias) ? unit.patient.notasIntermedias : []);

    // eslint-disable-next-line no-unused-vars
    const { dischargeHistory: _dh, previousPatient: _pp, lastDischarge: _ld, ...bedDataOnly } = liveBed;
    const cleanDischargeRecord = {
      ...bedDataOnly,
      id: `dis_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      _dischargeId: Date.now(),
      _logId: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      _loggedAt: new Date().toISOString(),
      _source: 'cama',
      piso: found.floor || '—',
      sector: found.sector || '—',
      habitacion: bedRef.roomId,
      cama: bedRef.bedId,
      bedType: liveBed.tag || liveBed.type || bedRef.bedType || '',
      movimientosIntermedios: closedMovs,
      notasIntermedias: notas,
      ubicacionIntermedia: null,
      destino: formData.destino || 'No definido',
      establecimientoRed: formData.establecimientoRed || '',
      otroEstablecimientoDetalle: formData.otroEstablecimientoDetalle || '',
      redPrivadaDetalle: formData.redPrivadaDetalle || '',
      observaciones: formData.observaciones || '',
      cleaningAt: nowIso,
      dischargeAt: nowIso
    };

    await addFirestoreDoc('discharges', cleanDischargeRecord);

    const previousPatientInfo = {
      patient: liveBed.patient,
      rut: liveBed.rut,
      cleaningAt: nowIso,
      _dischargeId: cleanDischargeRecord._dischargeId,
      dischargeDocId: cleanDischargeRecord.id
    };

    if (formData.destino === 'Hospitalización domiciliaria') {
      await updateDeisBedFields(bedRef.roomId, bedRef.bedId, {
        status: 'pending_hodom',
        ubicacionIntermedia: null,
        movimientosIntermedios: closedMovs,
        notasIntermedias: notas,
        previousPatient: previousPatientInfo
      });
      if (formData.hodomData) {
        await addFirestoreDoc('hodomRequests', formData.hodomData);
      }
    } else {
      await updateDeisBedFields(bedRef.roomId, bedRef.bedId, {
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

    if (unit?.id) {
      await handleReleaseIntermediateUnit(unit.id, {
        destinoRetiro: `Alta Médica desde Cama DEIS (${formData.destino || 'Sin destino'})`,
        observacionesSalida: formData.observaciones || '',
        registradoPor: currentUser?.name || currentUser?.username || 'Usuario',
        skipBedClear: true
      });
    }

    toast.success(`Alta médica registrada para ${liveBed.patient}. Cama ${bedRef.bedId} enviada a aseo y cupo ${unit?.label || ''} liberado.`);
  }, [bedsData, updateDeisBedFields, handleReleaseIntermediateUnit, currentUser]);

  const handleRequestAssignDeisBedFromPanel = useCallback((waitingPatient, chosenBed) => {
    setPendingExternalAssignment({
      patient: waitingPatient,
      roomId: chosenBed.roomId,
      bedId: chosenBed.bedId,
      serviceMismatch: !chosenBed.isCompatible,
      bedType: chosenBed.bedType
    });
    setCurrentView('dashboard');
  }, []);

  const handleConfirmEgresoWaitingFromPanel = useCallback(async (waitingPatient, unit, formData) => {
    const nowIso = formData.fechaAlta || new Date().toISOString();
    const orig = waitingPatient || {};
    const closedMovs = Array.isArray(orig.movimientosIntermedios)
      ? orig.movimientosIntermedios.map(m =>
          !m.exitedAt ? { ...m, exitedAt: nowIso, exitReason: `Egreso desde Lista de Espera (${formData.destino || 'Sin destino'})` } : m
        )
      : [];
    const notas = Array.isArray(orig.notasIntermedias)
      ? orig.notasIntermedias
      : (Array.isArray(unit?.patient?.notasIntermedias) ? unit.patient.notasIntermedias : []);

    const dischargeRecord = {
      ...orig,
      id: `wait_dis_${orig.id || Date.now()}`,
      _logId: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      _loggedAt: new Date().toISOString(),
      _source: 'waitingList',
      piso: '—',
      sector: '—',
      habitacion: 'Lista de Espera',
      cama: '—',
      bedType: orig.bedTypeRequired || orig.bedType || '—',
      patient: orig.name || orig.patient || unit?.patient?.nombre || 'Paciente',
      rut: orig.rut || unit?.patient?.rut || '',
      age: orig.age || '',
      sex: orig.sexo || orig.sex || '',
      prevision: orig.prevision || '',
      diagnosis: orig.diagnosis || '',
      requestedAt: orig.requestedAt || unit?.patient?.requestedAt || nowIso,
      movimientosIntermedios: closedMovs,
      notasIntermedias: notas,
      originalWaitingRequest: { ...orig, movimientosIntermedios: closedMovs, notasIntermedias: notas },
      dischargeAt: nowIso,
      cleaningAt: nowIso,
      destino: formData.destino || 'No definido',
      establecimientoRed: formData.establecimientoRed || '',
      otroEstablecimientoDetalle: formData.otroEstablecimientoDetalle || '',
      redPrivadaDetalle: formData.redPrivadaDetalle || '',
      observaciones: formData.observaciones || '',
      isWaitingListDischarge: true
    };

    await addFirestoreDoc('discharges', dischargeRecord);

    if (formData.destino === 'Hospitalización domiciliaria' && formData.hodomData) {
      await addFirestoreDoc('hodomRequests', formData.hodomData);
    }

    if (orig.id) {
      await deleteFirestoreDoc('waitingList', orig.id).catch(e => console.warn(e));
    }

    if (unit?.id) {
      await handleReleaseIntermediateUnit(unit.id, {
        destinoRetiro: `Egreso desde Lista de Espera (${formData.destino || 'Sin destino'})`,
        observacionesSalida: formData.observaciones || '',
        registradoPor: currentUser?.name || currentUser?.username || 'Usuario',
        skipWaitingListClear: true
      });
    }

    toast.success(`Egreso de lista de espera registrado para ${dischargeRecord.patient}. Cupo ${unit?.label || ''} liberado con trazabilidad completa.`);
  }, [handleReleaseIntermediateUnit, currentUser]);

  // ── Migración preventiva automática desde appState/waitingList si correspondiera ─
  useEffect(() => {
    if (isSyncEnabled && !isPublicRoute) {
      checkAndMigrateWaitingList();
    }
  }, [isSyncEnabled, isPublicRoute]);

  // ── Adaptador seguro para componentes que llaman a setWaitingList(prev => ...) ──
  const setWaitingList = useCallback(async (updaterOrData) => {
    if (typeof updaterOrData === 'function') {
      const currentList = waitingCol.data;
      const nextList = updaterOrData(currentList);
      if (Array.isArray(nextList)) {
        const nextIds = new Set(nextList.map(p => p?.id));
        const currentIds = new Set(currentList.map(p => p?.id));

        for (const r of currentList) {
          if (r?.id && !nextIds.has(r.id)) {
            await deleteFirestoreDoc('waitingList', r.id).catch(e => console.warn(e));
          }
        }
        for (const a of nextList) {
          if (a && (!a.id || !currentIds.has(a.id))) {
            await addFirestoreDoc('waitingList', a).catch(e => console.warn(e));
          }
        }
        for (const m of nextList) {
          if (m?.id && currentIds.has(m.id)) {
            const prevItem = currentList.find(c => c.id === m.id);
            if (JSON.stringify(prevItem) !== JSON.stringify(m)) {
              await updateFirestoreDoc('waitingList', m.id, m).catch(e => console.warn(e));
            }
          }
        }
        return true;
      }
    }
    return false;
  }, [waitingCol.data]);

  // ── Sanitización y auto-reparación preventiva de camas con IDs corruptos ────────
  // IMPORTANTE: El guard `bedsWritingRef.current` evita que este efecto dispare
  // una escritura con datos obsoletos mientras hay un acueste u otra operación
  // en vuelo. Sin este guard, el revert + sanitize combinados eran la causa
  // de la pérdida masiva de acuestes (bug detectado el 24/09/2026).
  useEffect(() => {
    if (!bedsLoading && bedsData && isSyncEnabled && !isPublicRoute && !bedsWritingRef.current) {
      const { cleaned, hasFixes } = sanitizeBedsStructure(bedsData);
      if (hasFixes) {
        console.log('[App] 🛡️ Sanitizando IDs de cama corruptos en bedsData...');
        setBedsData(cleaned);
      }
    }
  }, [bedsData, bedsLoading, isSyncEnabled, setBedsData, bedsWritingRef, isPublicRoute]);

  // ── COLECCIONES INDEPENDIENTES DE FIRESTORE (Carga por demanda / Lazy Loading) ──
  const isDischargesView = currentView === 'altas_database' || currentView === 'mqi_database' || currentView === 'insights' || currentView === 'general_database';
  const isTransfersView = currentView === 'traslados_database' || currentView === 'insights' || currentView === 'general_database';
  const isBlockLogsView = currentView === 'blocked_beds' || currentView === 'insights';
  const isHodomView = currentView === 'hodom' || currentView === 'dashboard';
  const isProceduresView = currentView === 'interconsultas' || currentView === 'database' || currentView === 'altas_database' || currentView === 'general_database';

  const dischargesCol = useFirestoreCollection('discharges', {
    orderByField: 'dischargeAt',
    realtime: false,
    enabled: isSyncEnabled && isDischargesView
  });
  const transfersCol = useFirestoreCollection('transfers', {
    orderByField: 'fechaTraslado',
    realtime: false,
    enabled: isSyncEnabled && isTransfersView,
    initialData: MOCK_TRANSFERS
  });
  const blockLogsCol = useFirestoreCollection('blockLogs', {
    orderByField: 'blockedAt',
    realtime: false,
    enabled: isSyncEnabled && isBlockLogsView
  });
  const hodomCol = useFirestoreCollection('hodomRequests', {
    orderByField: 'solicitadaAt',
    realtime: false,
    enabled: isSyncEnabled && isHodomView
  });
  const proceduresCol = useFirestoreCollection('procedures', {
    realtime: false,
    enabled: isSyncEnabled && isProceduresView
  });

  // Alias y adaptadores de compatibilidad
  const hodomRequests = hodomCol.data;
  const transferHistory = transfersCol.data;
  const blockLog = blockLogsCol.data;
  const dischargesLog = dischargesCol.data;
  const rawProcedures = proceduresCol.data;
  const procedures = useMemo(() => {
    if (!Array.isArray(rawProcedures)) return [];
    return rawProcedures.toSorted((a, b) => getProcedureTimestamp(b) - getProcedureTimestamp(a));
  }, [rawProcedures]);

  useEffect(() => {
    const t = THEMES.find(t => t.id === theme) || THEMES[0];
    document.body.className = t.cls;
    document.documentElement.dataset.theme = t.id;
    document.documentElement.style.colorScheme = t.dark ? 'dark' : 'light';
    try {
      localStorage.removeItem('gestion-camas-theme');
    } catch {
      // Ignorar errores de almacenamiento local
    }
  }, [theme]);

  const handleSelectTheme = (nextThemeId) => {
    const validTheme = nextThemeId === 'clinical-light' ? 'clinical-light' : DEFAULT_THEME_ID;
    setTheme(validTheme);
    setShowThemeSelector(false);
    try {
      const key = getUserThemeStorageKey(currentUser);
      if (key) {
        localStorage.setItem(key, validTheme);
      }
    } catch {
      // Ignorar errores de almacenamiento local
    }
  };

  // Close theme selector on outside click
  useEffect(() => {
    if (!showThemeSelector) return;
    const handler = (e) => {
      if (themeBtnRef.current && !themeBtnRef.current.contains(e.target)) {
        setShowThemeSelector(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showThemeSelector]);

  const isLoading = bedsLoading || waitingLoading || hodomCol.loading || transfersCol.loading || dischargesCol.loading || blockLogsCol.loading || proceduresCol.loading;

  const handleLogin = (user) => {
    if (user && user.role === 'admin') {
      user.role = 'superadmin';
    }
    // Sanitizar objeto de sesión: jamás guardar el atributo password en localStorage
    const safeUser = { ...(user || {}) };
    delete safeUser.password;
    setCurrentUser(safeUser);
    setTheme(getSavedThemeForUser(safeUser));
    localStorage.setItem('villarrica_session', JSON.stringify(safeUser));
    try {
      localStorage.setItem(ACTIVITY_STORAGE_KEY, String(Date.now()));
    } catch {
      // Ignorar errores de cuota o modo privado en storage
    }
    setCurrentView('dashboard');
    toast.success(`Bienvenido/a, ${safeUser.name}`);
  };

  const handleLogout = async () => {
    await logoutUser();
    setCurrentUser(null);
    setTheme(DEFAULT_THEME_ID);
    localStorage.removeItem('villarrica_session');
    try {
      localStorage.removeItem(ACTIVITY_STORAGE_KEY);
    } catch {
      // Ignorar errores de cuota o modo privado en storage
    }
    setCurrentView('dashboard');
    toast.info('Sesión cerrada');
  };

  // ── CIERRE AUTOMÁTICO TRAS 30 MINUTOS DE INACTIVIDAD GENERAL ─────────────
  const handleInactivityTimeout = useCallback(async () => {
    await logoutUser();
    setCurrentUser(null);
    setTheme(DEFAULT_THEME_ID);
    localStorage.removeItem('villarrica_session');
    try {
      localStorage.removeItem(ACTIVITY_STORAGE_KEY);
    } catch {
      // Ignorar errores de cuota o modo privado en storage
    }
    setCurrentView('dashboard');
    toast.warning('Tu sesión se ha cerrado automáticamente tras 30 minutos de inactividad para resguardar la seguridad clínica.', {
      duration: 10000
    });
  }, []);

  const { showWarning: showInactivityWarning, secondsRemaining, resetActivity } = useInactivityTimeout({
    enabled: !!currentUser && !isPublicRoute,
    onTimeout: handleInactivityTimeout
  });


  // ── CLINICAL HANDLERS ──────────────────────────────────────────────────────

  const handleHodomSubmit = async (reqData) => {
    const newReq = {
      id: `hodom-${Date.now()}`,
      patientName: reqData.patientName,
      rut: reqData.rut || '—',
      edad: reqData.edad || '—',
      sexo: reqData.sexo || '—',
      roomId: reqData.roomId,
      bedId: reqData.bedId,
      diagnostico: reqData.diagnostico || ['No especificado'],
      solicitadaAt: new Date().toISOString(),
      estado: 'pendiente',
      prevision: reqData.prevision || 'FONASA',
      direccion: reqData.direccion || 'No especificada',
      profesionalRequiere: currentUser?.name || 'Profesional',
      fecha: new Date().toLocaleDateString('es-CL'),
      hora: new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }),
      hodomChecks: reqData.hodomChecks || {},
      hodomObservaciones: reqData.hodomObservaciones || ''
    };
    try {
      await hodomCol.addItem(newReq);
      toast.success(`Solicitud HODOM ingresada para ${reqData.patientName}`);
    } catch (err) {
      console.error(err);
      toast.error('Error al guardar solicitud HODOM');
    }
  };

  const handleHodomMarkDone = async (hodomId) => {
    try {
      await hodomCol.updateItem(hodomId, {
        estado: 'aprobado',
        aprobadoAt: new Date().toISOString()
      });
      toast.success('Solicitud HODOM aprobada');
    } catch (err) {
      console.error(err);
      toast.error('Error al aprobar solicitud HODOM');
    }
  };

  const handleHodomMarkDoneByBed = (roomId, bedId) => {
    const req = hodomRequests.find(r => r.roomId === roomId && r.bedId == bedId && r.estado === 'pendiente');
    if (req) {
      handleHodomMarkDone(req.id);
    }

    // Liberar cama → cleaning
    setBedsData(prev => {
      const next = JSON.parse(JSON.stringify(prev));
      for (const f of ['piso4', 'piso3', 'piso2']) {
        if (!next[f]) continue;
        for (const s in next[f]) {
          next[f][s] = next[f][s].map(room => {
            if (room.roomId === roomId) {
              return {
                ...room,
                beds: room.beds.map(bed => {
                  if (bed.id == bedId) {
                    return { ...bed, status: 'cleaning', cleaningAt: new Date().toISOString(), patient: null, diagnosis: null, grdId: null, grdName: null, severity: null, projectedDays: null, assignedAt: null, interconsultas: [] };
                  }
                  return bed;
                })
              };
            }
            return room;
          });
        }
      }
      return next;
    });
    toast.success(`HODOM registrado. Hab. ${roomId} — Cama ${bedId} enviada a aseo.`);
  };

  const handleHodomDelete = async (hodomId) => {
    try {
      await hodomCol.removeItem(hodomId);
      toast.success('Solicitud HODOM eliminada');
    } catch (err) {
      console.error(err);
      toast.error('Error al eliminar solicitud HODOM');
    }
  };

  const handleFinishCleaning = (roomId, bedId) => {
    setBedsData(prev => {
      const next = JSON.parse(JSON.stringify(prev));
      for (const f of ['piso4', 'piso3', 'piso2']) {
        if (!next[f]) continue;
        for (const s in next[f]) {
          next[f][s] = next[f][s].map(room => {
            if (room.roomId === roomId) {
              return { ...room, beds: room.beds.map(bed => bed.id === bedId ? { ...bed, status: 'available', cleaningAt: null, novedades: [], evolutions: [] } : bed) };
            }
            return room;
          });
        }
      }
      return next;
    });
    toast.success(`Aseo finalizado en Hab. ${roomId} — Cama ${bedId}. Cama disponible.`);
  };

  const handleMarkICDone = (roomId, bedId, icId, newState = 'realizada', observaciones = '') => {
    if (roomId === 'Espera') {
      const p = waitingList.find(pt => pt.id === bedId);
      if (p) {
        const nextICs = (p.interconsultas || []).map(ic => ic.id === icId ? { ...ic, estado: newState, observaciones, resueltaAt: new Date().toISOString() } : ic);
        updateFirestoreDoc('waitingList', bedId, { interconsultas: nextICs });
      }
      toast.success(`Interconsulta marcada como ${newState}`);
      return;
    }
    setBedsData(prev => {
      const next = JSON.parse(JSON.stringify(prev));
      for (const f of ['piso4', 'piso3', 'piso2']) {
        if (!next[f]) continue;
        for (const s in next[f]) {
          next[f][s] = next[f][s].map(room => {
            if (room.roomId === roomId) {
              return {
                ...room,
                beds: room.beds.map(bed => {
                  if (bed.id === bedId) {
                    return { ...bed, interconsultas: (bed.interconsultas || []).map(ic => ic.id === icId ? { ...ic, estado: newState, observaciones, resueltaAt: new Date().toISOString() } : ic) };
                  }
                  return bed;
                })
              };
            }
            return room;
          });
        }
      }
      return next;
    });
    toast.success(`Interconsulta marcada como ${newState}`);
  };

  const handleDeleteIC = (roomId, bedId, icId) => {
    if (roomId === 'Espera') {
      const p = waitingList.find(pt => pt.id === bedId);
      if (p) {
        const nextICs = (p.interconsultas || []).filter(ic => ic.id !== icId);
        updateFirestoreDoc('waitingList', bedId, { interconsultas: nextICs });
      }
      toast.success('Interconsulta eliminada');
      return;
    }
    setBedsData(prev => {
      const next = JSON.parse(JSON.stringify(prev));
      for (const f of ['piso4', 'piso3', 'piso2']) {
        if (!next[f]) continue;
        for (const s in next[f]) {
          next[f][s] = next[f][s].map(room => {
            if (room.roomId === roomId) {
              return { ...room, beds: room.beds.map(bed => bed.id === bedId ? { ...bed, interconsultas: (bed.interconsultas || []).filter(ic => ic.id !== icId) } : bed) };
            }
            return room;
          });
        }
      }
      return next;
    });
    toast.success('Interconsulta eliminada');
  };

  const handleEditPatient = (patient) => {
    const p = getPermissions(currentUser);
    if (p.edit_waiting_patient) {
      setEditingPatient(patient);
      setViewingPatient(null);
      setCurrentView('solicitud');
    } else if (p.open_waiting_detail) {
      setViewingPatient(patient);
      setEditingPatient(null);
      setCurrentView('solicitud');
    }
  };

  const handleViewPatient = (patient) => {
    const p = getPermissions(currentUser);
    if (!p.open_waiting_detail) return;
    setViewingPatient(patient);
    setEditingPatient(null);
    setCurrentView('solicitud');
  };

  const handleAddNewPatient = async (newPatient) => {
    const cleanRut = (rut) => (rut || '').replace(/[^0-9kK]/g, '').toLowerCase();
    const newRut = cleanRut(newPatient.rut);

    if (newRut) {
      // Verificar si ya está en lista de espera
      const duplicateInWaiting = waitingList.find(p => cleanRut(p.rut) === newRut);
      if (duplicateInWaiting) {
        toast.error(`⚠️ Paciente ${newPatient.name} (${newPatient.rut}) ya está en lista de espera (Ticket ${duplicateInWaiting.ticket || duplicateInWaiting.id})`);
        return false;
      }

      // Verificar si ya está acostado
      let bedInfo = '';
      let foundInBed = false;
      for (const floor in bedsData) {
        for (const sector in bedsData[floor]) {
          for (const room of bedsData[floor][sector]) {
            for (const bed of room.beds) {
              if (bed.status === 'occupied' && cleanRut(bed.rut) === newRut) {
                bedInfo = `Hab ${room.roomId} — Cama ${bed.id} (Paciente: ${bed.patient})`;
                foundInBed = true;
                break;
              }
            }
            if (foundInBed) break;
          }
          if (foundInBed) break;
        }
        if (foundInBed) break;
      }
      if (foundInBed) {
        toast.error(`⚠️ Paciente ${newPatient.name} (RUT: ${newPatient.rut}) ya se encuentra hospitalizado en ${bedInfo}`);
        return false;
      }
    }

    try {
      const res = await addFirestoreDoc('waitingList', newPatient);
      if (res) {
        toast.success(`Solicitud ingresada correctamente para ${newPatient.name}`);
        return true;
      }
    } catch (err) {
      console.error('Error al agregar paciente a waitingList:', err);
    }
    toast.error('Error al guardar la solicitud en el servidor');
    return false;
  };

  // Pending counts for nav badges
  const pendingHodomCount = hodomRequests.filter(r => r.estado === 'pendiente').length;
  const postDischargeOccupiedCount = postDischargeUnits.filter(u => u.status === 'occupied' && u.patient).length;
  const pendingICCount = (() => {
    let count = 0;
    Object.keys(bedsData).forEach(floor => {
      Object.keys(bedsData[floor]).forEach(sector => {
        bedsData[floor][sector].forEach(room => {
          room.beds.forEach(bed => {
            if (bed.interconsultas) count += bed.interconsultas.filter(ic => ic.estado === 'pendiente').length;
          });
        });
      });
    });
    waitingList.forEach(p => {
      if (p.interconsultas) count += p.interconsultas.filter(ic => ic.estado === 'pendiente').length;
    });
    return count;
  })();
  const cleaningCount = (() => {
    let count = 0;
    Object.keys(bedsData).forEach(floor => {
      Object.keys(bedsData[floor]).forEach(sector => {
        bedsData[floor][sector].forEach(room => {
          room.beds.forEach(bed => { if (bed.status === 'cleaning') count++; });
        });
      });
    });
    return count;
  })();

  // ── PUBLIC ROUTE ───────────────────────────────────────────────────────────
  if (isPublicRoute) {
    return (
      <div className="app-container" style={{ padding: '24px 0', minHeight: '100vh', overflowY: 'auto' }}>
        <Toaster position="top-right" richColors />
        <AppUpdateOverlay updateState={updateState} onApplyNow={applyUpdateNow} />
        <SolicitudForm
          onSubmit={async (newPatient) => {
            try {
              const res = await addFirestoreDoc('waitingList', newPatient);
              return !!res;
            } catch (err) {
              console.error('Error al ingresar paciente remoto en waitingList:', err);
              return false;
            }
          }}
          currentUser={{ name: "Usuario Remoto (Web)", role: "public", username: "public" }}
        />
      </div>
    );
  }

  // ── LOGIN GATE ─────────────────────────────────────────────────────────────
  if (!currentUser) {
    return (
      <>
        <Toaster position="top-right" richColors />
        <AppUpdateOverlay updateState={updateState} onApplyNow={applyUpdateNow} />
        <Login onLogin={handleLogin} />
      </>
    );
  }

  // ── LOADING GATE ───────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', flexDirection: 'column', gap: '16px' }}>
        <AppUpdateOverlay updateState={updateState} onApplyNow={applyUpdateNow} />
        <div className="spinner" style={{ width: '40px', height: '40px', border: '4px solid var(--border-subtle)', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
        <p style={{ color: 'var(--text-secondary)' }}>Sincronizando datos en tiempo real...</p>
        <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  // ── ROLE PERMISSIONS (Centralizado desde src/utils/permissions.js) ────────
  const perms = getPermissions(currentUser);
  const navPermissions = buildNavPermissions(currentUser);
  const canOpenSolicitudView =
    navPermissions.canSolicitud ||
    Boolean(viewingPatient && perms.open_waiting_detail) ||
    Boolean(editingPatient && perms.edit_waiting_patient);

  return (
    <div className="app-container">
      <Toaster position="top-right" richColors />
      <AppUpdateOverlay updateState={updateState} onApplyNow={applyUpdateNow} />
      {showInactivityWarning && (
        <InactivityModal
          secondsRemaining={secondsRemaining}
          onKeepAlive={resetActivity}
          onLogout={handleLogout}
        />
      )}
      {/* Universal Header */}
      <header className="glass-panel hide-on-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px' }}>
        <div className="header-title" style={{ cursor: 'pointer' }} onClick={() => setCurrentView('dashboard')}>
          <Activity className="icon-logo" size={28} />
          <h1 className="text-gradient">Gestión Camas</h1>
        </div>

        {/* Horizontal Navigation Menu */}
        <Navbar
          currentView={currentView}
          onNavigate={setCurrentView}
          navPermissions={navPermissions}
          badges={{ interconsultas: pendingICCount, hodom: pendingHodomCount, aseo: cleaningCount, postDischarge: postDischargeOccupiedCount }}
          onSolicitudNew={() => { setEditingPatient(null); setViewingPatient(null); setCurrentView('solicitud'); }}
        />

        {/* Global Search Bar (Only in Dashboard) */}
        {currentView === 'dashboard' && (
          <div className="search-container" style={{ margin: '0', flexShrink: 0, width: '250px' }}>
            <Search size={16} color="var(--text-secondary)" aria-hidden="true" />
            <input
              type="text"
              className="search-input"
              placeholder="Buscar paciente o cama..."
              aria-label="Buscar paciente o cama"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        )}

        <div className="user-profile">
          {/* User info */}
          <div className="avatar" aria-hidden="true">
            <User size={20} />
          </div>
          <div className="user-info" style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 700 }}>{currentUser.name}</span>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>{currentUser.roleName}</span>
          </div>

          <div style={{ display: 'flex', gap: '8px', marginLeft: '8px' }}>
            <button
              type="button"
              className="glass-button"
              style={{ padding: '8px' }}
              onClick={() => setShowChangePassword(true)}
              title="Modificar Contraseña"
              aria-label="Modificar contraseña"
            >
              <KeyRound size={18} aria-hidden="true" />
            </button>
            <div ref={themeBtnRef} style={{ position: 'relative' }}>
              <button
                type="button"
                id="theme-selector-btn"
                className="glass-button"
                style={{ padding: '8px' }}
                onClick={() => setShowThemeSelector(v => !v)}
                title="Seleccionar tema"
                aria-label="Seleccionar tema de la interfaz"
                aria-expanded={showThemeSelector}
                aria-haspopup="true"
              >
                <Palette size={18} aria-hidden="true" />
              </button>

              {showThemeSelector && (
                <div className="theme-selector-dropdown" role="menu" aria-label="Seleccionar tema oficial">
                  <div className="theme-selector-title">Apariencia del Sistema</div>
                  <div className="theme-selector-featured-grid">
                    {THEMES.map(t => (
                      <button
                        key={t.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={theme === t.id}
                        id={`theme-btn-${t.id}`}
                        className={`theme-swatch-btn theme-swatch-featured ${theme === t.id ? 'active' : ''}`}
                        onClick={() => handleSelectTheme(t.id)}
                      >
                        <div className="theme-swatch-featured-top">
                          <div className="theme-swatch-colors">
                            {t.dots.map((c, i) => (
                              <span key={i} className="theme-swatch-dot" style={{ background: c }} />
                            ))}
                          </div>
                          <span className="theme-featured-tag">{theme === t.id ? 'Activo' : (t.dark ? 'Noche' : 'Día')}</span>
                        </div>
                        <span className="theme-swatch-name">{t.label}</span>
                        <span className="theme-swatch-desc">{t.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              className="glass-button"
              style={{ padding: '8px' }}
              onClick={handleLogout}
              title="Cerrar Sesión"
              aria-label="Cerrar sesión"
            >
              <LogOut size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main View Router */}
      {currentView === 'dashboard' && (
        <Dashboard
          searchQuery={searchQuery}
          bedsData={bedsData}
          setBedsData={setBedsData}
          waitingList={waitingList}
          setWaitingList={setWaitingList}
          procedures={procedures}
          onAddProcedure={async (item) => {
            const saved = await addFirestoreDoc('procedures', item);
            proceduresCol.setData(prev => [saved, ...(prev || [])]);
            return saved;
          }}
          onUpdateProcedure={async (id, updates) => {
            await updateFirestoreDoc('procedures', id, updates);
            proceduresCol.setData(prev => (prev || []).map(p => String(p.id) === String(id) ? { ...p, ...updates } : p));
            return true;
          }}
          onDeleteProcedure={async (id) => {
            await deleteFirestoreDoc('procedures', id);
            proceduresCol.setData(prev => (prev || []).filter(p => String(p.id) !== String(id)));
            return true;
          }}
          onHodomSubmit={handleHodomSubmit}
          onMarkHodomDoneByBed={handleHodomMarkDoneByBed}
          onEditPatient={handleEditPatient}
          onViewPatient={handleViewPatient}
          onAddTransfers={(items) => bulkAddFirestoreDocs('transfers', items)}
          onAddDischarge={(item) => addFirestoreDoc('discharges', item)}
          onUpdateDischarge={(id, updates) => updateFirestoreDoc('discharges', id, updates)}
          onDeleteDischarge={(id) => deleteFirestoreDoc('discharges', id)}
          dischargesLog={dischargesLog || []}
          onAddBlockLog={(item) => addFirestoreDoc('blockLogs', item)}
          onUpdateBlockLog={(id, updates) => updateFirestoreDoc('blockLogs', id, updates)}
          blockLog={blockLog || []}
          setBlockLog={() => {}}
          user={currentUser}
          onRequestWaitingIC={(patient) => setRequestingWaitingIC(patient)}
          postDischargeUnits={postDischargeUnits}
          onMoveWaitingIntermediate={handleMoveWaitingIntermediate}
          onMoveInpatientIntermediate={handleMoveInpatientIntermediate}
          onSyncIntermediateBedRef={handleSyncIntermediateBedRef}
          onReleaseIntermediateUnit={handleReleaseIntermediateUnit}
          onAddIntermediateNote={handleAddIntermediateNote}
          onDeleteIntermediateNote={handleDeleteIntermediateNote}
          pendingExternalAssignment={pendingExternalAssignment}
          onClearExternalAssignment={() => setPendingExternalAssignment(null)}
        />
      )}
      {currentView === 'solicitud' && canOpenSolicitudView && (
        <SolicitudForm
          onSubmit={handleAddNewPatient}
          editingPatient={perms.edit_waiting_patient ? editingPatient : null}
          viewingPatient={perms.edit_waiting_patient ? viewingPatient : (viewingPatient || editingPatient)}
          currentUser={currentUser}
          onRequestIC={perms.request_ic_waiting ? () => setRequestingWaitingIC(editingPatient || viewingPatient) : null}
          onUpdatePatient={async (updated) => {
            if (!perms.edit_waiting_patient) return false;
            try {
              const res = await updateFirestoreDoc('waitingList', updated.id, updated);
              if (res) {
                setEditingPatient(null);
                setViewingPatient(null);
                setCurrentView('dashboard');
                return true;
              }
            } catch (err) {
              console.error('Error actualizando paciente en waitingList:', err);
            }
            return false;
          }}
          onClose={() => {
            setEditingPatient(null);
            setViewingPatient(null);
            setCurrentView('dashboard');
          }}
          onSwitchToEdit={perms.edit_waiting_patient ? () => {
            setEditingPatient(viewingPatient);
            setViewingPatient(null);
          } : null}
        />
      )}
      {requestingWaitingIC && perms.request_ic_waiting && (
        <InterconsultaModal
          bed={{
            patient: requestingWaitingIC.name || requestingWaitingIC.nombre,
            rut: requestingWaitingIC.rut,
            age: requestingWaitingIC.age || requestingWaitingIC.edad,
            roomId: 'Espera',
            id: requestingWaitingIC.id,
            diagnosis: requestingWaitingIC.diagnosis || requestingWaitingIC.dxPrincipal
          }}
          currentUser={currentUser}
          onConfirm={async (formData) => {
            const patient = waitingList.find(p => p.id === requestingWaitingIC.id);
            const currentICs = patient?.interconsultas || [];
            const nextICs = [...currentICs, formData];
            await updateFirestoreDoc('waitingList', requestingWaitingIC.id, { interconsultas: nextICs });
            if (editingPatient && editingPatient.id === requestingWaitingIC.id) {
              setEditingPatient(prev => ({ ...prev, interconsultas: nextICs }));
            }
            if (viewingPatient && viewingPatient.id === requestingWaitingIC.id) {
              setViewingPatient(prev => ({ ...prev, interconsultas: nextICs }));
            }
            setRequestingWaitingIC(null);
            toast.success(`Interconsulta a ${formData.especialidadDestino} solicitada para paciente en espera`);
          }}
          onClose={() => setRequestingWaitingIC(null)}
        />
      )}
      {currentView === 'hodom' && navPermissions.canHodom && (
        <HodomPanel
          hodomRequests={hodomRequests}
          onMarkDone={handleHodomMarkDone}
          onDelete={handleHodomDelete}
          userRole={currentUser.role}
        />
      )}
      {currentView === 'post_discharge' && navPermissions.canPostDischarge && (
        <PostDischargePanel
          units={postDischargeUnits}
          bedsData={bedsData}
          waitingList={waitingList}
          onAddNote={handleAddIntermediateNote}
          onDeleteNote={handleDeleteIntermediateNote}
          onMoveUnit={handleMovePostDischargeUnit}
          onReturnToUrgencia={handleReleaseIntermediateUnit}
          onReturnToBed={handleReleaseIntermediateUnit}
          onRequestAssignDeisBed={handleRequestAssignDeisBedFromPanel}
          onConfirmEgresoWaiting={handleConfirmEgresoWaitingFromPanel}
          onConfirmAltaInpatient={handleConfirmAltaInpatientFromPanel}
          user={currentUser}
        />
      )}
      {currentView === 'interconsultas' && navPermissions.canIC && (
        <InterconsultasPanel
          bedsData={bedsData}
          waitingList={waitingList}
          onMarkICDone={handleMarkICDone}
          onDeleteIC={handleDeleteIC}
          userRole={currentUser.role}
        />
      )}
      {currentView === 'aseo' && navPermissions.canAseo && (
        <AseoPanel
          bedsData={bedsData}
          onFinishCleaning={handleFinishCleaning}
          userRole={currentUser.role}
        />
      )}
      {currentView === 'usuarios' && navPermissions.canUsuarios && (
        <UserManagement
          currentUser={currentUser}
          onCurrentUserUpdated={(updatedUser) => {
            setCurrentUser(updatedUser);
            localStorage.setItem('villarrica_session', JSON.stringify(updatedUser));
          }}
        />
      )}
      {currentView === 'infraestructura' && navPermissions.canInfra && (
        <InfrastructureManagement bedsData={bedsData} setBedsData={setBedsData} />
      )}
      {currentView === 'insights' && navPermissions.canInsights && (
        <InsightsDashboard
          bedsData={bedsData}
          waitingList={waitingList}
          transferHistory={transferHistory}
          blockLog={blockLog}
          dischargesLog={dischargesLog}
        />
      )}
      {currentView === 'general_status' && navPermissions.canGeneralStatus && (
        <GeneralBedStatusPanel bedsData={bedsData} />
      )}
      {currentView === 'database' && navPermissions.canDbTurnos && (
        <DatabasePanel
          bedsData={bedsData}
          procedures={procedures}
          blockLog={blockLog || []}
          onUpdateBlockLog={(id, updates) => updateFirestoreDoc('blockLogs', id, updates)}
          userRole={currentUser?.role}
        />
      )}
      {currentView === 'altas_database' && navPermissions.canDbAltas && (
        <DischargesDatabasePanel
          discharges={dischargesLog}
          procedures={procedures}
          onUpdateDischarge={(id, updates) => updateFirestoreDoc('discharges', id, updates)}
          onDeleteDischarge={(id) => deleteFirestoreDoc('discharges', id)}
          onAddDischarge={(item) => addFirestoreDoc('discharges', item)}
          bedsData={bedsData}
          setBedsData={setBedsData}
          setWaitingList={setWaitingList}
          userRole={currentUser.role}
        />
      )}
      {currentView === 'mqi_database' && navPermissions.canDbMqi && (
        <MqiDatabasePanel
          discharges={dischargesLog}
          bedsData={bedsData}
          userRole={currentUser.role}
        />
      )}
      {currentView === 'traslados_database' && navPermissions.canDbTraslados && (
        <TransfersDatabasePanel transferHistory={transferHistory || []} userRole={currentUser.role} />
      )}
      {currentView === 'general_database' && navPermissions.canDbGeneral && (
        <GeneralDatabasePanel
          dischargesLog={dischargesLog || []}
          transferHistory={transferHistory || []}
          bedsData={bedsData}
          waitingList={waitingList || []}
          procedures={procedures || []}
        />
      )}
      {currentView === 'blocked_beds' && navPermissions.canBlockedReport && (
        <BlockedBedsReportPanel
          blockLog={blockLog || []}
          setBlockLog={(updater) => {
            if (typeof updater === 'function') {
              const updatedList = updater(blockLog);
              // Si se actualizó un elemento individual:
              const changed = updatedList.find((item, idx) => JSON.stringify(item) !== JSON.stringify(blockLog[idx]));
              if (changed && changed.id) {
                updateFirestoreDoc('blockLogs', changed.id, changed).catch(e => console.error(e));
              }
            }
          }}
          userRole={currentUser.role}
        />
      )}
      {currentView === 'post_discharge_report' && navPermissions.canPostDischargeReport && (
        <PostDischargeReportPanel postDischargeUnits={postDischargeUnits} userRole={currentUser.role} />
      )}
      {currentView === 'manual_flujo' && (
        <ManualAndFlowPanel currentUser={currentUser} />
      )}

      {/* Modal de cambio de contraseña */}
      {showChangePassword && (
        <ChangePasswordModal
          currentUser={currentUser}
          onClose={() => setShowChangePassword(false)}
        />
      )}

      {/* Global Footer */}
      <footer className="hide-on-print" style={{
        textAlign: 'center',
        padding: '32px 16px 24px',
        color: 'var(--text-secondary)',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
        marginTop: 'auto'
      }}>
        <div style={{ fontWeight: 600, fontSize: '0.9rem', opacity: 0.9 }}>
          © 2026 Departamento de Control de Gestión • Hospital Villarrica
        </div>
        <div style={{ fontSize: '0.75rem', fontWeight: 700, letterSpacing: '1.5px', opacity: 0.6 }}>
          BY GPS · v{currentVersion}
        </div>
      </footer>
    </div>
  );
}

export default App;
