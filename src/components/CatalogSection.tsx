import {useEffect, useMemo, useRef, useState} from 'react';
import {
  Check,
  Cloud,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  MessageCircle,
  RefreshCw,
  Save,
  Store,
} from 'lucide-react';
import type {Product} from '../types';
import type {SessionMode} from './Sidebar';
import {
  DEFAULT_CATALOG_STORE_NAME,
  ensurePublicCatalogDoc,
  fetchPublicCatalogMeta,
  sanitizeProductForPublicCatalog,
  syncFullPublicCatalog,
} from '../utils/firestoreDb';
import {STORE_ADDRESS, STORE_CONTACT} from '../utils/thermalPrint';

const PUBLIC_ORIGIN_STORAGE_KEY = 'tech_public_catalog_origin_v1';

interface CatalogSectionProps {
  productos: Product[];
  sessionMode: SessionMode;
  cloudUid: string | null;
  onRequestGoogleLogin: () => void;
  onOpenCustomerView: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

function normalizeCustomBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const u = new URL(withProtocol);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    return `${u.origin}${u.pathname === '/' ? '' : u.pathname}${u.search}`;
  } catch {
    return '';
  }
}

function buildCatalogLinkForOrigin(originOrUrl: string, uid: string): string {
  const clean = originOrUrl.replace(/\/+$/, '');
  if (clean.includes('/catalogo/') || clean.includes('catalogo=')) {
    return clean;
  }
  return `${clean}/?catalogo=${uid}`;
}

