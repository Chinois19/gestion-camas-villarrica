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
import GeneralBedStatusPanel from './components/GeneralBedStatusPanel';
import GeneralDatabasePanel from './components/GeneralDatabasePanel';
import Navbar from './components/Navbar';
import { useBedsCollection } from './hooks/useBedsCollection';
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
import { checkAndMigrateWaitingList } from './utils/waitingListMigration';
import { auth, db } from './firebase';
import { doc, getDoc } from 'firebase/firestore';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import InactivityModal from './components/InactivityModal';
import { useInactivityTimeout, ACTIVITY_STORAGE_KEY } from './hooks/useInactivityTimeout';

// Pre-fill some realistic interconsultas in the DUMMY_DATA to make the initial view visually rich
const initialBedsData = JSON.parse(JSON.stringify(DUMMY_DATA));

// All available themes
const THEMES = [
  { id: 'dark', label: 'Dark', cls: 'theme-dark', dots: ['#00d4ff', '#8b5cf6', '#080a10'], dark: true },
  { id: 'light', label: 'Light', cls: 'theme-light', dots: ['#005f8a', '#7c3aed', '#b8cfe8'], dark: false },
  { id: 'emerald', label: 'Zafiro', cls: 'theme-emerald', dots: ['#2563eb', '#6366f1', '#eff6ff'], dark: false },
  { id: 'crimson', label: 'Crimson', cls: 'theme-crimson', dots: ['#ef4444', '#c084fc', '#100608'], dark: true },
  { id: 'forest', label: 'Forest', cls: 'theme-forest', dots: ['#22c55e', '#a78bfa', '#051008'], dark: true },
  { id: 'sunset', label: 'Sunset', cls: 'theme-sunset', dots: ['#f97316', '#a78bfa', '#100800'], dark: true },
  { id: 'midnight', label: 'Midnight', cls: 'theme-midnight', dots: ['#818cf8', '#c084fc', '#010510'], dark: true },
  { id: 'slate', label: 'Slate', cls: 'theme-slate', dots: ['#475569', '#7c3aed', '#e2e8f0'], dark: false },
];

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
  const [searchQuery, setSearchQuery] = useState('');
  const [theme, setTheme] = useState(() => localStorage.getItem('gestion-camas-theme') || 'dark');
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
    return [...rawProcedures].sort((a, b) => getProcedureTimestamp(b) - getProcedureTimestamp(a));
  }, [rawProcedures]);

  useEffect(() => {
    const t = THEMES.find(t => t.id === theme) || THEMES[0];
    document.body.className = t.cls;
    localStorage.setItem('gestion-camas-theme', theme);
  }, [theme]);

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
    setEditingPatient(patient);
    setViewingPatient(null);
    setCurrentView('solicitud');
  };

  const handleViewPatient = (patient) => {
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
        <Login onLogin={handleLogin} />
      </>
    );
  }

  // ── LOADING GATE ───────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', flexDirection: 'column', gap: '16px' }}>
        <div className="spinner" style={{ width: '40px', height: '40px', border: '4px solid rgba(255,255,255,0.1)', borderTopColor: '#3b82f6', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
        <p style={{ color: 'var(--text-secondary)' }}>Sincronizando datos en tiempo real...</p>
        <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  // ── ROLE PERMISSIONS ───────────────────────────────────────────────────────
  const isSuperAdmin = currentUser.role === 'superadmin' || currentUser.role === 'administrador' || currentUser.role === 'admin';
  const isGestor = currentUser.role === 'gestor_camas' || currentUser.role === 'gestora_servicio';
  const isMedico = currentUser.role === 'medico_general';
  const isAseo = currentUser.role === 'personal_aseo';
  const isVisor = currentUser.role === 'visor';
  const isHodom = currentUser.role === 'medico_hodom';
  const isGestoraServicio = currentUser.role === 'gestora_servicio';

  const canViewAll = isSuperAdmin || isVisor;

  // Navbar permissions by role
  const navPermissions = {
    canDashboard: canViewAll || isMedico || isGestor || isAseo || isGestoraServicio,
    canInsights: canViewAll || isGestor || isMedico || isGestoraServicio,
    canDatabase: true, // Accesible y descargable para todos los perfiles clínicos e institucionales
    canIC: canViewAll || isMedico || isGestor,
    canAseo: canViewAll || isAseo || isGestor || isGestoraServicio,
    canHodom: canViewAll || isHodom || isGestor,
    canSolicitud: isSuperAdmin || isGestor || isHodom,
    canUsuarios: isSuperAdmin,
    canInfra: isSuperAdmin,
    canBlockedReport: isSuperAdmin || isGestor || isVisor,
  };

  return (
    <div className="app-container">
      <Toaster position="top-right" richColors />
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
          badges={{ interconsultas: pendingICCount, hodom: pendingHodomCount, aseo: cleaningCount }}
          onSolicitudNew={() => { setEditingPatient(null); setViewingPatient(null); setCurrentView('solicitud'); }}
        />

        {/* Global Search Bar (Only in Dashboard) */}
        {currentView === 'dashboard' && (
          <div className="search-container" style={{ margin: '0', flexShrink: 0, width: '250px' }}>
            <Search size={16} color="var(--text-secondary)" />
            <input
              type="text"
              className="search-input"
              placeholder="Buscar paciente o cama..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        )}

        <div className="user-profile">
          {/* User info */}
          <div className="avatar">
            <User size={20} />
          </div>
          <div className="user-info" style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 700 }}>{currentUser.name}</span>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>{currentUser.roleName}</span>
          </div>

          <div style={{ display: 'flex', gap: '8px', marginLeft: '8px' }}>
            <button
              className="glass-button"
              style={{ padding: '8px' }}
              onClick={() => setShowChangePassword(true)}
              title="Modificar Contraseña"
            >
              <KeyRound size={18} />
            </button>
            <div ref={themeBtnRef} style={{ position: 'relative' }}>
              <button
                id="theme-selector-btn"
                className="glass-button"
                style={{ padding: '8px' }}
                onClick={() => setShowThemeSelector(v => !v)}
                title="Seleccionar tema"
              >
                <Palette size={18} />
              </button>

              {showThemeSelector && (
                <div className="theme-selector-dropdown">
                  <div className="theme-selector-title">🎨 Tema de la Interfaz</div>

                  <div className="theme-selector-group-label">☀️ Claros</div>
                  <div className="theme-selector-grid">
                    {THEMES.filter(t => !t.dark).map(t => (
                      <button
                        key={t.id}
                        id={`theme-btn-${t.id}`}
                        className={`theme-swatch-btn ${theme === t.id ? 'active' : ''}`}
                        onClick={() => { setTheme(t.id); setShowThemeSelector(false); }}
                      >
                        <div className="theme-swatch-colors">
                          {t.dots.map((c, i) => (
                            <span key={i} className="theme-swatch-dot" style={{ background: c }} />
                          ))}
                        </div>
                        <span className="theme-swatch-name">{t.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="theme-selector-group-label">🌙 Oscuros</div>
                  <div className="theme-selector-grid">
                    {THEMES.filter(t => t.dark).map(t => (
                      <button
                        key={t.id}
                        id={`theme-btn-${t.id}`}
                        className={`theme-swatch-btn ${theme === t.id ? 'active' : ''}`}
                        onClick={() => { setTheme(t.id); setShowThemeSelector(false); }}
                      >
                        <div className="theme-swatch-colors">
                          {t.dots.map((c, i) => (
                            <span key={i} className="theme-swatch-dot" style={{ background: c }} />
                          ))}
                        </div>
                        <span className="theme-swatch-name">{t.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <button
              className="glass-button"
              style={{ padding: '8px' }}
              onClick={handleLogout}
              title="Cerrar Sesión"
            >
              <LogOut size={18} />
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
        />
      )}
      {currentView === 'solicitud' && (
        <SolicitudForm
          onSubmit={handleAddNewPatient}
          editingPatient={editingPatient}
          viewingPatient={viewingPatient}
          currentUser={currentUser}
          onRequestIC={() => setRequestingWaitingIC(editingPatient || viewingPatient)}
          onUpdatePatient={async (updated) => {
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
          onSwitchToEdit={() => {
            setEditingPatient(viewingPatient);
            setViewingPatient(null);
          }}
        />
      )}
      {requestingWaitingIC && (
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
      {currentView === 'hodom' && (
        <HodomPanel
          hodomRequests={hodomRequests}
          onMarkDone={handleHodomMarkDone}
          onDelete={handleHodomDelete}
          userRole={currentUser.role}
        />
      )}
      {currentView === 'interconsultas' && (
        <InterconsultasPanel
          bedsData={bedsData}
          waitingList={waitingList}
          onMarkICDone={handleMarkICDone}
          onDeleteIC={handleDeleteIC}
          userRole={currentUser.role}
        />
      )}
      {currentView === 'aseo' && (
        <AseoPanel
          bedsData={bedsData}
          onFinishCleaning={handleFinishCleaning}
          userRole={currentUser.role}
        />
      )}
      {currentView === 'usuarios' && isSuperAdmin && (
        <UserManagement
          currentUser={currentUser}
          onCurrentUserUpdated={(updatedUser) => {
            setCurrentUser(updatedUser);
            localStorage.setItem('villarrica_session', JSON.stringify(updatedUser));
          }}
        />
      )}
      {currentView === 'infraestructura' && isSuperAdmin && (
        <InfrastructureManagement bedsData={bedsData} setBedsData={setBedsData} />
      )}
      {currentView === 'insights' && (
        <InsightsDashboard
          bedsData={bedsData}
          waitingList={waitingList}
          transferHistory={transferHistory}
          blockLog={blockLog}
          dischargesLog={dischargesLog}
        />
      )}
      {currentView === 'general_status' && (
        <GeneralBedStatusPanel bedsData={bedsData} />
      )}
      {currentView === 'database' && (
        <DatabasePanel
          bedsData={bedsData}
          procedures={procedures}
          blockLog={blockLog || []}
          onUpdateBlockLog={(id, updates) => updateFirestoreDoc('blockLogs', id, updates)}
          userRole={currentUser?.role}
        />
      )}
      {currentView === 'altas_database' && (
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
      {currentView === 'mqi_database' && (
        <MqiDatabasePanel
          discharges={dischargesLog}
          bedsData={bedsData}
          userRole={currentUser.role}
        />
      )}
      {currentView === 'traslados_database' && (
        <TransfersDatabasePanel transferHistory={transferHistory || []} />
      )}
      {currentView === 'general_database' && (
        <GeneralDatabasePanel
          dischargesLog={dischargesLog || []}
          transferHistory={transferHistory || []}
          bedsData={bedsData}
          waitingList={waitingList || []}
          procedures={procedures || []}
        />
      )}
      {currentView === 'blocked_beds' && (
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
          BY GPS
        </div>
      </footer>
    </div>
  );
}

export default App;
