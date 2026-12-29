import { useState, useEffect, useRef, useCallback } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';

const CURRENT_VERSION = import.meta.env.VITE_APP_VERSION || 'dev';
const IS_DEV = Boolean(import.meta.env.DEV);

const CHECK_INTERVAL_MS = 60_000;
const FOCUS_THROTTLE_MS = 12_000;
const AUTO_RELOAD_SECONDS = 10;
const RELOAD_GUARD_KEY = 'gc_update_reload_guard';
const RELOAD_GUARD_WINDOW_MS = 60_000;

function readReloadGuard() {
  try {
    const raw = sessionStorage.getItem(RELOAD_GUARD_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeReloadGuard(version) {
  try {
    sessionStorage.setItem(
      RELOAD_GUARD_KEY,
      JSON.stringify({ version, at: Date.now() })
    );
  } catch {
    // Ignorar en navegadores sin sessionStorage disponible
  }
}

async function clearClientCaches() {
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // Ignorar errores de Cache Storage
  }

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((reg) => reg.unregister()));
    }
  } catch {
    // Ignorar errores de Service Worker
  }
}

/**
 * Detección automática de nuevas versiones en producción (Live Version Check +
 * Cache-Busting + Aviso de Actualización en Curso).
 *
 * - Consulta /version.json sin caché periódicamente, al recuperar foco/pestaña y al reconectar.
 * - Escucha opcionalmente appState/systemStatus en Firestore para avisos instantáneos
 *   durante ventanas de actualización en curso.
 * - Protege contra bucles infinitos de recarga mediante guardia en sessionStorage.
 */
