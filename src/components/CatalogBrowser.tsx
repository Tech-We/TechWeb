import {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Package,
  Search,
  XCircle,
} from 'lucide-react';
import type {CatalogProductItem} from '../types';
import {formatARS} from '../utils/format';
import {buildCatalogWhatsAppUrl} from '../utils/catalogPrint';

const PAGE_SIZE = 6;

interface CatalogBrowserProps {
  items: CatalogProductItem[];
  contact: string;
  onlyAvailable?: boolean;
}

export function normalizeCatalogCategory(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'Repuestos';
  const lower = trimmed.toLowerCase();
  if (lower === 'respuestas' || lower === 'repuestos' || lower === 'repuesto') {
    return 'Repuestos';
  }
  if (lower === 'accesorios' || lower === 'accesorio') {
    return 'Accesorios';
  }
  return trimmed;
}

function getPageTokens(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({length: total}, (_, idx) => idx + 1);
  }
  const tokens: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) tokens.push('ellipsis');
  for (let p = start; p <= end; p++) {
    tokens.push(p);
  }
  if (end < total - 1) tokens.push('ellipsis');
  tokens.push(total);
  return tokens;
}

export function CatalogBrowser({
  items,
  contact,
  onlyAvailable = true,
}: CatalogBrowserProps) {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('TODAS');
  const [currentPage, setCurrentPage] = useState(1);
  const [brokenImages, setBrokenImages] = useState<Record<string, string>>({});

  const normalizedItems = useMemo(
    () =>
      items.map((item) => ({
        ...item,
        categoria: normalizeCatalogCategory(item.categoria),
      })),
    [items],
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    normalizedItems.forEach((item) => {
      if (onlyAvailable && item.stock <= 0) return;
      if (item.categoria) set.add(item.categoria);
    });
    return ['TODAS', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'es'))];
  }, [normalizedItems, onlyAvailable]);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    return normalizedItems.filter((item) => {
      if (onlyAvailable && item.stock <= 0) return false;
      if (selectedCategory !== 'TODAS' && item.categoria !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.nombre.toLowerCase().includes(q) ||
        item.codigo.toLowerCase().includes(q) ||
        item.categoria.toLowerCase().includes(q)
      );
    });
  }, [normalizedItems, onlyAvailable, selectedCategory, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  useEffect(() => {
    setCurrentPage(1);
  }, [query, selectedCategory]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  const pageTokens = useMemo(
    () => getPageTokens(safePage, totalPages),
    [safePage, totalPages],
  );

  return (
    <div className="space-y-5 min-w-0">
      {/* Search & Category Tabs */}
      <div className="bg-white/85 backdrop-blur-md rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3.5 min-w-0">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar producto, repuesto o código..."
              className="w-full min-w-0 pl-10 pr-4 py-2.5 rounded-lg border border-slate-200 bg-white/80 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-teal-600"
            />
          </div>

          {categories.length > 8 && (
            <div className="md:w-56 shrink-0 min-w-0">
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                aria-label="Filtrar por categoría"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 bg-white/80 text-sm text-slate-800 focus:outline-none focus:bg-white focus:border-teal-600"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'TODAS' ? 'Todas las categorías' : cat}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {categories.length >= 2 && categories.length <= 8 && (
          <div className="flex flex-wrap items-center gap-2 max-w-full">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors max-w-full truncate cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100/90 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                >
                  {cat === 'TODAS' ? 'Todos' : cat}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Product Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white/85 backdrop-blur-md rounded-2xl border border-slate-200/80 py-14 px-6 text-center space-y-2">
          <Package className="w-10 h-10 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">
            No hay productos que coincidan con tu búsqueda.
          </p>
          <p className="text-xs text-slate-500">
            Probá quitando filtros o consultanos directamente por WhatsApp.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 min-w-0">
            {paginatedItems.map((item) => {
              const outOfStock = item.stock <= 0;
              const lowStock = item.stock > 0 && item.stock <= 2;
              const waText = `Hola! Quiero consultar por "${item.nombre}" que vi en el catálogo.`;
              const waHref = buildCatalogWhatsAppUrl(contact, waText);

              const hasValidImage =
                Boolean(item.imagen) && brokenImages[item.codigo] !== item.imagen;

              return (
                <article
                  key={item.codigo}
                  className={`group bg-white/88 backdrop-blur-md rounded-2xl border flex flex-col min-w-0 overflow-hidden transition-all duration-150 ${
                    outOfStock
                      ? 'border-slate-200/80 opacity-80'
                      : 'border-slate-200/85 hover:-translate-y-0.5 hover:shadow-md hover:border-teal-500/45'
                  }`}
                >
                  <div className="aspect-[4/3] w-full bg-gradient-to-br from-slate-100 via-slate-50 to-teal-50/40 border-b border-slate-100 overflow-hidden flex items-center justify-center shrink-0">
                    {hasValidImage ? (
                      <img
                        src={item.imagen}
                        alt={item.nombre}
                        loading="lazy"
                        onError={() =>
                          setBrokenImages((prev) => ({
                            ...prev,
                            [item.codigo]: item.imagen ?? '',
                          }))
                        }
                        className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-1.5 text-slate-400 px-4 text-center">
                        <Package className="w-8 h-8 stroke-[1.5]" />
                        <span className="text-[11px] font-medium">Sin imagen</span>
                      </div>
                    )}
                  </div>

                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4 min-w-0">
                    <div className="space-y-2.5 min-w-0">
                      <div className="flex items-center justify-between gap-2 text-xs min-w-0">
                        <span className="font-semibold text-teal-700 truncate min-w-0">
                          {item.categoria}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 shrink-0 max-w-[45%] truncate">
                          #{item.codigo}
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-slate-900 leading-snug break-words [overflow-wrap:anywhere]">
                        {item.nombre}
                      </h3>

                      <div className="flex items-center gap-1.5 text-xs font-medium min-w-0">
                        {outOfStock ? (
                          <>
                            <XCircle className="w-3.5 h-3.5 text-red-700 shrink-0" />
                            <span className="text-red-700">Sin stock por el momento</span>
                          </>
                        ) : lowStock ? (
                          <>
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                            <span className="text-amber-800">
                              Últimas {item.stock}{' '}
                              {item.stock === 1 ? 'unidad' : 'unidades'}
                            </span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <span className="text-emerald-700">
                              Disponible ({item.stock} un.)
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 min-w-0">
                      <div className="min-w-0">
                        <span className="block text-[11px] font-medium text-slate-500">
                          Precio
                        </span>
                        <span className="text-xl font-extrabold text-slate-900 tabular-nums break-words">
                          {formatARS(item.precio)}
                        </span>
                      </div>

                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 max-w-full"
                      >
                        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>Consultar</span>
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <nav
              aria-label="Paginación de productos"
              className="flex flex-wrap items-center justify-center gap-1.5 pt-2 max-w-full"
            >
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
                aria-label="Página anterior"
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white/85 backdrop-blur-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {pageTokens.map((token, idx) =>
                token === 'ellipsis' ? (
                  <span
                    key={`ellipsis-${idx}`}
                    className="w-8 h-9 inline-flex items-center justify-center text-xs font-semibold text-slate-500 select-none"
                  >
                    ...
                  </span>
                ) : (
                  <button
                    key={token}
                    type="button"
                    onClick={() => setCurrentPage(token)}
                    aria-current={token === safePage ? 'page' : undefined}
                    className={`min-w-9 h-9 px-2.5 inline-flex items-center justify-center rounded-lg text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                      token === safePage
                        ? 'bg-slate-900 text-white border border-slate-900'
                        : 'border border-slate-200 bg-white/85 backdrop-blur-sm text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {token}
                  </button>
                ),
              )}

              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
                aria-label="Página siguiente"
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white/85 backdrop-blur-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
