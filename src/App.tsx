import {useCallback, useEffect, useRef, useState} from 'react';
import {Menu, RefreshCw} from 'lucide-react';
import type {
  AppState,
  CartItem,
  PaymentMethod,
  Product,
  ReceiptData,
  RepairOrder,
  RepairStatus,
  SaleRecord,
  SectionId,
} from './types';
import {
  downloadJSONBackup,
  getLocalDateStr,
  getLocalDateTimeStr,
  roundCurrency,
} from './utils/format';
import {sanitizeProductImageValue} from './utils/productImage';
import type {User} from 'firebase/auth';
import {
  Sidebar,
  TECH_LOGO_PATH,
  type SessionMode,
  type SyncState,
} from './components/Sidebar';
import {AccountFloatingMenu} from './components/AccountFloatingMenu';
import {LegalPage, type LegalDocType} from './components/LegalPage';
import {Logo3DBackground} from './components/Logo3DBackground';
import {
  WelcomeAuthModal,
  type WelcomeScreenStep,
} from './components/WelcomeAuthModal';
import {CloudConflictModal} from './components/DriveModals';
import {
  auth,
  googleSignIn,
  initFirebaseAuth,
  logoutGoogle,
  resetFirestoreCache,
} from './utils/firebaseClient';
import {
  clearCatalogSyncCache,
  ensurePublicCatalogDoc,
  ensureUserProfile,
  fetchUserCloudData,
  subscribeUserCloudData,
  syncCloudDatasetDiff,
  syncFullPublicCatalog,
  type CloudDataset,
} from './utils/firestoreDb';
import {DashboardSection} from './components/DashboardSection';
import {ScannerSection} from './components/ScannerSection';
import {RepairsSection} from './components/RepairsSection';
import {InventorySection} from './components/InventorySection';
import {PosSection} from './components/PosSection';
import {BalanceSection} from './components/BalanceSection';
import {HistorySection} from './components/HistorySection';
import {CatalogSection} from './components/CatalogSection';
import {PublicCatalogPage} from './components/PublicCatalogPage';
import {getCatalogRouteFromLocation} from './utils/catalogPrint';
import {
  ConfirmModal,
  EditSaleModal,
  ProductModal,
  ReceiptModal,
  RepairModal,
  ScannerCheckoutModal,
  type ScannerCartLine,
} from './components/Modals';
import {
  detectarVentasDuplicadas,
  productosDeVenta,
  siguienteNroRecibo,
} from './utils/salesAnalytics';
import {ToastContainer, type ToastMessage} from './components/Toast';
import {OfflineIndicator} from './components/PWAControls';

const GUEST_STORAGE_KEY = 'tech_guest_state_v1';

function getLegalRouteFromPath(pathname: string): LegalDocType | null {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase();
  if (normalized === '/privacidad' || normalized === '/privacidad.html') {
    return 'privacidad';
  }
  if (normalized === '/terminos' || normalized === '/terminos.html') {
    return 'terminos';
  }
  return null;
}

function readGuestLocalFallback(): AppState {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) {
      return {revision: 0, productos: [], reparaciones: [], historial: []};
    }
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return {
      revision: typeof parsed.revision === 'number' ? parsed.revision : 0,
      productos: Array.isArray(parsed.productos) ? parsed.productos : [],
      reparaciones: Array.isArray(parsed.reparaciones) ? parsed.reparaciones : [],
      historial: Array.isArray(parsed.historial) ? parsed.historial : [],
    };
  } catch {
    return {revision: 0, productos: [], reparaciones: [], historial: []};
  }
}

function writeGuestLocalFallback(state: AppState): void {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function sanitizeDocIdentifier(raw: unknown, fallback: string, maxLen: number): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
  return cleaned || fallback;
}

function sanitizeImportedDataset(raw: {
  productos: unknown[];
  reparaciones: unknown[];
  historial: unknown[];
}): CloudDataset {
  const prodSeen = new Set<string>();
  const productos: Product[] = [];
  for (const item of raw.productos) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    const codigo = String(p.codigo ?? '').trim().slice(0, 64);
    if (!codigo || prodSeen.has(codigo.toLowerCase())) continue;
    prodSeen.add(codigo.toLowerCase());
    const cleanImagen = sanitizeProductImageValue(p.imagen);
    productos.push({
      codigo,
      nombre: String(p.nombre ?? 'Producto').trim().slice(0, 160) || 'Producto',
      categoria: String(p.categoria ?? 'Repuestos').trim().slice(0, 80) || 'Repuestos',
      costo: roundCurrency(Math.max(0, Number(p.costo) || 0)),
      precio: roundCurrency(Math.max(0, Number(p.precio) || 0)),
      stock: Math.max(0, Math.floor(Number(p.stock) || 0)),
      ...(cleanImagen ? {imagen: cleanImagen} : {}),
    });
  }

  const validStatuses: RepairStatus[] = [
    'En Reparación',
    'Listo para Entregar',
    'Retirado',
  ];
  const usedRepairIds = new Set<number>();
  const reparaciones: RepairOrder[] = [];
  let nextFallbackId = Date.now();
  for (let idx = 0; idx < raw.reparaciones.length; idx++) {
    const item = raw.reparaciones[idx];
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    let id = Math.max(1, Math.floor(Number(r.id) || 0));
    while (!id || usedRepairIds.has(id)) {
      id = nextFallbackId++;
    }
    usedRepairIds.add(id);
    const estadoRaw = String(r.estado ?? '') as RepairStatus;
    const estado: RepairStatus = validStatuses.includes(estadoRaw)
      ? estadoRaw
      : 'En Reparación';
    const presupuesto = roundCurrency(Math.max(0, Number(r.presupuesto) || 0));
    const seniaRaw = roundCurrency(Math.max(0, Number(r.senia) || 0));
    const senia =
      estado === 'Retirado' ? presupuesto : Math.min(presupuesto, seniaRaw);
    reparaciones.push({
      id,
      n_orden: sanitizeDocIdentifier(r.n_orden, `TFX-${1001 + idx}`, 32),
      cliente: String(r.cliente ?? 'Cliente').trim().slice(0, 120) || 'Cliente',
      telefono: String(r.telefono ?? '').trim().slice(0, 40),
      equipo: String(r.equipo ?? 'Equipo').trim().slice(0, 160) || 'Equipo',
      falla: String(r.falla ?? '').trim().slice(0, 500),
      estado,
      presupuesto,
      senia,
      costo_repuesto: roundCurrency(Math.max(0, Number(r.costo_repuesto) || 0)),
      fecha: String(r.fecha ?? '').trim().slice(0, 32) || getLocalDateStr(),
    });
  }

  const usedReceipts = new Set<string>();
  const historial: SaleRecord[] = [];
  for (let idx = 0; idx < raw.historial.length; idx++) {
    const item = raw.historial[idx];
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    let nRecibo = sanitizeDocIdentifier(s.n_recibo, `TFX-REC-${1001 + idx}`, 40);
    let suffix = 2;
    while (usedReceipts.has(nRecibo)) {
      nRecibo = `${nRecibo.slice(0, 34)}-${suffix++}`;
    }
    usedReceipts.add(nRecibo);

    const record: SaleRecord = {
      n_recibo: nRecibo,
      fecha: String(s.fecha ?? '').trim().slice(0, 32) || getLocalDateTimeStr(),
      detalle: String(s.detalle ?? 'Venta').trim().slice(0, 600) || 'Venta',
      metodo_pago: String(s.metodo_pago ?? 'Efectivo').trim().slice(0, 40) || 'Efectivo',
      total: roundCurrency(Math.max(0, Number(s.total) || 0)),
    };
    if (typeof s.descuento === 'number' && Number.isFinite(s.descuento)) {
      record.descuento = roundCurrency(Math.max(0, s.descuento));
    }
    if (typeof s.paga_con === 'number' && Number.isFinite(s.paga_con)) {
      record.paga_con = roundCurrency(Math.max(0, s.paga_con));
    }
    if (typeof s.vuelto === 'number' && Number.isFinite(s.vuelto)) {
      record.vuelto = roundCurrency(Math.max(0, s.vuelto));
    }
    if (typeof s.editado === 'string' && s.editado.trim()) {
      record.editado = s.editado.trim().slice(0, 40);
    }
    if (Array.isArray(s.items)) {
      record.items = s.items
        .slice(0, 100)
        .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
        .map((it) => ({
          ...(it.codigo !== undefined ? {codigo: String(it.codigo).slice(0, 64)} : {}),
          nombre: String(it.nombre ?? 'Item').trim().slice(0, 160) || 'Item',
          precio: roundCurrency(Math.max(0, Number(it.precio) || 0)),
          ...(it.costo !== undefined
            ? {costo: roundCurrency(Math.max(0, Number(it.costo) || 0))}
            : {}),
          cantidad: Math.max(1, Math.floor(Number(it.cantidad) || 1)),
          ...(it.es_reparacion !== undefined
            ? {es_reparacion: Boolean(it.es_reparacion)}
            : {}),
        }));
    }
    historial.push(record);
  }

  return {productos, reparaciones, historial};
}