export function useAppVersionCheck({ isAuthenticated = false } = {}) {
  const [updateState, setUpdateState] = useState({
    mode: 'idle', // 'idle' | 'maintenance' | 'update_available' | 'reloading' | 'manual_required'
    currentVersion: CURRENT_VERSION,
    remoteVersion: null,
    message: null,
    secondsLeft: AUTO_RELOAD_SECONDS,
  });

  const lastCheckAtRef = useRef(0);
  const modeRef = useRef('idle');
  const remoteVersionRef = useRef(null);

  useEffect(() => {
    modeRef.current = updateState.mode;
    remoteVersionRef.current = updateState.remoteVersion;
  }, [updateState.mode, updateState.remoteVersion]);

  // Limpiar parámetro temporal de cache-busting (?_v=...) al iniciar la nueva versión
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('_v')) {
        url.searchParams.delete('_v');
        const cleanUrl = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState(window.history.state, '', cleanUrl);
      }
    } catch {
      // Ignorar si URL API no puede parsear
    }
  }, []);

  const applyUpdateNow = useCallback(async (explicitVersion = null) => {
    const targetVersion = explicitVersion || remoteVersionRef.current || String(Date.now());
    setUpdateState((prev) => ({
      ...prev,
      mode: 'reloading',
      remoteVersion: targetVersion,
      secondsLeft: 0,
    }));

    writeReloadGuard(targetVersion);
    await clearClientCaches();

    try {
      const url = new URL(window.location.href);
      url.searchParams.set('_v', targetVersion);
      window.location.replace(url.toString());
    } catch {
      window.location.reload();
    }
  }, []);

  const triggerVersionDetected = useCallback((remoteVersion, customMessage = null) => {
    if (!remoteVersion || remoteVersion === CURRENT_VERSION) return;

    const guard = readReloadGuard();
    const recentlyRetriedSameVersion =
      guard &&
      guard.version === remoteVersion &&
      Date.now() - Number(guard.at || 0) < RELOAD_GUARD_WINDOW_MS;

    if (recentlyRetriedSameVersion) {
      setUpdateState({
        mode: 'manual_required',
        currentVersion: CURRENT_VERSION,
        remoteVersion,
        message: customMessage,
        secondsLeft: 0,
      });
      return;
    }

    setUpdateState((prev) => {
      if (prev.mode === 'reloading') return prev;
      if (prev.mode === 'update_available' && prev.remoteVersion === remoteVersion) {
        return prev;
      }
      return {
        mode: 'update_available',
        currentVersion: CURRENT_VERSION,
        remoteVersion,
        message: customMessage,
        secondsLeft: AUTO_RELOAD_SECONDS,
      };
    });
  }, []);

  const checkRemoteVersion = useCallback(
    async (force = false) => {
      if (IS_DEV) return;
      if (modeRef.current === 'reloading') return;

      const now = Date.now();
      if (!force && now - lastCheckAtRef.current < FOCUS_THROTTLE_MS) {
        return;
      }
      lastCheckAtRef.current = now;

      try {
        const res = await fetch(`/version.json?t=${now}`, {
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache',
          },
        });
        if (!res.ok) return;

        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) return;

        const data = await res.json();
        if (data?.version && data.version !== CURRENT_VERSION) {
          triggerVersionDetected(data.version, data.message || null);
        }
      } catch {
        // Red caída o solicitud cancelada: se reintentará en el siguiente ciclo
      }
    },
    [triggerVersionDetected]
  );

  // Sondeo HTTP de /version.json + foco + visibilidad + reconexión + error de chunk Vite
  useEffect(() => {
    if (IS_DEV) return undefined;

    const initialTimer = window.setTimeout(() => {
      checkRemoteVersion(true);
    }, 2500);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkRemoteVersion(false);
      }
    }, CHECK_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkRemoteVersion(false);
      }
    };

    const handleFocus = () => {
      checkRemoteVersion(false);
    };

    const handleOnline = () => {
      checkRemoteVersion(true);
    };

    const handlePreloadError = (event) => {
      event?.preventDefault?.();
      checkRemoteVersion(true);
      setUpdateState((prev) => {
        if (prev.mode === 'reloading') return prev;
        return {
          mode: 'update_available',
          currentVersion: CURRENT_VERSION,
          remoteVersion: prev.remoteVersion || `actualizacion-${Date.now()}`,
          message: 'Se detectó una nueva versión publicada en el servidor.',
          secondsLeft: 5,
        };
      });
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    window.addEventListener('vite:preloadError', handlePreloadError);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('vite:preloadError', handlePreloadError);
    };
  }, [checkRemoteVersion]);

  // Canal en tiempo real opcional vía Firestore (appState/systemStatus) para aviso inmediato
  // durante ventanas de despliegue/mantenimiento en usuarios autenticados
  useEffect(() => {
    if (IS_DEV || !isAuthenticated) return undefined;

    const statusRef = doc(db, 'appState', 'systemStatus');
    const unsubscribe = onSnapshot(
      statusRef,
      (snap) => {
        if (!snap.exists()) return;
        const payload = snap.data()?.data || snap.data() || {};

        if (payload.updating === true) {
          setUpdateState((prev) => ({
            ...prev,
            mode: 'maintenance',
            remoteVersion: payload.targetVersion || prev.remoteVersion,
            message:
              payload.message ||
              'Estamos aplicando una actualización institucional en Gestión de Camas. El acceso se habilitará automáticamente al finalizar.',
            secondsLeft: AUTO_RELOAD_SECONDS,
          }));
          return;
        }

        const publishedVersion = payload.version || payload.minVersion || null;
        if (publishedVersion && publishedVersion !== CURRENT_VERSION) {
          triggerVersionDetected(publishedVersion, payload.message || null);
          return;
        }

        if (modeRef.current === 'maintenance') {
          checkRemoteVersion(true);
          setUpdateState((prev) => ({
            ...prev,
            mode: 'idle',
            message: null,
          }));
        }
      },
      () => {
        // Silencioso: si falla la lectura, el sondeo de /version.json mantiene cobertura total
      }
    );

    return () => unsubscribe();
  }, [isAuthenticated, triggerVersionDetected, checkRemoteVersion]);

  // Cuenta regresiva automática cuando se detecta una nueva versión
  useEffect(() => {
    if (updateState.mode !== 'update_available') return undefined;

    const timerId = window.setInterval(() => {
      setUpdateState((prev) => {
        if (prev.mode !== 'update_available') return prev;
        if (prev.secondsLeft <= 1) {
          window.setTimeout(() => {
            applyUpdateNow(prev.remoteVersion);
          }, 0);
          return { ...prev, secondsLeft: 0 };
        }
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [updateState.mode, applyUpdateNow]);

  return {
    updateState,
    applyUpdateNow,
    currentVersion: CURRENT_VERSION,
  };
}