export function CatalogSection({
  productos,
  sessionMode,
  cloudUid,
  onRequestGoogleLogin,
  onOpenCustomerView,
  onNotify,
}: CatalogSectionProps) {
  const [copied, setCopied] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);

  const [storeName, setStoreName] = useState(DEFAULT_CATALOG_STORE_NAME);
  const [address, setAddress] = useState(STORE_ADDRESS);
  const [contact, setContact] = useState(STORE_CONTACT);
  const [editingMeta, setEditingMeta] = useState(false);
  const [editingDomain, setEditingDomain] = useState(false);

  const isAiStudioPreviewHost =
    typeof window !== 'undefined' &&
    (window.location.hostname.startsWith('ais-dev-') ||
      window.location.hostname.startsWith('ais-pre-'));

  const [customPublicUrl, setCustomPublicUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(PUBLIC_ORIGIN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [publicOriginInput, setPublicOriginInput] = useState(customPublicUrl);

  const sanitizedItems = useMemo(
    () =>
      productos
        .map(sanitizeProductForPublicCatalog)
        .sort((a, b) => a.nombre.localeCompare(b.nombre)),
    [productos],
  );

  const shareableCatalogUrl = useMemo(() => {
    if (!cloudUid) return '';
    if (customPublicUrl) {
      return buildCatalogLinkForOrigin(customPublicUrl, cloudUid);
    }
    if (typeof window !== 'undefined') {
      return `${window.location.origin}/?catalogo=${cloudUid}`;
    }
    return '';
  }, [cloudUid, customPublicUrl]);

  const productosRef = useRef(productos);
  useEffect(() => {
    productosRef.current = productos;
  }, [productos]);

  useEffect(() => {
    if (sessionMode !== 'cloud' || !cloudUid) return;
    let active = true;
    void fetchPublicCatalogMeta(cloudUid)
      .then((meta) => {
        if (!active) return;
        if (!meta) {
          void syncFullPublicCatalog(cloudUid, productosRef.current).catch(() => undefined);
          return;
        }
        setStoreName(meta.storeName || DEFAULT_CATALOG_STORE_NAME);
        setAddress(meta.address || STORE_ADDRESS);
        setContact(meta.contact || STORE_CONTACT);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [sessionMode, cloudUid]);

  const availableCount = useMemo(
    () => sanitizedItems.filter((i) => i.stock > 0).length,
    [sanitizedItems],
  );

  const handleCopyLink = async () => {
    if (!shareableCatalogUrl) return;
    try {
      await navigator.clipboard.writeText(shareableCatalogUrl);
      setCopied(true);
      onNotify('success', 'Enlace del catálogo copiado para enviar a tus clientes.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      onNotify('error', 'No se pudo copiar automáticamente al portapapeles.');
    }
  };

  const handleSavePublicOrigin = () => {
    const trimmed = publicOriginInput.trim();
    if (!trimmed) {
      setCustomPublicUrl('');
      setEditingDomain(false);
      try {
        localStorage.removeItem(PUBLIC_ORIGIN_STORAGE_KEY);
      } catch {
        // ignore
      }
      onNotify('info', 'Se restauró el enlace automático de la aplicación.');
      return;
    }
    const normalized = normalizeCustomBaseUrl(trimmed);
    if (!normalized) {
      onNotify(
        'error',
        'Ingresá una URL válida (por ejemplo https://mi-catalogo.vercel.app).',
      );
      return;
    }
    setCustomPublicUrl(normalized);
    setPublicOriginInput(normalized);
    setEditingDomain(false);
    try {
      localStorage.setItem(PUBLIC_ORIGIN_STORAGE_KEY, normalized);
    } catch {
      // ignore
    }
    onNotify('success', 'Dominio público del catálogo guardado.');
  };

  const handleClearPublicUrl = () => {
    setCustomPublicUrl('');
    setPublicOriginInput('');
    setEditingDomain(false);
    try {
      localStorage.removeItem(PUBLIC_ORIGIN_STORAGE_KEY);
    } catch {
      // ignore
    }
    onNotify('info', 'Se restauró el enlace automático de la aplicación.');
  };

  const handleSyncCatalogNow = async () => {
    if (sessionMode !== 'cloud' || !cloudUid) {
      onRequestGoogleLogin();
      return;
    }
    setSyncing(true);
    try {
      await syncFullPublicCatalog(cloudUid, productos);
      onNotify(
        'success',
        `Catálogo actualizado con tu inventario (${productos.length} productos).`,
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : 'No se pudo sincronizar el catálogo público.',
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleOpenPreview = () => {
    if (sessionMode === 'cloud' && cloudUid) {
      void syncFullPublicCatalog(cloudUid, productos).catch(() => undefined);
    }
    onOpenCustomerView();
  };

  const handleSaveStoreMeta = async () => {
    if (sessionMode !== 'cloud' || !cloudUid) return;
    const cleanName = storeName.trim() || DEFAULT_CATALOG_STORE_NAME;
    setSavingMeta(true);
    try {
      await ensurePublicCatalogDoc(cloudUid, {
        storeName: cleanName,
        address: address.trim(),
        contact: contact.trim(),
      });
      setStoreName(cleanName);
      setEditingMeta(false);
      onNotify('success', 'Datos visibles del catálogo actualizados.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : 'No se pudieron guardar los datos del catálogo.',
      );
    } finally {
      setSavingMeta(false);
    }
  };

  const whatsappShareHref = shareableCatalogUrl
    ? `https://wa.me/?text=${encodeURIComponent(
        `¡Hola! Te comparto nuestro catálogo actualizado en tiempo real de ${storeName}: ${shareableCatalogUrl}`,
      )}`
    : '';

  return (
    <div className="space-y-6 min-w-0">
      {/* Header */}
      <div className="bg-white/90 backdrop-blur-sm rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 min-w-0">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 break-words">
            Catálogo para Clientes
          </h1>
          <p className="text-sm text-slate-600 mt-1 break-words">
            Compartí el enlace directo con tus clientes: ven solo tu catálogo interactivo, pueden consultar y cotizar por WhatsApp, y se sincroniza en tiempo real con tu inventario.
          </p>
        </div>

        {sessionMode === 'cloud' && cloudUid && (
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleSyncCatalogNow}
              disabled={syncing}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors max-w-full cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Sincronizando...' : 'Actualizar Catálogo'}</span>
            </button>

            <button
              type="button"
              onClick={handleOpenPreview}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors max-w-full cursor-pointer"
            >
              <ExternalLink className="w-4 h-4 text-teal-700 shrink-0" />
              <span>Vista previa cliente</span>
            </button>
          </div>
        )}
      </div>

      {/* Share Link / Cloud Status Panel */}
      {sessionMode === 'cloud' && cloudUid ? (
        <div className="bg-white/95 backdrop-blur-sm rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4 min-w-0 overflow-hidden">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 min-w-0">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="text-xs font-semibold tracking-wide text-teal-700">
                Enlace web público · Sincronizado en tiempo real
              </div>
              <p className="text-sm text-slate-600 break-words">
                Tus clientes entran directo desde su navegador (sin descargar archivos ni ver tu sistema, login, caja o costos), eligen productos, filtran categorías y se comunican directo por WhatsApp.
              </p>
            </div>

            {shareableCatalogUrl && (
              <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors max-w-full cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{copied ? 'Copiado' : 'Copiar enlace'}</span>
                </button>

                <a
                  href={whatsappShareHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors max-w-full"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Enviar por WhatsApp</span>
                </a>

                <a
                  href={shareableCatalogUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors max-w-full"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span>Abrir enlace</span>
                </a>
              </div>
            )}
          </div>

          {shareableCatalogUrl && (
            <div className="space-y-2 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 min-w-0 overflow-hidden">
                <Link2 className="w-4 h-4 text-teal-700 shrink-0 hidden sm:block" />
                <span className="font-mono text-xs text-slate-700 break-all sm:truncate min-w-0 flex-1 select-all">
                  {shareableCatalogUrl}
                </span>
                <span className="text-xs font-semibold text-slate-600 shrink-0">
                  {availableCount} disponibles de {sanitizedItems.length} productos
                </span>
              </div>

              {isAiStudioPreviewHost && !customPublicUrl && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed break-words">
                  Estás en la vista previa privada de desarrollo. Este enlace te sirve para probarlo ahora, pero para enviárselo a tus clientes externos (sin error 404 ni pedido de inicio de sesión) publicá/desplegá la app (desde AI Studio, Vercel o Firebase Hosting) y copiá el enlace desde la web publicada o pegá esa URL en <strong>Cambiar dominio</strong>.
                </div>
              )}
            </div>
          )}

          {/* Optional Custom Published Domain */}
          <div className="pt-2 border-t border-slate-100 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-600 min-w-0">
                <Globe className="w-4 h-4 text-teal-700 shrink-0" />
                <span className="break-words min-w-0">
                  {customPublicUrl
                    ? `Dominio personalizado activo: ${customPublicUrl}`
                    : 'Dominio del enlace: automático según la web actual'}
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {customPublicUrl && (
                  <button
                    type="button"
                    onClick={handleClearPublicUrl}
                    className="text-xs font-semibold text-slate-600 hover:text-red-700 cursor-pointer"
                  >
                    Restaurar automático
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditingDomain((v) => !v)}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                >
                  {editingDomain ? 'Cancelar' : 'Cambiar dominio'}
                </button>
              </div>
            </div>

            {editingDomain && (
              <div className="mt-3 flex flex-col sm:flex-row gap-2 bg-slate-50 border border-slate-200 rounded-lg p-3 min-w-0">
                <input
                  type="url"
                  value={publicOriginInput}
                  onChange={(e) => setPublicOriginInput(e.target.value)}
                  placeholder="https://tu-tienda.vercel.app"
                  className="flex-1 min-w-0 w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-teal-600"
                />
                <button
                  type="button"
                  onClick={handleSavePublicOrigin}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0 max-w-full cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                  <span>Guardar dominio</span>
                </button>
              </div>
            )}
          </div>

          {/* Storefront Visible Metadata Editor */}
          <div className="pt-2 border-t border-slate-100 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <div className="flex items-start sm:items-center gap-2 text-xs text-slate-600 min-w-0 flex-1">
                <Store className="w-4 h-4 text-teal-700 shrink-0 mt-0.5 sm:mt-0" />
                <span className="break-words [overflow-wrap:anywhere] min-w-0">
                  <strong className="text-slate-800">{storeName}</strong> · {address} · WhatsApp: {contact}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEditingMeta((v) => !v)}
                className="text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer shrink-0"
              >
                {editingMeta ? 'Cancelar' : 'Editar datos visibles'}
              </button>
            </div>

            {editingMeta && (
              <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5 min-w-0">
                <div className="min-w-0">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Nombre del comercio
                  </label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    maxLength={120}
                    className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Dirección
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    maxLength={160}
                    className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    WhatsApp / Contacto
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2 min-w-0">
                    <input
                      type="text"
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      maxLength={40}
                      className="flex-1 min-w-0 w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-teal-600"
                    />
                    <button
                      type="button"
                      onClick={handleSaveStoreMeta}
                      disabled={savingMeta}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-xs font-semibold shrink-0 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5 shrink-0" />
                      <span>{savingMeta ? '...' : 'Guardar'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-amber-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 min-w-0">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-700">
              <Cloud className="w-4 h-4 shrink-0" />
              <span>Conectá tu cuenta para generar tu enlace</span>
            </div>
            <p className="text-sm text-slate-700 break-words">
              Iniciá sesión con Google para obtener un enlace único para tus clientes. Así podrán ver el catálogo interactivo, consultar y pedir cotizaciones por WhatsApp con el inventario siempre sincronizado.
            </p>
          </div>
          <button
            type="button"
            onClick={onRequestGoogleLogin}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors max-w-full shrink-0 cursor-pointer"
          >
            <Cloud className="w-4 h-4 text-teal-400 shrink-0" />
            <span>Conectar con Google</span>
          </button>
        </div>
      )}
    </div>
  );
}