export default function App() {
  const [catalogRouteUid, setCatalogRouteUid] = useState<string | null>(() =>
    getCatalogRouteFromLocation(window.location.pathname, window.location.search),
  );
  const [catalogPreviewFromAdmin, setCatalogPreviewFromAdmin] = useState(false);
  const [legalRoute, setLegalRoute] = useState<LegalDocType | null>(() =>
    getLegalRouteFromPath(window.location.pathname),
  );

  const [activeSection, setActiveSection] = useState<SectionId>('panel');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [productos, setProductos] = useState<Product[]>([]);
  const [reparaciones, setReparaciones] = useState<RepairOrder[]>([]);
  const [historial, setHistorial] = useState<SaleRecord[]>([]);
  const [syncState, setSyncState] = useState<SyncState>('saved');
  const [loadError, setLoadError] = useState<string | null>(null);

  // Auth & Database Mode (Cloud Firestore vs Guest Local)
  const [sessionMode, setSessionMode] = useState<SessionMode>('pending');
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [cloudUid, setCloudUid] = useState<string | null>(null);
  const [welcomeOpen, setWelcomeOpen] = useState(true);
  const [welcomeStep, setWelcomeStep] = useState<WelcomeScreenStep>('welcome');
  const [authLoading, setAuthLoading] = useState(false);
  const [authStatus, setAuthStatus] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [conflictState, setConflictState] = useState<{
    user: User;
    cloudData: CloudDataset;
  } | null>(null);
  const [conflictBusy, setConflictBusy] = useState(false);
  const [manualCloudSaving, setManualCloudSaving] = useState(false);
  const [cloudRestoring, setCloudRestoring] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const revisionRef = useRef(0);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingSavesRef = useRef(0);
  const sessionModeRef = useRef<SessionMode>('pending');
  const cloudUidRef = useRef<string | null>(null);
  const lastCloudDatasetRef = useRef<CloudDataset>({
    productos: [],
    reparaciones: [],
    historial: [],
  });

  useEffect(() => {
    sessionModeRef.current = sessionMode;
  }, [sessionMode]);

  useEffect(() => {
    cloudUidRef.current = cloudUid;
  }, [cloudUid]);

  // Browser history handling for /privacidad, /terminos, and /catalogo/:uid
  useEffect(() => {
    const onPopState = () => {
      const nextCatalogUid = getCatalogRouteFromLocation(
        window.location.pathname,
        window.location.search,
      );
      setCatalogRouteUid(nextCatalogUid);
      if (!nextCatalogUid) {
        setCatalogPreviewFromAdmin(false);
      }
      setLegalRoute(getLegalRouteFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToLegal = useCallback((docType: LegalDocType) => {
    const targetPath = docType === 'privacidad' ? '/privacidad' : '/terminos';
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
    setLegalRoute(docType);
  }, []);

  const navigateBackFromLegal = useCallback(() => {
    if (window.location.pathname !== '/') {
      window.history.pushState(null, '', '/');
    }
    setLegalRoute(null);
  }, []);

  const navigateToCustomerCatalog = useCallback((uid: string) => {
    setCatalogPreviewFromAdmin(true);
    setCatalogRouteUid(uid);
  }, []);

  const navigateBackFromCustomerCatalog = useCallback(() => {
    if (window.location.pathname !== '/') {
      window.history.pushState(null, '', '/');
    }
    setCatalogRouteUid(null);
    setCatalogPreviewFromAdmin(false);
  }, []);

  // Scanner state
  const [scannerMode, setScannerMode] = useState<'ENTRADA' | 'VENTA'>('ENTRADA');
  const [scannerPrefill, setScannerPrefill] = useState<string | undefined>(undefined);
  const [scannerCart, setScannerCart] = useState<ScannerCartLine[]>([]);
  const [scannerCheckoutOpen, setScannerCheckoutOpen] = useState(false);

  // Modals
  const [repairModalOpen, setRepairModalOpen] = useState(false);
  const [editingRepair, setEditingRepair] = useState<RepairOrder | null>(null);

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [editingSale, setEditingSale] = useState<SaleRecord | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptData | null>(null);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    description: '',
    onConfirm: () => undefined,
  });

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(1);

  const notify = useCallback(
    (type: 'success' | 'error' | 'info', text: string) => {
      const id = toastIdRef.current++;
      setToasts((prev) => [...prev, {id, type, text}]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    [],
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Sequential queue helper so consecutive Firestore ops never race
  const enqueueCloudTask = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const nextRun = saveQueueRef.current.then(task, task);
    saveQueueRef.current = nextRun.then(
      () => undefined,
      () => undefined,
    );
    return nextRun;
  }, []);

  const loadGuestLocalState = useCallback(async () => {
    setSyncState('loading');
    setLoadError(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (sessionModeRef.current !== 'guest') return;
      const fallback = readGuestLocalFallback();
      revisionRef.current = fallback.revision;
      setProductos(fallback.productos);
      setReparaciones(fallback.reparaciones);
      setHistorial(fallback.historial);
      setSyncState('saved');
      return;
    }
    try {
      const res = await fetch('/api/state');
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = (await res.json()) as AppState;
        if (sessionModeRef.current !== 'guest') return;
        const normalized: AppState = {
          revision: data.revision ?? 0,
          productos: Array.isArray(data.productos) ? data.productos : [],
          reparaciones: Array.isArray(data.reparaciones) ? data.reparaciones : [],
          historial: Array.isArray(data.historial) ? data.historial : [],
        };
        revisionRef.current = normalized.revision;
        setProductos(normalized.productos);
        setReparaciones(normalized.reparaciones);
        setHistorial(normalized.historial);
        writeGuestLocalFallback(normalized);
        setSyncState('saved');
        return;
      }
      throw new Error('Static environment');
    } catch {
      if (sessionModeRef.current !== 'guest') return;
      const fallback = readGuestLocalFallback();
      revisionRef.current = fallback.revision;
      setProductos(fallback.productos);
      setReparaciones(fallback.reparaciones);
      setHistorial(fallback.historial);
      setSyncState('saved');
    }
  }, []);

  useEffect(() => {
    const unsubscribe = initFirebaseAuth((user) => {
      setGoogleUser(user);
    });
    return unsubscribe;
  }, []);

  // Real-time Firestore listener when connected to Cloud
  useEffect(() => {
    if (sessionMode !== 'cloud' || !cloudUid) return;
    const unsubscribe = subscribeUserCloudData(cloudUid, {
      onProductos: (items) => {
        if (pendingSavesRef.current > 0) return;
        lastCloudDatasetRef.current.productos = items;
        setProductos(items);
      },
      onReparaciones: (items) => {
        if (pendingSavesRef.current > 0) return;
        lastCloudDatasetRef.current.reparaciones = items;
        setReparaciones(items);
      },
      onHistorial: (items) => {
        if (pendingSavesRef.current > 0) return;
        lastCloudDatasetRef.current.historial = items;
        setHistorial(items);
      },
      onError: (err) => {
        if (sessionModeRef.current !== 'cloud') return;
        setSyncState('error');
        notify('error', `Error de sincronización en la nube: ${err.message}`);
      },
    });
    return unsubscribe;
  }, [sessionMode, cloudUid, notify]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (sessionModeRef.current === 'cloud' && pendingSavesRef.current > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const persistState = useCallback(
    (
      nextProductos: Product[],
      nextReparaciones: RepairOrder[],
      nextHistorial: SaleRecord[],
    ) => {
      if (sessionModeRef.current === 'pending') return;

      pendingSavesRef.current += 1;
      setSyncState('saving');

      const payload: CloudDataset = {
        productos: nextProductos,
        reparaciones: nextReparaciones,
        historial: nextHistorial,
      };

      let hadError = false;

      void enqueueCloudTask(async () => {
        if (sessionModeRef.current === 'cloud' && cloudUidRef.current) {
          const uid = cloudUidRef.current;
          await syncCloudDatasetDiff(uid, lastCloudDatasetRef.current, payload);
          lastCloudDatasetRef.current = payload;
        } else if (sessionModeRef.current === 'guest') {
          const nextRev = revisionRef.current + 1;
          writeGuestLocalFallback({revision: nextRev, ...payload});
          try {
            const res = await fetch('/api/state', {
              method: 'PUT',
              headers: {'Content-Type': 'application/json'},
              body: JSON.stringify({
                ...payload,
                revision: revisionRef.current,
              }),
            });
            const contentType = res.headers.get('content-type') || '';
            if (contentType.includes('application/json')) {
              const body = await res.json();
              if (!res.ok) {
                throw new Error(body?.error || 'No se pudieron guardar los cambios.');
              }
              revisionRef.current = body.revision;
            } else {
              revisionRef.current = nextRev;
            }
          } catch (err) {
            if (err instanceof Error && err.message.includes('Conflicto')) {
              throw err;
            }
            revisionRef.current = nextRev;
          }
        }
      })
        .catch((err) => {
          hadError = true;
          setSyncState('error');
          notify(
            'error',
            err instanceof Error
              ? err.message
              : 'Error al guardar los cambios en la base de datos.',
          );
        })
        .finally(() => {
          pendingSavesRef.current = Math.max(0, pendingSavesRef.current - 1);
          if (pendingSavesRef.current === 0 && !hadError) {
            setSyncState('saved');
          }
        });
    },
    [enqueueCloudTask, notify],
  );

  const handleGoogleLogin = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setAuthError(
        'No tenés conexión a internet. Podés entrar como Invitado para seguir trabajando sin conexión.',
      );
      setWelcomeStep('auth');
      setWelcomeOpen(true);
      return;
    }
    setAuthError(null);
    setAuthLoading(true);
    setAuthStatus('Conectando con tu cuenta de Google...');
    clearCatalogSyncCache();
    try {
      const user = await googleSignIn(true);

      setGoogleUser(user);
      setAuthStatus('Preparando tu base de datos personal en la nube...');

      await enqueueCloudTask(async () => {
        await ensureUserProfile(user);
        const cloudData = await fetchUserCloudData(user.uid);
        const cloudEmpty =
          cloudData.productos.length === 0 &&
          cloudData.reparaciones.length === 0 &&
          cloudData.historial.length === 0;

        if (cloudEmpty) {
          const isFromGuest = sessionModeRef.current === 'guest';
          const initialData: CloudDataset = isFromGuest
            ? {
                productos,
                reparaciones,
                historial,
              }
            : {
                productos: [],
                reparaciones: [],
                historial: [],
              };
          if (
            isFromGuest &&
            (initialData.productos.length > 0 ||
              initialData.reparaciones.length > 0 ||
              initialData.historial.length > 0)
          ) {
            setAuthStatus('Inicializando datos en tu cuenta...');
            await syncCloudDatasetDiff(
              user.uid,
              {productos: [], reparaciones: [], historial: []},
              initialData,
            );
          } else {
            await ensurePublicCatalogDoc(user.uid);
          }
          lastCloudDatasetRef.current = initialData;
          cloudUidRef.current = user.uid;
          sessionModeRef.current = 'cloud';
          if (!isFromGuest) {
            setProductos([]);
            setReparaciones([]);
            setHistorial([]);
          }
          setCloudUid(user.uid);
          setSessionMode('cloud');
          setSyncState('saved');
          setWelcomeOpen(false);
          notify('success', `Base de datos en la nube lista (${user.email}).`);
        } else {
          const hasGuestWork =
            sessionModeRef.current === 'guest' &&
            (productos.length > 0 || reparaciones.length > 0 || historial.length > 0);

          if (hasGuestWork) {
            setWelcomeOpen(false);
            setConflictState({user, cloudData});
          } else {
            await syncFullPublicCatalog(user.uid, cloudData.productos);
            lastCloudDatasetRef.current = cloudData;
            cloudUidRef.current = user.uid;
            sessionModeRef.current = 'cloud';
            setProductos(cloudData.productos);
            setReparaciones(cloudData.reparaciones);
            setHistorial(cloudData.historial);
            setCloudUid(user.uid);
            setSessionMode('cloud');
            setSyncState('saved');
            setWelcomeOpen(false);
            notify('success', `Sesión iniciada (${user.email}).`);
          }
        }
      });
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as {code?: unknown}).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Se cerró la ventana de Google antes de completar el ingreso.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'El navegador bloqueó la ventana de Google. Permití las ventanas emergentes e intentá de nuevo.',
        );
      } else if (code === 'auth/unauthorized-domain') {
        const host =
          typeof window !== 'undefined' ? window.location.hostname : 'este dominio';
        setAuthError(
          `El dominio "${host}" no está autorizado en Firebase Auth (proyecto tech-w). Agregalo en Firebase Console → Authentication → Settings → Authorized domains.`,
        );
      } else {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'No se pudo iniciar sesión con Google.',
        );
      }
      setWelcomeStep('auth');
      setWelcomeOpen(true);
    } finally {
      setAuthLoading(false);
      setAuthStatus(null);
    }
  };

  const handleSaveToCloudNow = async () => {
    if (sessionModeRef.current !== 'cloud' || !cloudUidRef.current || !auth.currentUser) {
      await handleGoogleLogin();
      return;
    }
    const uid = cloudUidRef.current;
    const currentUser = auth.currentUser;
    const currentData: CloudDataset = {
      productos,
      reparaciones,
      historial,
    };

    setManualCloudSaving(true);
    setSyncState('saving');
    try {
      await enqueueCloudTask(async () => {
        await ensureUserProfile(currentUser);
        const serverData = await fetchUserCloudData(uid);
        await syncCloudDatasetDiff(uid, serverData, currentData);
        lastCloudDatasetRef.current = currentData;
      });
      setSyncState('saved');
      notify('success', 'Copia guardada en la nube correctamente.');
    } catch (err) {
      setSyncState('error');
      notify(
        'error',
        err instanceof Error
          ? err.message
          : 'No se pudieron guardar los datos en la nube.',
      );
    } finally {
      setManualCloudSaving(false);
    }
  };

  const handleRestoreFromCloud = async () => {
    if (sessionModeRef.current !== 'cloud' || !cloudUidRef.current || !auth.currentUser) {
      await handleGoogleLogin();
      return;
    }
    const uid = cloudUidRef.current;
    setConfirmState({
      open: true,
      title: 'Restablecer copia desde la nube',
      description:
        'Se descargará la copia más reciente guardada en Firestore y reemplazará los datos actuales en pantalla.',
      onConfirm: async () => {
        setConfirmState((prev) => ({...prev, open: false}));
        setCloudRestoring(true);
        setSyncState('loading');
        try {
          const restored = await enqueueCloudTask(async () => {
            const cloudData = await fetchUserCloudData(uid);
            await syncFullPublicCatalog(uid, cloudData.productos);
            lastCloudDatasetRef.current = cloudData;
            return cloudData;
          });
          setProductos(restored.productos);
          setReparaciones(restored.reparaciones);
          setHistorial(restored.historial);
          setSyncState('saved');
          notify('success', 'Copia en la nube restablecida correctamente.');
        } catch (err) {
          setSyncState('error');
          notify(
            'error',
            err instanceof Error
              ? err.message
              : 'No se pudo restablecer la copia desde la nube.',
          );
        } finally {
          setCloudRestoring(false);
        }
      },
    });
  };

  const handleContinueAsGuest = async () => {
    setAuthError(null);
    setAuthStatus(null);
    clearCatalogSyncCache();
    cloudUidRef.current = null;
    sessionModeRef.current = 'guest';
    setCloudUid(null);
    setSessionMode('guest');
    setWelcomeOpen(false);
    await loadGuestLocalState();
    notify('info', 'Ingresaste en modo invitado (guardado local).');
  };

  const handleSignOut = async () => {
    setAccountOpen(false);
    setMobileMenuOpen(false);

    // Clear session refs/state first so active onSnapshot listeners unmount cleanly before terminate()
    cloudUidRef.current = null;
    sessionModeRef.current = 'pending';
    revisionRef.current = 0;
    pendingSavesRef.current = 0;
    saveQueueRef.current = Promise.resolve();
    lastCloudDatasetRef.current = {productos: [], reparaciones: [], historial: []};
    clearCatalogSyncCache();

    setGoogleUser(null);
    setProductos([]);
    setReparaciones([]);
    setHistorial([]);
    setScannerCart([]);
    setScannerCheckoutOpen(false);
    setScannerPrefill(undefined);
    setRepairModalOpen(false);
    setEditingRepair(null);
    setProductModalOpen(false);
    setEditingProduct(null);
    setEditingSale(null);
    setActiveReceipt(null);
    setConfirmState({
      open: false,
      title: '',
      description: '',
      onConfirm: () => undefined,
    });
    setConflictState(null);
    setLoadError(null);
    setAuthError(null);
    setActiveSection('panel');
    setSyncState('saved');
    setCloudUid(null);
    setSessionMode('pending');

    // Open welcome cover immediately so sign-out always redirects to the initial welcome screen
    setAuthLoading(true);
    setAuthStatus('Cerrando sesión...');
    setWelcomeStep('welcome');
    setWelcomeOpen(true);

    try {
      await logoutGoogle();

      // Clear browser storage & Cache Storage
      try {
        localStorage.clear();
      } catch {
        // Ignore localStorage cleanup errors
      }
      try {
        sessionStorage.clear();
      } catch {
        // Ignore sessionStorage cleanup errors
      }
      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const cacheKeys = await window.caches.keys();
          await Promise.all(
            cacheKeys
              .filter((k) => !k.startsWith('workbox-precache'))
              .map((k) => window.caches.delete(k)),
          );
        } catch {
          // Ignore Cache Storage cleanup errors
        }
      }

      // Terminate, clear IndexedDB persistence, and immediately recreate active Firestore instance
      await resetFirestoreCache();
    } finally {
      setAuthLoading(false);
      setAuthStatus(null);
      setWelcomeOpen(true);
    }

    notify('info', 'Sesión cerrada y caché local eliminada.');
  };

  const handleConfirmUseCloudData = () => {
    if (!conflictState) return;
    const {user, cloudData} = conflictState;
    lastCloudDatasetRef.current = cloudData;
    cloudUidRef.current = user.uid;
    sessionModeRef.current = 'cloud';
    setProductos(cloudData.productos);
    setReparaciones(cloudData.reparaciones);
    setHistorial(cloudData.historial);
    setCloudUid(user.uid);
    setSessionMode('cloud');
    setSyncState('saved');
    setConflictState(null);
    void enqueueCloudTask(() =>
      syncFullPublicCatalog(user.uid, cloudData.productos),
    ).catch((err) => {
      notify(
        'error',
        err instanceof Error
          ? err.message
          : 'No se pudo sincronizar el catálogo público.',
      );
    });
    notify('success', `Datos cargados desde tu cuenta (${user.email}).`);
  };

  const handleConfirmUploadLocalToCloud = async () => {
    if (!conflictState) return;
    const {user, cloudData} = conflictState;
    setConflictBusy(true);
    try {
      const localData: CloudDataset = {productos, reparaciones, historial};
      await enqueueCloudTask(async () => {
        await syncCloudDatasetDiff(user.uid, cloudData, localData);
        await syncFullPublicCatalog(user.uid, localData.productos);
        lastCloudDatasetRef.current = localData;
      });
      cloudUidRef.current = user.uid;
      sessionModeRef.current = 'cloud';
      setCloudUid(user.uid);
      setSessionMode('cloud');
      setSyncState('saved');
      setConflictState(null);
      notify('success', `Datos locales guardados en tu cuenta (${user.email}).`);
    } catch (err) {
      notify(
        'error',
        err instanceof Error
          ? err.message
          : 'No se pudieron subir los datos locales a la nube.',
      );
    } finally {
      setConflictBusy(false);
    }
  };

  // Handlers: Scanner
  const handleOpenScannerMode = (mode: 'ENTRADA' | 'VENTA', prefillCode?: string) => {
    setScannerMode(mode);
    setScannerPrefill(prefillCode);
    setActiveSection('escaner');
  };

  const handleStockEntry = (product: Product, addQuantity: number) => {
    const safeQty = Math.max(1, Math.floor(Number(addQuantity) || 1));
    const safeCosto = roundCurrency(Math.max(0, Number(product.costo) || 0));
    const safePrecio = roundCurrency(Math.max(0, Number(product.precio) || 0));
    const cleanCode = product.codigo.trim();
    const cleanImagen = sanitizeProductImageValue(product.imagen);
    const existing = productos.find(
      (p) => p.codigo.toLowerCase() === cleanCode.toLowerCase(),
    );
    const nextProductos = existing
      ? productos.map((p) =>
          p.codigo === existing.codigo
            ? {
                codigo: existing.codigo,
                nombre: product.nombre.trim() || p.nombre,
                categoria: product.categoria.trim() || 'Repuestos',
                costo: safeCosto,
                precio: safePrecio,
                stock: Math.max(0, (Number(p.stock) || 0) + safeQty),
                ...(cleanImagen ? {imagen: cleanImagen} : {}),
              }
            : p,
        )
      : [
          ...productos,
          {
            codigo: cleanCode,
            nombre: product.nombre.trim(),
            categoria: product.categoria.trim() || 'Repuestos',
            costo: safeCosto,
            precio: safePrecio,
            stock: safeQty,
            ...(cleanImagen ? {imagen: cleanImagen} : {}),
          },
        ];

    setProductos(nextProductos);
    persistState(nextProductos, reparaciones, historial);
    notify('success', `Stock actualizado: ${product.nombre.trim()} (+${safeQty} un.).`);
  };

  const handleAddScannerSaleItem = (prod: Product): boolean => {
    const enCarrito = scannerCart.find((x) => x.prod.codigo === prod.codigo);
    const nuevaCant = (enCarrito ? enCarrito.cantidad : 0) + 1;
    if (nuevaCant > prod.stock) {
      notify(
        'error',
        `Stock insuficiente para "${prod.nombre}". Disponible: ${prod.stock}.`,
      );
      return false;
    }

    setScannerCart((prev) => {
      const idx = prev.findIndex((x) => x.prod.codigo === prod.codigo);
      if (idx >= 0) {
        return prev.map((x, i) =>
          i === idx ? {...x, cantidad: x.cantidad + 1} : x,
        );
      }
      return [...prev, {prod, cantidad: 1}];
    });
    setScannerCheckoutOpen(true);
    return true;
  };

  const handleAddScannerCodeFromModal = (codigo: string): boolean => {
    const clean = codigo.trim();
    if (!clean) return false;
    const prod = productos.find(
      (p) => p.codigo.toLowerCase() === clean.toLowerCase(),
    );
    if (!prod) {
      notify('error', `Código "${clean}" no encontrado en el inventario.`);
      return false;
    }
    if (prod.stock <= 0) {
      notify('error', `El producto "${prod.nombre}" no tiene stock disponible.`);
      return false;
    }
    return handleAddScannerSaleItem(prod);
  };

  const handleChangeScannerQty = (index: number, delta: number) => {
    const target = scannerCart[index];
    if (!target) return;
    const nextQty = target.cantidad + delta;
    if (delta > 0 && nextQty > target.prod.stock) {
      notify(
        'error',
        `Stock insuficiente para "${target.prod.nombre}". Máximo: ${target.prod.stock}.`,
      );
      return;
    }
    if (nextQty <= 0) {
      const next = scannerCart.filter((_, i) => i !== index);
      setScannerCart(next);
      if (next.length === 0) setScannerCheckoutOpen(false);
      return;
    }
    setScannerCart((prev) =>
      prev.map((item, i) => (i === index ? {...item, cantidad: nextQty} : item)),
    );
  };

  const handleRemoveScannerItem = (index: number) => {
    const next = scannerCart.filter((_, i) => i !== index);
    setScannerCart(next);
    if (next.length === 0) {
      setScannerCheckoutOpen(false);
    }
  };

  const handleCancelScannerSale = () => {
    setScannerCart([]);
    setScannerCheckoutOpen(false);
    notify('info', 'Venta cancelada. No se descontó stock.');
  };

  const handleConfirmScannerSale = ({
    metodo,
    descuento,
    pagaCon,
  }: {
    metodo: PaymentMethod;
    descuento: number;
    pagaCon: number;
  }) => {
    if (scannerCart.length === 0) return;

    for (const line of scannerCart) {
      const latest = productos.find((p) => p.codigo === line.prod.codigo);
      if (!latest || latest.stock < line.cantidad) {
        notify(
          'error',
          `Stock insuficiente para "${line.prod.nombre}" (disponible: ${latest?.stock ?? 0}).`,
        );
        return;
      }
    }

    const nextProductos = productos.map((p) => {
      const line = scannerCart.find((x) => x.prod.codigo === p.codigo);
      return line ? {...p, stock: Math.max(0, p.stock - line.cantidad)} : p;
    });

    const subtotal = roundCurrency(
      scannerCart.reduce(
        (s, x) => s + Math.max(0, Number(x.prod.precio) || 0) * x.cantidad,
        0,
      ),
    );
    const safeDescuento = roundCurrency(
      Math.min(subtotal, Math.max(0, Number(descuento) || 0)),
    );
    const total = roundCurrency(Math.max(0, subtotal - safeDescuento));
    const safePagaCon =
      metodo === 'Efectivo'
        ? roundCurrency(Math.max(0, Number(pagaCon) || 0)) || total
        : total;
    const vuelto =
      metodo === 'Efectivo'
        ? roundCurrency(Math.max(0, safePagaCon - total))
        : 0;
    const nRecibo = siguienteNroRecibo(historial);
    const fecha = getLocalDateTimeStr();

    const saleItems = scannerCart.map((x) => ({
      codigo: x.prod.codigo,
      nombre: x.prod.nombre,
      precio: roundCurrency(Math.max(0, Number(x.prod.precio) || 0)),
      costo: roundCurrency(Math.max(0, Number(x.prod.costo) || 0)),
      cantidad: x.cantidad,
      es_reparacion: false,
    }));

    const newSale: SaleRecord = {
      n_recibo: nRecibo,
      fecha,
      detalle:
        scannerCart.map((x) => `${x.cantidad}x ${x.prod.nombre}`).join(', ') +
        ' (Escáner)',
      metodo_pago: metodo,
      total,
      descuento: safeDescuento,
      paga_con: safePagaCon,
      vuelto,
      items: saleItems,
    };

    const nextHistorial = [...historial, newSale];
    setProductos(nextProductos);
    setHistorial(nextHistorial);
    persistState(nextProductos, reparaciones, nextHistorial);
    setScannerCart([]);
    setScannerCheckoutOpen(false);

    setActiveReceipt({
      type: 'sale',
      n_recibo: nRecibo,
      fecha,
      metodo_pago: metodo,
      items: saleItems,
      subtotal,
      descuento: safeDescuento,
      total,
      paga_con: safePagaCon,
      vuelto,
    });
    notify('success', `Venta confirmada (${nRecibo}): ${formatSaleCount(scannerCart)}.`);
  };

  // Handlers: Repairs
  const handleSaveRepair = (data: {
    id?: number;
    cliente: string;
    telefono: string;
    equipo: string;
    falla: string;
    estado: RepairStatus;
    presupuesto: number;
    senia: number;
    costo_repuesto: number;
  }) => {
    let nextReparaciones: RepairOrder[];
    let savedOrder: RepairOrder;

    if (data.id) {
      nextReparaciones = reparaciones.map((r) =>
        r.id === data.id
          ? {
              ...r,
              cliente: data.cliente,
              telefono: data.telefono,
              equipo: data.equipo,
              falla: data.falla,
              estado: data.estado,
              presupuesto: data.presupuesto,
              senia: data.senia,
              costo_repuesto: data.costo_repuesto,
            }
          : r,
      );
      savedOrder = nextReparaciones.find((r) => r.id === data.id)!;
      notify('success', `Orden ${savedOrder.n_orden} actualizada.`);
    } else {
      const nextNum =
        reparaciones.reduce((max, r) => {
          const parsed = parseInt((r.n_orden || '').replace(/\D+/g, ''), 10);
          return Number.isFinite(parsed) ? Math.max(max, parsed) : max;
        }, 1000) + 1;
      const nextId = Math.max(
        Date.now(),
        ...reparaciones.map((r) => (Number(r.id) || 0) + 1),
      );

      savedOrder = {
        id: nextId,
        n_orden: `TFX-${nextNum}`,
        cliente: data.cliente,
        telefono: data.telefono,
        equipo: data.equipo,
        falla: data.falla,
        estado: data.estado,
        presupuesto: data.presupuesto,
        senia: data.senia,
        costo_repuesto: data.costo_repuesto,
        fecha: getLocalDateStr(),
      };
      nextReparaciones = [...reparaciones, savedOrder];
      notify('success', `Orden ${savedOrder.n_orden} creada con éxito.`);
    }

    setReparaciones(nextReparaciones);
    persistState(productos, nextReparaciones, historial);
    setRepairModalOpen(false);
    setEditingRepair(null);
    setActiveReceipt({type: 'repair', orden: savedOrder});
  };

  const handleRequestDeleteRepair = (order: RepairOrder) => {
    setConfirmState({
      open: true,
      title: `Eliminar orden ${order.n_orden}`,
      description: `Se eliminará la orden de ${order.cliente} (${order.equipo}). Esta acción no se puede deshacer.`,
      onConfirm: () => {
        const nextRep = reparaciones.filter((r) => r.id !== order.id);
        setReparaciones(nextRep);
        persistState(productos, nextRep, historial);
        setConfirmState((prev) => ({...prev, open: false}));
        notify('info', `Orden ${order.n_orden} eliminada.`);
      },
    });
  };

  // Handlers: Inventory
  const handleSaveProduct = (product: Product, isEdit: boolean) => {
    const cleanCode = product.codigo.trim();
    if (
      !isEdit &&
      productos.some((p) => p.codigo.toLowerCase() === cleanCode.toLowerCase())
    ) {
      notify('error', `Ya existe un repuesto con el código ${cleanCode}.`);
      return;
    }

    const cleanImagen = sanitizeProductImageValue(product.imagen);
    const sanitizedProduct: Product = {
      codigo: cleanCode,
      nombre: product.nombre.trim(),
      categoria: product.categoria.trim() || 'Repuestos',
      stock: Math.max(0, Math.floor(Number(product.stock) || 0)),
      costo: roundCurrency(Math.max(0, Number(product.costo) || 0)),
      precio: roundCurrency(Math.max(0, Number(product.precio) || 0)),
      ...(cleanImagen ? {imagen: cleanImagen} : {}),
    };

    const nextProductos = isEdit
      ? productos.map((p) => (p.codigo === sanitizedProduct.codigo ? sanitizedProduct : p))
      : [...productos, sanitizedProduct];

    setProductos(nextProductos);
    persistState(nextProductos, reparaciones, historial);
    setProductModalOpen(false);
    setEditingProduct(null);
    notify(
      'success',
      isEdit ? `Producto "${product.nombre}" actualizado.` : `Producto "${product.nombre}" agregado.`,
    );
  };

  const handleRequestDeleteProduct = (product: Product) => {
    setConfirmState({
      open: true,
      title: `Eliminar ${product.nombre}`,
      description: `Se quitará el código ${product.codigo} del inventario permanentemente.`,
      onConfirm: () => {
        const nextProd = productos.filter((p) => p.codigo !== product.codigo);
        setProductos(nextProd);
        persistState(nextProd, reparaciones, historial);
        setConfirmState((prev) => ({...prev, open: false}));
        notify('info', `Producto ${product.codigo} eliminado del inventario.`);
      },
    });
  };

  // Handlers: POS Checkout
  const handlePosCheckout = ({
    items,
    descuento,
    metodoPago,
    pagaCon,
  }: {
    items: CartItem[];
    descuento: number;
    metodoPago: PaymentMethod;
    pagaCon: number;
  }): boolean => {
    for (const item of items) {
      if (item.es_reparacion && item.id) {
        const latestRep = reparaciones.find((r) => r.id === item.id);
        if (!latestRep || latestRep.estado === 'Retirado') {
          notify(
            'error',
            `La orden ${item.nombre} ya fue retirada o no está disponible para cobrar.`,
          );
          return false;
        }
      } else if (item.codigo) {
        const latestProd = productos.find((p) => p.codigo === item.codigo);
        if (!latestProd || latestProd.stock < item.cantidad) {
          notify(
            'error',
            `Stock insuficiente para "${item.nombre}" (disponible: ${latestProd?.stock ?? 0}).`,
          );
          return false;
        }
      }
    }

    let nextProductos = [...productos];
    let nextReparaciones = [...reparaciones];

    let subtotal = 0;
    items.forEach((item) => {
      subtotal += Math.max(0, Number(item.precio) || 0) * Math.max(1, item.cantidad);
      if (item.es_reparacion && item.id) {
        nextReparaciones = nextReparaciones.map((r) =>
          r.id === item.id ? {...r, estado: 'Retirado', senia: r.presupuesto} : r,
        );
      } else if (item.codigo) {
        nextProductos = nextProductos.map((p) =>
          p.codigo === item.codigo
            ? {...p, stock: Math.max(0, p.stock - item.cantidad)}
            : p,
        );
      }
    });

    subtotal = roundCurrency(subtotal);
    const safeDescuento = roundCurrency(
      Math.min(subtotal, Math.max(0, Number(descuento) || 0)),
    );
    const total = roundCurrency(Math.max(0, subtotal - safeDescuento));
    const safePagaCon =
      metodoPago === 'Efectivo'
        ? roundCurrency(Math.max(0, Number(pagaCon) || 0)) || total
        : total;
    const vuelto =
      metodoPago === 'Efectivo'
        ? roundCurrency(Math.max(0, safePagaCon - total))
        : 0;
    const nRecibo = siguienteNroRecibo(historial);
    const fecha = getLocalDateTimeStr();

    const saleItems = items.map((i) => ({
      nombre: i.nombre,
      cantidad: i.cantidad,
      precio: roundCurrency(Math.max(0, Number(i.precio) || 0)),
      costo: i.es_reparacion
        ? 0
        : roundCurrency(
            Math.max(0, Number(productos.find((p) => p.codigo === i.codigo)?.costo) || 0),
          ),
      codigo: i.codigo,
      es_reparacion: i.es_reparacion,
    }));

    const newRecord: SaleRecord = {
      n_recibo: nRecibo,
      fecha,
      detalle: items.map((i) => `${i.cantidad}x ${i.nombre}`).join(', '),
      metodo_pago: metodoPago,
      total,
      descuento: safeDescuento,
      paga_con: safePagaCon,
      vuelto,
      items: saleItems,
    };

    const nextHistorial = [...historial, newRecord];
    setProductos(nextProductos);
    setReparaciones(nextReparaciones);
    setHistorial(nextHistorial);
    persistState(nextProductos, nextReparaciones, nextHistorial);

    setActiveReceipt({
      type: 'sale',
      n_recibo: nRecibo,
      fecha,
      metodo_pago: metodoPago,
      items: saleItems,
      subtotal,
      descuento: safeDescuento,
      total,
      paga_con: safePagaCon,
      vuelto,
    });
    notify('success', `Cobro ${nRecibo} registrado con éxito.`);
    return true;
  };

  const handleReprintSale = (sale: SaleRecord) => {
    const items =
      sale.items && sale.items.length > 0
        ? sale.items
        : [{nombre: sale.detalle, cantidad: 1, precio: sale.total}];

    const descuento = roundCurrency(Math.max(0, Number(sale.descuento) || 0));
    const total = roundCurrency(Math.max(0, Number(sale.total) || 0));
    const subtotal = roundCurrency(total + descuento);
    const pagaCon =
      sale.metodo_pago === 'Efectivo'
        ? roundCurrency(Math.max(0, Number(sale.paga_con ?? total) || 0))
        : total;
    const vuelto =
      sale.metodo_pago === 'Efectivo'
        ? roundCurrency(Math.max(0, Number(sale.vuelto ?? Math.max(0, pagaCon - total)) || 0))
        : 0;

    setActiveReceipt({
      type: 'sale',
      n_recibo: sale.n_recibo,
      fecha: sale.fecha,
      metodo_pago: sale.metodo_pago,
      items,
      subtotal,
      descuento,
      total,
      paga_con: pagaCon,
      vuelto,
    });
  };

  const handleSaveEditedSale = (updated: SaleRecord) => {
    const idx = historial.findIndex((s) => s === editingSale || s.n_recibo === updated.n_recibo);
    if (idx < 0) return;
    const nextHistorial = historial.map((s, i) => (i === idx ? updated : s));
    setHistorial(nextHistorial);
    persistState(productos, reparaciones, nextHistorial);
    setEditingSale(null);
    notify('success', `Venta ${updated.n_recibo} actualizada.`);
  };

  const handleDeleteEditedSale = (sale: SaleRecord, restoreStock: boolean) => {
    let nextProductos = [...productos];
    if (restoreStock) {
      const affected = productosDeVenta(sale, productos);
      affected.forEach(({prod, cantidad}) => {
        nextProductos = nextProductos.map((p) =>
          p.codigo === prod.codigo ? {...p, stock: p.stock + cantidad} : p,
        );
      });
    }
    const nextHistorial = historial.filter(
      (s) => s !== sale && s.n_recibo !== sale.n_recibo,
    );
    setProductos(nextProductos);
    setHistorial(nextHistorial);
    persistState(nextProductos, reparaciones, nextHistorial);
    setEditingSale(null);
    notify('info', `Venta ${sale.n_recibo} eliminada del historial.`);
  };

  // Backup Export / Import
  const handleExportBackup = () => {
    downloadJSONBackup({productos, reparaciones, historial});
    notify('success', 'Copia de seguridad JSON descargada.');
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (
        !parsed ||
        !Array.isArray(parsed.productos) ||
        !Array.isArray(parsed.reparaciones) ||
        !Array.isArray(parsed.historial)
      ) {
        throw new Error('El archivo seleccionado no tiene el formato válido de TECH.');
      }

      const sanitized = sanitizeImportedDataset({
        productos: parsed.productos,
        reparaciones: parsed.reparaciones,
        historial: parsed.historial,
      });

      if (sessionModeRef.current === 'cloud') {
        setProductos(sanitized.productos);
        setReparaciones(sanitized.reparaciones);
        setHistorial(sanitized.historial);
        persistState(
          sanitized.productos,
          sanitized.reparaciones,
          sanitized.historial,
        );
        notify('success', 'Respaldo restaurado y guardado en tu cuenta en la nube.');
        return;
      }

      try {
        const res = await fetch('/api/backup/restore', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify(sanitized),
        });
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const body = await res.json();
          if (!res.ok) throw new Error(body?.error || 'Error al restaurar respaldo.');
          revisionRef.current = body.revision;
          setProductos(body.productos);
          setReparaciones(body.reparaciones);
          setHistorial(body.historial);
          writeGuestLocalFallback(body);
          setSyncState('saved');
          notify('success', 'Respaldo restaurado y sincronizado correctamente.');
          return;
        }
      } catch {
        // Fall back to localStorage persistence on static deployments
      }

      const nextRev = revisionRef.current + 1;
      const nextState: AppState = {
        revision: nextRev,
        productos: sanitized.productos,
        reparaciones: sanitized.reparaciones,
        historial: sanitized.historial,
      };
      revisionRef.current = nextRev;
      setProductos(nextState.productos);
      setReparaciones(nextState.reparaciones);
      setHistorial(nextState.historial);
      writeGuestLocalFallback(nextState);
      setSyncState('saved');
      notify('success', 'Respaldo JSON importado localmente correctamente.');
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'El archivo seleccionado no es válido.',
      );
    }
  };

  // Public Customer Catalog Route (/catalogo/:uid) accessible without login
  if (catalogRouteUid) {
    return (
      <PublicCatalogPage
        catalogUid={catalogRouteUid}
        onBack={catalogPreviewFromAdmin ? navigateBackFromCustomerCatalog : undefined}
      />
    );
  }

  // Public Legal Routes (/privacidad & /terminos) accessible without login
  if (legalRoute) {
    return (
      <LegalPage
        docType={legalRoute}
        onNavigateDoc={navigateToLegal}
        onBack={navigateBackFromLegal}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 relative overflow-x-clip">
      {sessionMode !== 'pending' && (
        <>
          <Logo3DBackground sidebarCollapsed={sidebarCollapsed} />

          <Sidebar
            activeSection={activeSection}
            onSelectSection={setActiveSection}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
          />

          <div
            className={`relative z-10 transition-all duration-200 min-h-screen flex flex-col min-w-0 ${
              sidebarCollapsed ? 'md:ml-[72px]' : 'md:ml-64'
            }`}
          >
            {/* Mobile Header */}
            <header className="md:hidden sticky top-0 z-30 bg-slate-900 text-white px-4 h-14 flex items-center justify-between gap-2 border-b border-slate-800">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="p-2 -ml-2 rounded-lg text-slate-200 hover:bg-slate-800 shrink-0"
                aria-label="Abrir menú"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={TECH_LOGO_PATH}
                  alt="TECH"
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded object-cover bg-slate-950 shrink-0"
                />
                <span className="text-sm font-bold tracking-wide text-teal-400 truncate">TECH</span>
              </div>
              <div className="w-9 shrink-0" aria-hidden="true" />
            </header>

            <main className="relative z-10 flex-1 min-w-0 p-3.5 sm:p-6 lg:p-8 pb-20 max-w-7xl w-full mx-auto">
              {loadError ? (
                <div className="bg-white rounded-xl border border-red-200 p-8 text-center space-y-3">
                  <p className="text-sm font-semibold text-red-700">{loadError}</p>
                  <button
                    type="button"
                    onClick={loadGuestLocalState}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Reintentar</span>
                  </button>
                </div>
              ) : (
                <>
                  {activeSection === 'panel' && (
                    <DashboardSection
                      productos={productos}
                      reparaciones={reparaciones}
                      historial={historial}
                      onOpenScannerMode={handleOpenScannerMode}
                      onNavigate={setActiveSection}
                      onPrintRepair={(order) => setActiveReceipt({type: 'repair', orden: order})}
                    />
                  )}

                  {activeSection === 'escaner' && (
                    <ScannerSection
                      mode={scannerMode}
                      onChangeMode={setScannerMode}
                      prefillCode={scannerPrefill}
                      onClearPrefill={() => setScannerPrefill(undefined)}
                      productos={productos}
                      scannerCart={scannerCart}
                      onStockEntry={handleStockEntry}
                      onAddScannerSaleItem={handleAddScannerSaleItem}
                      onOpenScannerConfirm={() => setScannerCheckoutOpen(true)}
                      onClearScannerCart={handleCancelScannerSale}
                      onNotify={notify}
                    />
                  )}

                  {activeSection === 'tecnico' && (
                    <RepairsSection
                      reparaciones={reparaciones}
                      onNewRepair={() => {
                        setEditingRepair(null);
                        setRepairModalOpen(true);
                      }}
                      onEditRepair={(order) => {
                        setEditingRepair(order);
                        setRepairModalOpen(true);
                      }}
                      onPrintRepair={(order) => setActiveReceipt({type: 'repair', orden: order})}
                      onDeleteRepair={handleRequestDeleteRepair}
                      onNotify={notify}
                    />
                  )}

                  {activeSection === 'inventario' && (
                    <InventorySection
                      productos={productos}
                      onAddProduct={() => {
                        setEditingProduct(null);
                        setProductModalOpen(true);
                      }}
                      onEditProduct={(prod) => {
                        setEditingProduct(prod);
                        setProductModalOpen(true);
                      }}
                      onDeleteProduct={handleRequestDeleteProduct}
                      onOpenCatalog={() => setActiveSection('catalogo')}
                      onNotify={notify}
                    />
                  )}

                  {activeSection === 'pos' && (
                    <PosSection
                      productos={productos}
                      reparaciones={reparaciones}
                      modalOpen={
                        accountOpen ||
                        welcomeOpen ||
                        conflictState !== null ||
                        repairModalOpen ||
                        productModalOpen ||
                        activeReceipt !== null ||
                        confirmState.open ||
                        scannerCheckoutOpen ||
                        editingSale !== null
                      }
                      onCheckout={handlePosCheckout}
                      onNotify={notify}
                    />
                  )}

                  {activeSection === 'balance' && (
                    <BalanceSection
                      productos={productos}
                      reparaciones={reparaciones}
                      historial={historial}
                    />
                  )}

                  {activeSection === 'catalogo' && (
                    <CatalogSection
                      productos={productos}
                      sessionMode={sessionMode}
                      cloudUid={cloudUid}
                      onRequestGoogleLogin={() => {
                        setAuthError(null);
                        setWelcomeStep('auth');
                        setWelcomeOpen(true);
                      }}
                      onOpenCustomerView={() => {
                        if (cloudUid) {
                          navigateToCustomerCatalog(cloudUid);
                        }
                      }}
                      onNotify={notify}
                    />
                  )}

                  {activeSection === 'excel' && (
                    <HistorySection
                      historial={historial}
                      onReprintSale={handleReprintSale}
                      onEditSale={(sale) => setEditingSale(sale)}
                      onNotify={notify}
                    />
                  )}
                </>
              )}
            </main>
          </div>

          <AccountFloatingMenu
            open={accountOpen}
            onSetOpen={setAccountOpen}
            sessionMode={sessionMode}
            googleUser={googleUser}
            syncState={syncState}
            manualCloudSaving={manualCloudSaving}
            cloudRestoring={cloudRestoring}
            onSaveToCloud={handleSaveToCloudNow}
            onRestoreFromCloud={handleRestoreFromCloud}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onSwitchAccount={() => {
              setAuthError(null);
              setWelcomeStep('auth');
              setWelcomeOpen(true);
            }}
            onSignOut={handleSignOut}
          />

          <RepairModal
            open={repairModalOpen}
            editingOrder={editingRepair}
            onClose={() => {
              setRepairModalOpen(false);
              setEditingRepair(null);
            }}
            onSave={handleSaveRepair}
          />

          <ProductModal
            open={productModalOpen}
            editingProduct={editingProduct}
            onClose={() => {
              setProductModalOpen(false);
              setEditingProduct(null);
            }}
            onSave={handleSaveProduct}
          />

          <ScannerCheckoutModal
            open={scannerCheckoutOpen}
            items={scannerCart}
            productos={productos}
            historial={historial}
            onAddByCode={handleAddScannerCodeFromModal}
            onChangeQty={handleChangeScannerQty}
            onRemoveItem={handleRemoveScannerItem}
            onCancelSale={handleCancelScannerSale}
            onKeepScanning={() => setScannerCheckoutOpen(false)}
            onConfirmSale={handleConfirmScannerSale}
          />

          <EditSaleModal
            sale={editingSale}
            isDuplicate={
              editingSale ? detectarVentasDuplicadas(historial).has(editingSale) : false
            }
            productos={productos}
            onClose={() => setEditingSale(null)}
            onSave={handleSaveEditedSale}
            onDelete={handleDeleteEditedSale}
          />

          <ReceiptModal
            receipt={activeReceipt}
            onClose={() => setActiveReceipt(null)}
          />

          <ConfirmModal
            open={confirmState.open}
            title={confirmState.title}
            description={confirmState.description}
            onCancel={() => setConfirmState((prev) => ({...prev, open: false}))}
            onConfirm={confirmState.onConfirm}
          />
        </>
      )}

      <WelcomeAuthModal
        open={welcomeOpen || (sessionMode === 'pending' && conflictState === null)}
        step={welcomeStep}
        canDismiss={sessionMode !== 'pending'}
        loading={authLoading}
        statusMessage={authStatus}
        errorMessage={authError}
        onStart={() => {
          setAuthError(null);
          setWelcomeStep('auth');
        }}
        onBackToWelcome={() => {
          setAuthError(null);
          setWelcomeStep('welcome');
        }}
        onGoogleLogin={handleGoogleLogin}
        onContinueAsGuest={handleContinueAsGuest}
        onClose={() => setWelcomeOpen(false)}
        onNavigateLegal={navigateToLegal}
      />

      <CloudConflictModal
        open={conflictState !== null}
        userEmail={conflictState?.user.email || ''}
        cloudData={conflictState?.cloudData || null}
        localCounts={{
          productos: productos.length,
          reparaciones: reparaciones.length,
          historial: historial.length,
        }}
        busy={conflictBusy}
        onUseCloud={handleConfirmUseCloudData}
        onUploadLocalToCloud={handleConfirmUploadLocalToCloud}
        onCancel={() => {
          setConflictState(null);
          if (sessionMode === 'pending') {
            setWelcomeStep('auth');
            setWelcomeOpen(true);
          }
        }}
      />

      <OfflineIndicator />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

function formatSaleCount(cart: ScannerCartLine[]): string {
  const units = cart.reduce((s, x) => s + x.cantidad, 0);
  return `${units} ${units === 1 ? 'unidad' : 'unidades'}`;
}
