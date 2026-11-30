import {useEffect, useState} from 'react';
import {ArrowLeft, RefreshCw, Store, Wrench} from 'lucide-react';
import type {CatalogProductItem, PublicCatalogMeta} from '../types';
import {
  DEFAULT_CATALOG_STORE_NAME,
  subscribePublicCatalog,
} from '../utils/firestoreDb';
import {
  OFFICIAL_LOGO_PATH,
  STORE_ADDRESS,
  STORE_CONTACT,
} from '../utils/thermalPrint';
import {buildCatalogWhatsAppUrl} from '../utils/catalogPrint';
import {CatalogBrowser} from './CatalogBrowser';
import {Logo3DBackground} from './Logo3DBackground';
import {RepairQuoteForm} from './RepairQuoteForm';

interface PublicCatalogPageProps {
  catalogUid: string;
  onBack?: () => void;
}

export function PublicCatalogPage({catalogUid, onBack}: PublicCatalogPageProps) {
  const [meta, setMeta] = useState<PublicCatalogMeta | null>(null);
  const [metaLoaded, setMetaLoaded] = useState(false);
  const [items, setItems] = useState<CatalogProductItem[]>([]);
  const [itemsLoaded, setItemsLoaded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setMetaLoaded(false);
    setItemsLoaded(false);
    setErrorMsg(null);

    const unsubscribe = subscribePublicCatalog(catalogUid, {
      onMeta: (nextMeta) => {
        setMeta(nextMeta);
        setMetaLoaded(true);
      },
      onItems: (nextItems) => {
        setItems(nextItems);
        setItemsLoaded(true);
      },
      onError: (err) => {
        setErrorMsg(err.message);
        setMetaLoaded(true);
        setItemsLoaded(true);
      },
    });

    return unsubscribe;
  }, [catalogUid]);

  const loading = !metaLoaded || !itemsLoaded;
  const storeName = meta?.storeName || DEFAULT_CATALOG_STORE_NAME;
  const address = meta?.address || STORE_ADDRESS;
  const contact = meta?.contact || STORE_CONTACT;

  useEffect(() => {
    const prevTitle = document.title;
    document.title = `${storeName} — Catálogo`;
    return () => {
      document.title = prevTitle;
    };
  }, [storeName]);

  const updatedLabel = meta?.updatedAtMs
    ? new Date(meta.updatedAtMs).toLocaleString('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const scrollToQuotes = () => {
    const el = document.getElementById('cotizar-reparacion');
    if (el) {
      el.scrollIntoView({behavior: 'smooth', block: 'start'});
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col relative overflow-x-clip">
      {/* 3D Interactive Brand Logo Background */}
      <Logo3DBackground fullScreen />

      {/* Storefront Header (clean, no address, phone, cotizar or PDF buttons) */}
      <header className="relative z-20 bg-slate-900/95 backdrop-blur-md text-white border-b border-slate-800 sticky top-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 sm:py-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 basis-44">
            <img
              src={OFFICIAL_LOGO_PATH}
              alt="TECH"
              referrerPolicy="no-referrer"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-cover bg-slate-950 border border-slate-700 shrink-0"
            />
            <span className="text-sm sm:text-lg font-bold tracking-tight text-white truncate">
              {storeName}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 max-w-full">
            {updatedLabel && (
              <span className="text-[11px] sm:text-xs font-medium text-slate-300 tabular-nums sm:whitespace-nowrap break-words">
                Actualizado: {updatedLabel}
              </span>
            )}

            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 max-w-full cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                <span>Volver al sistema</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 max-w-6xl w-full min-w-0 mx-auto px-3.5 sm:px-6 py-6 sm:py-10 space-y-6 sm:space-y-7 pb-24">
        {loading ? (
          <div className="bg-white/85 backdrop-blur-md rounded-2xl border border-slate-200 py-16 px-6 text-center space-y-3">
            <RefreshCw className="w-7 h-7 text-teal-600 animate-spin mx-auto" />
            <p className="text-sm font-semibold text-slate-700">
              Cargando catálogo actualizado...
            </p>
          </div>
        ) : errorMsg ? (
          <div className="bg-white/85 backdrop-blur-md rounded-2xl border border-red-200 py-12 px-6 text-center space-y-2">
            <p className="text-sm font-semibold text-red-700">
              No se pudo cargar este catálogo en este momento.
            </p>
            <p className="text-xs text-slate-500">
              Verificá tu conexión a internet e intentá nuevamente.
            </p>
          </div>
        ) : !meta ? (
          <div className="bg-white/85 backdrop-blur-md rounded-2xl border border-slate-200 py-14 px-6 text-center space-y-3">
            <Store className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-base font-bold text-slate-800">
              Catálogo no disponible todavía
            </p>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Este enlace aún no tiene productos publicados o fue desactivado por el comercio.
            </p>
          </div>
        ) : (
          <>
            {/* Transparent Storefront Hero Card */}
            <section className="bg-white/45 backdrop-blur-md rounded-2xl border border-slate-200/75 px-4 py-4 sm:px-8 sm:py-6 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 min-w-0">
                <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance] break-words min-w-0">
                  Catálogo de Productos y Repuestos
                </h1>

                <button
                  type="button"
                  onClick={scrollToQuotes}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors w-full sm:w-auto sm:whitespace-nowrap text-center shrink-0 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                  <span>Solicitar cotización de reparación</span>
                </button>
              </div>
            </section>

            {/* Product Catalog Grid */}
            <CatalogBrowser items={items} contact={contact} />

            {/* Repair Quote Request Section */}
            <RepairQuoteForm
              id="cotizar-reparacion"
              storeName={storeName}
              contact={contact}
            />
          </>
        )}
      </main>

      <footer className="relative z-10 border-t border-slate-200/80 bg-white/75 backdrop-blur-md pt-4 pb-20 sm:py-4 px-4 text-center text-xs text-slate-500 break-words [overflow-wrap:anywhere]">
        {storeName} · {address} · Contacto: {contact}
      </footer>

      {/* Floating WhatsApp Bubble */}
      {!loading && meta && (
        <a
          href={buildCatalogWhatsAppUrl(
            contact,
            `Hola! Estuve viendo el catálogo de ${storeName} y quiero hacer una consulta.`,
          )}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Consultar por WhatsApp"
          title="Consultar por WhatsApp"
          className="fixed bottom-5 right-5 z-40 w-14 h-14 rounded-full bg-[#25D366] hover:bg-[#1ebe5d] text-white shadow-lg shadow-emerald-950/25 flex items-center justify-center transition-transform duration-150 hover:scale-105 active:scale-95"
        >
          <svg
            viewBox="0 0 24 24"
            fill="currentColor"
            className="w-7 h-7"
            aria-hidden="true"
          >
            <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.375c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.438 1.344-2 1.422-.516.078-1.172.109-1.891-.125-.438-.141-1-.328-1.719-.641-3.016-1.297-4.984-4.344-5.141-4.547-.141-.203-1.219-1.625-1.219-3.094 0-1.469.766-2.188 1.047-2.484.281-.297.609-.375.813-.375.203 0 .406 0 .578.016.188 0 .438-.078.688.516.25.609.859 2.094.938 2.25.078.156.125.344.031.547-.094.203-.156.328-.313.5-.156.172-.328.391-.469.516-.156.156-.313.328-.141.641.172.313.781 1.281 1.672 2.078 1.156 1.031 2.125 1.344 2.438 1.5.313.156.484.125.672-.078.188-.203.781-.906.984-1.219.203-.313.406-.266.688-.156.281.109 1.797.844 2.109 1 .313.156.516.234.594.359.078.125.078.734-.172 1.438z" />
          </svg>
        </a>
      )}
    </div>
  );
}
