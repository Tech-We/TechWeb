import type {CatalogProductItem} from '../types';
import {formatARS} from './format';
import {
  OFFICIAL_LOGO_PATH,
  prepararLogoWatermark,
  STORE_ADDRESS,
  STORE_CONTACT,
} from './thermalPrint';

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatWhatsAppPhone(rawContact: string): string {
  let digits = String(rawContact || '').replace(/\D+/g, '');
  if (!digits) return '5493814564813';
  digits = digits.replace(/^0+/, '');
  if (!digits) return '5493814564813';
  if (digits.startsWith('54')) return digits;
  if (digits.length === 10) return `549${digits}`;
  return digits;
}

export function buildCatalogWhatsAppUrl(
  contact: string,
  message: string,
): string {
  const phone = formatWhatsAppPhone(contact);
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function getCatalogRouteFromLocation(
  pathname: string,
  search: string,
): string | null {
  const cleanPath = pathname.replace(/\/+$/, '');
  const match = cleanPath.match(/^\/catalogo\/([a-zA-Z0-9_-]{1,128})$/);
  if (match && match[1]) {
    return match[1];
  }
  const params = new URLSearchParams(search);
  const queryCatalog = params.get('catalogo');
  if (queryCatalog && /^[a-zA-Z0-9_-]{1,128}$/.test(queryCatalog)) {
    return queryCatalog;
  }
  return null;
}

export async function imprimirCatalogoClientes(params: {
  items: CatalogProductItem[];
  storeName: string;
  address: string;
  contact: string;
  onlyAvailable?: boolean;
}): Promise<void> {
  const filtered = params.onlyAvailable
    ? params.items.filter((i) => i.stock > 0)
    : params.items;

  let logoUrl = OFFICIAL_LOGO_PATH;
  try {
    logoUrl = await prepararLogoWatermark();
  } catch {
    logoUrl = OFFICIAL_LOGO_PATH;
  }

  const grouped = new Map<string, CatalogProductItem[]>();
  filtered.forEach((item) => {
    const cat = item.categoria || 'General';
    const list = grouped.get(cat) || [];
    list.push(item);
    grouped.set(cat, list);
  });

  const sortedCategories = Array.from(grouped.keys()).sort((a, b) =>
    a.localeCompare(b),
  );

  const nowStr = new Date().toLocaleDateString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const sectionsHtml =
    sortedCategories.length === 0
      ? '<p style="text-align:center;color:#64748b;padding:24px 0;">No hay productos para mostrar en este catálogo.</p>'
      : sortedCategories
          .map((cat) => {
            const rows = (grouped.get(cat) || [])
              .slice()
              .sort((a, b) => a.nombre.localeCompare(b.nombre))
              .map((item) => {
                const stockLabel =
                  item.stock <= 0
                    ? '<span class="badge badge-out">Sin stock</span>'
                    : item.stock <= 2
                      ? `<span class="badge badge-low">Últimas ${item.stock} un.</span>`
                      : `<span class="badge badge-ok">Disponible (${item.stock} un.)</span>`;
                return `
                  <tr>
                    <td>
                      <div class="prod-name">${escapeHtml(item.nombre)}</div>
                      <div class="prod-sku">Cód: ${escapeHtml(item.codigo)}</div>
                    </td>
                    <td class="col-stock">${stockLabel}</td>
                    <td class="col-price">${escapeHtml(formatARS(item.precio))}</td>
                  </tr>
                `;
              })
              .join('');

            return `
              <section class="cat-block">
                <h2>${escapeHtml(cat)}</h2>
                <table>
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th class="col-stock">Disponibilidad</th>
                      <th class="col-price">Precio</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${rows}
                  </tbody>
                </table>
              </section>
            `;
          })
          .join('');

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(`<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <title>Catálogo — ${escapeHtml(params.storeName)}</title>
    <style>
      @page {
        size: A4 portrait;
        margin: 14mm;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 0;
        font-family: 'Inter', system-ui, -apple-system, sans-serif;
        color: #0f172a;
        background: #ffffff;
        font-size: 12px;
        line-height: 1.45;
      }
      .header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px 16px;
        border-bottom: 2px solid #0d9488;
        padding-bottom: 12px;
        margin-bottom: 18px;
      }
      .brand-wrap {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
        flex: 1 1 auto;
      }
      .logo {
        width: 56px;
        height: 56px;
        object-fit: contain;
        border-radius: 10px;
        flex-shrink: 0;
      }
      h1 {
        margin: 0;
        font-size: 18px;
        font-weight: 800;
        color: #0f172a;
        overflow-wrap: anywhere;
      }
      .subtitle {
        font-size: 11px;
        color: #475569;
        margin-top: 2px;
      }
      .meta {
        text-align: right;
        font-size: 11px;
        color: #334155;
      }
      .cat-block {
        margin-bottom: 18px;
        break-inside: avoid-page;
      }
      h2 {
        margin: 0 0 6px 0;
        font-size: 12px;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: #0f766e;
        background: #f0fdfa;
        padding: 5px 10px;
        border-left: 3px solid #0d9488;
        border-radius: 4px;
        overflow-wrap: anywhere;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        table-layout: fixed;
      }
      th {
        text-align: left;
        font-size: 10px;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: #64748b;
        padding: 5px 8px;
        border-bottom: 1px solid #cbd5e1;
      }
      td {
        padding: 7px 8px;
        border-bottom: 1px solid #e2e8f0;
        vertical-align: middle;
      }
      .prod-name {
        font-weight: 600;
        color: #0f172a;
        overflow-wrap: anywhere;
      }
      .prod-sku {
        font-size: 10px;
        color: #64748b;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        overflow-wrap: anywhere;
      }
      .col-stock {
        width: 140px;
        text-align: center;
      }
      .col-price {
        width: 110px;
        text-align: right;
        font-weight: 800;
        font-size: 13px;
        color: #0f172a;
        white-space: nowrap;
      }
      .badge {
        display: inline-block;
        padding: 2px 7px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 700;
      }
      .badge-ok { background: #dcfce7; color: #166534; }
      .badge-low { background: #fef3c7; color: #92400e; }
      .badge-out { background: #fee2e2; color: #991b1b; }
      .footer {
        margin-top: 20px;
        padding-top: 10px;
        border-top: 1px dashed #94a3b8;
        text-align: center;
        font-size: 11px;
        color: #475569;
        overflow-wrap: anywhere;
      }
    </style>
  </head>
  <body>
    <div class="header">
      <div class="brand-wrap">
        <img src="${escapeHtml(logoUrl)}" alt="TECH" class="logo" />
        <div>
          <h1>${escapeHtml(params.storeName)}</h1>
          <div class="subtitle">Catálogo de Productos y Repuestos</div>
        </div>
      </div>
      <div class="meta">
        <div><strong>Actualizado:</strong> ${escapeHtml(nowStr)}</div>
        <div><strong>Productos:</strong> ${filtered.length}</div>
      </div>
    </div>

    ${sectionsHtml}

    <div class="footer">
      <div><strong>DIRECCIÓN:</strong> ${escapeHtml(params.address || STORE_ADDRESS)} · <strong>CONTACTO / WHATSAPP:</strong> ${escapeHtml(params.contact || STORE_CONTACT)}</div>
      <div style="margin-top:3px;">Precios y disponibilidad sujetos a stock al momento de la compra.</div>
    </div>
  </body>
</html>`);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1500);
    }
  }, 250);
}

async function loadHeaderLogoDataUrl(): Promise<string> {
  try {
    const res = await fetch(OFFICIAL_LOGO_PATH);
    if (!res.ok) return '';
    const blob = await res.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

export async function descargarCatalogoHtmlVivo(params: {
  items: CatalogProductItem[];
  storeName: string;
  address: string;
  contact: string;
  catalogUid: string | null;
  projectId: string;
  databaseId: string;
  filename?: string;
}): Promise<void> {
  let watermarkLogo = '';
  let headerLogo = '';
  try {
    const [wm, hd] = await Promise.all([
      prepararLogoWatermark().catch(() => ''),
      loadHeaderLogoDataUrl(),
    ]);
    watermarkLogo = wm.startsWith('data:') ? wm : '';
    headerLogo = hd.startsWith('data:') ? hd : watermarkLogo;
  } catch {
    watermarkLogo = '';
    headerLogo = '';
  }

  const safeDataJson = JSON.stringify({
    catalogUid: params.catalogUid || '',
    projectId: params.projectId,
    databaseId: params.databaseId,
    storeName: params.storeName,
    address: params.address || STORE_ADDRESS,
    contact: params.contact || STORE_CONTACT,
    watermarkLogo,
    headerLogo,
    items: params.items,
  }).replace(/</g, '\\u003c');

  const html = `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(params.storeName)} — Catálogo</title>
    <style>
      :root {
        --bg: #f8fafc;
        --card: rgba(255, 255, 255, 0.94);
        --ink: #0f172a;
        --muted: #64748b;
        --border: #e2e8f0;
        --teal: #0d9488;
        --teal-dark: #0f766e;
      }
      * { box-sizing: border-box; }
      html, body {
        max-width: 100%;
        overflow-x: clip;
      }
      body {
        margin: 0;
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        background: var(--bg);
        color: var(--ink);
        min-height: 100vh;
        display: flex;
        flex-direction: column;
      }
      .bg-3d {
        position: fixed;
        inset: 0;
        z-index: 0;
        pointer-events: none;
        user-select: none;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
      }
      .bg-3d-stage {
        position: relative;
        width: min(540px, 82vw);
        aspect-ratio: 873 / 515;
        transform: perspective(680px) rotateY(15deg) rotateX(-10deg) scale(0.94);
        transform-style: preserve-3d;
        transition: transform 0.3s ease-out;
      }
      .bg-3d-back {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: contain;
        opacity: 0.07;
        filter: blur(2px);
        transform: translate3d(12px, 16px, -28px);
      }
      .bg-3d-front {
        position: relative;
        width: 100%;
        height: 100%;
        object-fit: contain;
        opacity: 0.17;
        filter: drop-shadow(10px 15px 20px rgba(15, 23, 42, 0.24));
        transform: translateZ(12px);
      }
      header {
        position: sticky;
        top: 0;
        z-index: 20;
        background: rgba(15, 23, 42, 0.95);
        backdrop-filter: blur(10px);
        color: #ffffff;
        border-bottom: 1px solid #1e293b;
        padding: 12px 16px;
      }
      .wrap { max-width: 1120px; margin: 0 auto; width: 100%; min-width: 0; }
      .head-flex {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px 16px;
      }
      .brand-lockup {
        display: flex;
        align-items: center;
        gap: 10px;
        flex: 1 1 180px;
        min-width: 0;
      }
      .brand-logo {
        width: 38px;
        height: 38px;
        border-radius: 10px;
        object-fit: cover;
        background: #020617;
        border: 1px solid #334155;
        flex-shrink: 0;
      }
      h1 {
        margin: 0;
        font-size: clamp(15px, 2.5vw, 18px);
        font-weight: 700;
        letter-spacing: -0.01em;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        min-width: 0;
      }
      .head-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; max-width: 100%; }
      .btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 9px 14px;
        border-radius: 8px;
        font-size: 12px;
        font-weight: 600;
        border: 1px solid transparent;
        cursor: pointer;
        text-decoration: none;
        white-space: nowrap;
        max-width: 100%;
        text-align: center;
        transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
      }
      .btn-dark { background: #1e293b; border-color: #334155; color: #f8fafc; }
      .btn-dark:hover { background: #334155; }
      .btn-navy { background: #0f172a; color: #ffffff; }
      .btn-navy:hover { background: #1e293b; }
      .btn-teal { background: var(--teal); color: #ffffff; }
      .btn-teal:hover { background: var(--teal-dark); }
      main { position: relative; z-index: 10; flex: 1; padding: 24px 14px 96px; min-width: 0; }
      .stack { display: flex; flex-direction: column; gap: 22px; min-width: 0; }
      .hero-card {
        background: rgba(255, 255, 255, 0.46);
        backdrop-filter: blur(10px);
        border: 1px solid rgba(226, 232, 240, 0.78);
        border-radius: 16px;
        padding: 18px 20px;
        display: flex;
        flex-direction: column;
        gap: 14px;
        min-width: 0;
      }
      @media (min-width: 640px) {
        main { padding: 28px 16px 96px; }
        .stack { gap: 26px; }
        .hero-card { padding: 22px 26px; }
      }
      .hero-top {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px 18px;
        min-width: 0;
      }
      .hero-card h2 {
        margin: 0;
        font-size: clamp(20px, 3vw, 28px);
        font-weight: 700;
        letter-spacing: -0.02em;
        color: var(--ink);
        overflow-wrap: anywhere;
        min-width: 0;
      }
      .head-updated {
        font-size: 12px;
        font-weight: 500;
        color: #cbd5e1;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow-wrap: anywhere;
      }
      .hero-actions {
        display: flex;
        justify-content: flex-end;
        max-width: 100%;
      }
      @media (max-width: 640px) {
        .hero-actions { justify-content: flex-start; width: 100%; }
        .hero-actions .btn { width: 100%; white-space: normal; }
        .head-updated { font-size: 11px; white-space: normal; }
      }
      .toolbar {
        background: rgba(255, 255, 255, 0.86);
        backdrop-filter: blur(10px);
        border: 1px solid rgba(226, 232, 240, 0.85);
        border-radius: 16px;
        padding: 16px;
        display: flex;
        flex-direction: column;
        gap: 12px;
        min-width: 0;
      }
      .toolbar-top {
        display: flex;
        flex-direction: column;
        gap: 10px;
        min-width: 0;
      }
      @media (min-width: 768px) {
        .toolbar-top { flex-direction: row; align-items: center; }
        .toolbar-top select { width: 220px; flex-shrink: 0; }
      }
      .cat-tabs {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        max-width: 100%;
        padding-top: 2px;
      }
      .cat-tab {
        padding: 6px 14px;
        border-radius: 8px;
        border: none;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        background: #f1f5f9;
        color: #334155;
      }
      .cat-tab:hover { background: #e2e8f0; color: #0f172a; }
      .cat-tab.active { background: #0f172a; color: #ffffff; }
      input[type="text"], input[type="tel"], select {
        width: 100%;
        min-width: 0;
        padding: 10px 12px;
        border-radius: 8px;
        border: 1px solid var(--border);
        background: rgba(255, 255, 255, 0.85);
        font-size: 13px;
        color: var(--ink);
        outline: none;
      }
      input[type="text"]:focus, input[type="tel"]:focus, select:focus { background: #ffffff; border-color: var(--teal); }
      .pagination {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: 6px;
        margin-top: 20px;
        max-width: 100%;
      }
      .page-btn {
        min-width: 36px;
        height: 36px;
        padding: 0 10px;
        border-radius: 8px;
        border: 1px solid var(--border);
        background: rgba(255, 255, 255, 0.88);
        backdrop-filter: blur(8px);
        color: #334155;
        font-size: 12px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .page-btn:hover:not(:disabled) { background: #f1f5f9; }
      .page-btn.active { background: #0f172a; border-color: #0f172a; color: #ffffff; }
      .page-btn:disabled { opacity: 0.4; cursor: not-allowed; }
      .page-dots { width: 28px; text-align: center; font-size: 12px; font-weight: 600; color: #94a3b8; }
      .wa-bubble {
        position: fixed;
        right: 20px;
        bottom: 20px;
        z-index: 40;
        width: 56px;
        height: 56px;
        border-radius: 9999px;
        background: #25D366;
        color: #ffffff;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 10px 25px -5px rgba(6, 78, 59, 0.35);
        text-decoration: none;
        transition: transform 0.15s ease, background-color 0.15s ease;
      }
      .wa-bubble:hover { background: #1ebe5d; transform: scale(1.06); }
      .wa-bubble svg { width: 28px; height: 28px; }
      .grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; min-width: 0; }
      @media (min-width: 640px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; } }
      @media (min-width: 1024px) { .grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
      .card {
        background: var(--card);
        backdrop-filter: blur(8px);
        border: 1px solid var(--border);
        border-radius: 16px;
        padding: 18px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 14px;
        min-width: 0;
        overflow: hidden;
        transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
      }
      .card > div { min-width: 0; }
      .card:hover {
        transform: translateY(-2px);
        box-shadow: 0 10px 24px -12px rgba(15, 23, 42, 0.18);
        border-color: rgba(13, 148, 136, 0.45);
      }
      .card.out { opacity: 0.78; }
      .card.out:hover { transform: none; box-shadow: none; }
      .card-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-width: 0; }
      .cat { font-size: 12px; font-weight: 600; color: var(--teal-dark); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .sku { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: #94a3b8; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex-shrink: 0; }
      .prod-name { margin: 8px 0 6px; font-size: 16px; font-weight: 700; line-height: 1.35; overflow-wrap: anywhere; word-break: break-word; }
      .stock-line { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; }
      .s-ok { color: #047857; }
      .s-low { color: #b45309; }
      .s-out { color: #b91c1c; }
      .card-bottom {
        border-top: 1px solid #f1f5f9;
        padding-top: 12px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        min-width: 0;
      }
      .card-bottom > div { min-width: 0; }
      .price-lbl { display: block; font-size: 11px; font-weight: 500; color: #94a3b8; }
      .price { font-size: 20px; font-weight: 800; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
      .empty {
        background: var(--card);
        border: 1px solid var(--border);
        border-radius: 16px;
        padding: 40px 20px;
        text-align: center;
        color: var(--muted);
        font-size: 14px;
      }
      .quote-section {
        background: var(--card);
        backdrop-filter: blur(8px);
        border: 1px solid var(--border);
        border-radius: 16px;
        padding: 18px;
        display: flex;
        flex-direction: column;
        gap: 18px;
        min-width: 0;
        overflow: hidden;
      }
      @media (min-width: 640px) {
        .quote-section { padding: 28px; gap: 20px; }
      }
      .quote-head { border-bottom: 1px solid #f1f5f9; padding-bottom: 16px; min-width: 0; }
      .quote-kicker { font-size: 12px; font-weight: 600; color: var(--teal-dark); margin-bottom: 4px; }
      .quote-head h2 { margin: 0 0 6px; font-size: clamp(18px, 3vw, 22px); font-weight: 700; letter-spacing: -0.01em; overflow-wrap: anywhere; }
      .quote-head p { margin: 0; font-size: 14px; color: #475569; overflow-wrap: anywhere; }
      .issue-chips { display: flex; flex-wrap: wrap; gap: 8px; min-width: 0; }
      .issue-btn {
        padding: 8px 13px;
        border-radius: 8px;
        border: none;
        background: #f1f5f9;
        color: #334155;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        max-width: 100%;
        text-align: left;
      }
      .issue-btn.active { background: #0f172a; color: #ffffff; }
      .quote-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; min-width: 0; }
      .quote-grid > div { min-width: 0; }
      @media (min-width: 640px) { .quote-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .field-lbl { display: block; font-size: 12px; font-weight: 600; color: #334155; margin-bottom: 6px; }
      .quote-err { color: #b91c1c; font-size: 12px; font-weight: 600; margin: 0; display: none; overflow-wrap: anywhere; }
      .quote-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; min-width: 0; }
      .quote-note { font-size: 12px; color: var(--muted); margin: 0; min-width: 0; overflow-wrap: anywhere; }
      .quote-actions { display: flex; flex-wrap: wrap; gap: 8px; max-width: 100%; }
      @media (max-width: 640px) {
        .quote-actions { width: 100%; }
        .quote-actions .btn { width: 100%; white-space: normal; }
      }
      footer {
        position: relative;
        z-index: 10;
        border-top: 1px solid var(--border);
        background: rgba(255, 255, 255, 0.92);
        backdrop-filter: blur(8px);
        padding: 16px;
        text-align: center;
        font-size: 12px;
        color: var(--muted);
        overflow-wrap: anywhere;
      }
      @media (max-width: 640px) {
        .hide-sm { display: none !important; }
        footer { padding-bottom: 84px; }
      }
      @media print {
        .bg-3d, .head-actions, .toolbar, .quote-section, .card-bottom a, .hero-actions, .pagination, .wa-bubble { display: none !important; }
        body { background: #ffffff; }
      }
    </style>
  </head>
  <body>
    <div class="bg-3d" id="bg-3d-wrap" aria-hidden="true" style="display:none;">
      <div class="bg-3d-stage" id="bg-3d-stage">
        <img class="bg-3d-back" id="bg-3d-back" alt="" draggable="false" />
        <img class="bg-3d-front" id="bg-3d-front" alt="" draggable="false" />
      </div>
    </div>

    <header>
      <div class="wrap head-flex">
        <div class="brand-lockup">
          <img class="brand-logo" id="brand-logo" alt="TECH" style="display:none;" />
          <h1 id="store-title"></h1>
        </div>
        <div class="head-actions">
          <span class="head-updated" id="updated-label"></span>
        </div>
      </div>
    </header>

    <main>
      <div class="wrap stack">
        <section class="hero-card">
          <div class="hero-top">
            <h2>Catálogo de Productos y Repuestos</h2>
            <div class="hero-actions">
              <button type="button" class="btn btn-navy" onclick="scrollToQuotes()">Solicitar cotización de reparación</button>
            </div>
          </div>
        </section>

        <div class="toolbar">
          <div class="toolbar-top">
            <input type="text" id="search-input" placeholder="Buscar producto, repuesto o código..." oninput="onSearchInput()" />
            <select id="cat-select" onchange="onSelectCategory(this.value)" aria-label="Filtrar por categoría" style="display:none;"></select>
          </div>
          <div class="cat-tabs" id="cat-tabs"></div>
        </div>

        <div id="catalog-container"></div>

        <section class="quote-section" id="cotizar-reparacion" aria-labelledby="quote-heading">
          <div class="quote-head">
            <div class="quote-kicker">Servicio Técnico</div>
            <h2 id="quote-heading">Solicitar cotización de reparación</h2>
            <p>Indicanos qué equipo necesitás reparar y cuál es la falla. Te respondemos por WhatsApp con el presupuesto estimado y demora.</p>
          </div>

          <div>
            <span class="field-lbl">¿Qué problema presenta el equipo?</span>
            <div class="issue-chips" id="issue-chips"></div>
          </div>

          <div class="quote-grid">
            <div>
              <label class="field-lbl" for="q-name">Tu nombre *</label>
              <input type="text" id="q-name" maxlength="100" placeholder="Ej. Lucas Gómez" />
            </div>
            <div>
              <label class="field-lbl" for="q-device">Equipo / Marca y modelo *</label>
              <input type="text" id="q-device" maxlength="120" placeholder="Ej. iPhone 13, Samsung A54, Notebook Lenovo" />
            </div>
            <div>
              <label class="field-lbl" for="q-phone">Tu WhatsApp / Teléfono (opcional)</label>
              <input type="tel" id="q-phone" maxlength="40" placeholder="Ej. 381 555 1234" />
            </div>
            <div>
              <label class="field-lbl" for="q-details">Detalle adicional (opcional)</label>
              <input type="text" id="q-details" maxlength="240" placeholder="Ej. Se golpeó la pantalla, no da imagen pero vibra" />
            </div>
          </div>

          <p class="quote-err" id="quote-err" role="alert"></p>

          <div class="quote-foot">
            <p class="quote-note">Sin compromiso · Diagnóstico y presupuesto directo con el taller.</p>
            <div class="quote-actions">
              <a class="btn btn-teal" id="btn-send-quote" target="_blank" rel="noopener noreferrer" onclick="return handleSendQuote(event)">Enviar cotización por WhatsApp</a>
            </div>
          </div>
        </section>
      </div>
    </main>

    <footer id="store-footer"></footer>

    <a class="wa-bubble" id="btn-wa-main" target="_blank" rel="noopener noreferrer" aria-label="Consultar por WhatsApp" title="Consultar por WhatsApp">
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.375c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.438 1.344-2 1.422-.516.078-1.172.109-1.891-.125-.438-.141-1-.328-1.719-.641-3.016-1.297-4.984-4.344-5.141-4.547-.141-.203-1.219-1.625-1.219-3.094 0-1.469.766-2.188 1.047-2.484.281-.297.609-.375.813-.375.203 0 .406 0 .578.016.188 0 .438-.078.688.516.25.609.859 2.094.938 2.25.078.156.125.344.031.547-.094.203-.156.328-.313.5-.156.172-.328.391-.469.516-.156.156-.313.328-.141.641.172.313.781 1.281 1.672 2.078 1.156 1.031 2.125 1.344 2.438 1.5.313.156.484.125.672-.078.188-.203.781-.906.984-1.219.203-.313.406-.266.688-.156.281.109 1.797.844 2.109 1 .313.156.516.234.594.359.078.125.078.734-.172 1.438z" />
      </svg>
    </a>

    <script>
      var DATA = ${safeDataJson};
      var PAGE_SIZE = 6;
      var currentPage = 1;
      var ISSUES = [
        'Pantalla / Módulo',
        'Cambio de batería',
        'Pin de carga',
        'No enciende',
        'Mojado / Limpieza',
        'Otro servicio'
      ];
      var selectedIssue = ISSUES[0];

      function esc(str) {
        return String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      function formatARS(n) {
        return '$ ' + Math.round(Number(n) || 0).toLocaleString('es-AR');
      }

      function formatWaPhone(raw) {
        var digits = String(raw || '').replace(/\\D+/g, '');
        if (!digits) return '5493814564813';
        if (digits.indexOf('54') === 0) return digits;
        if (digits.length === 10) return '549' + digits;
        return digits;
      }

      function buildWaUrl(msg) {
        return 'https://wa.me/' + formatWaPhone(DATA.contact) + '?text=' + encodeURIComponent(msg);
      }

      function scrollToQuotes() {
        var el = document.getElementById('cotizar-reparacion');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }

      function initLogos() {
        if (DATA.headerLogo) {
          var bl = document.getElementById('brand-logo');
          bl.src = DATA.headerLogo;
          bl.style.display = 'block';
        }
        if (DATA.watermarkLogo) {
          document.getElementById('bg-3d-back').src = DATA.watermarkLogo;
          document.getElementById('bg-3d-front').src = DATA.watermarkLogo;
          document.getElementById('bg-3d-wrap').style.display = 'flex';
          var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          if (!reduced) {
            var stage = document.getElementById('bg-3d-stage');
            var scheduled = false;
            window.addEventListener('mousemove', function (e) {
              if (scheduled) return;
              scheduled = true;
              var cx = e.clientX;
              var cy = e.clientY;
              window.requestAnimationFrame(function () {
                scheduled = false;
                var nx = cx / Math.max(1, window.innerWidth) - 0.5;
                var ny = cy / Math.max(1, window.innerHeight) - 0.5;
                var rx = (-10 - ny * 8).toFixed(2);
                var ry = (15 + nx * 10).toFixed(2);
                stage.style.transform = 'perspective(680px) rotateY(' + ry + 'deg) rotateX(' + rx + 'deg) scale(0.94)';
              });
            }, { passive: true });
          }
        }
      }

      function renderIssueChips() {
        var wrap = document.getElementById('issue-chips');
        var html = '';
        for (var i = 0; i < ISSUES.length; i++) {
          var label = ISSUES[i];
          var cls = label === selectedIssue ? 'issue-btn active' : 'issue-btn';
          html += '<button type="button" class="' + cls + '" onclick="selectIssue(' + i + ')">' + esc(label) + '</button>';
        }
        wrap.innerHTML = html;
      }

      function selectIssue(idx) {
        selectedIssue = ISSUES[idx] || ISSUES[0];
        renderIssueChips();
        updateQuoteHref();
      }

      function buildQuoteMessage() {
        var name = (document.getElementById('q-name').value || '').trim();
        var dev = (document.getElementById('q-device').value || '').trim();
        var phone = (document.getElementById('q-phone').value || '').trim();
        var det = (document.getElementById('q-details').value || '').trim();
        var lines = [
          'Hola ' + (DATA.storeName || 'TECH') + '! Quiero solicitar una cotización de reparación:',
          '• Equipo: ' + (dev || '(sin especificar)'),
          '• Servicio / Falla: ' + selectedIssue
        ];
        if (name) lines.push('• Nombre: ' + name);
        if (phone) lines.push('• Teléfono de contacto: ' + phone);
        if (det) lines.push('• Detalle: ' + det);
        return lines.join('\\n');
      }

      function updateQuoteHref() {
        document.getElementById('btn-send-quote').href = buildWaUrl(buildQuoteMessage());
      }

      function handleSendQuote(e) {
        var name = (document.getElementById('q-name').value || '').trim();
        var dev = (document.getElementById('q-device').value || '').trim();
        var errEl = document.getElementById('quote-err');
        if (!name || !dev) {
          if (e && e.preventDefault) e.preventDefault();
          errEl.textContent = 'Ingresá tu nombre y el modelo del equipo para enviar la cotización.';
          errEl.style.display = 'block';
          return false;
        }
        errEl.style.display = 'none';
        updateQuoteHref();
        return true;
      }

      function normalizeCategory(raw) {
        var t = String(raw || '').trim();
        if (!t) return 'Repuestos';
        var low = t.toLowerCase();
        if (low === 'respuestas' || low === 'repuestos' || low === 'repuesto') return 'Repuestos';
        if (low === 'accesorios' || low === 'accesorio') return 'Accesorios';
        return t;
      }

      function onSearchInput() {
        currentPage = 1;
        renderGrid();
      }

      function onSelectCategory(val) {
        document.getElementById('cat-select').value = val;
        currentPage = 1;
        renderCategoryTabs();
        renderGrid();
      }

      function goToPage(page) {
        currentPage = page;
        renderGrid();
      }

      function renderCategoryTabs() {
        var sel = document.getElementById('cat-select');
        var tabsEl = document.getElementById('cat-tabs');
        var current = sel.value || 'TODAS';
        var opts = sel.options;
        if (opts.length < 2 || opts.length > 8) {
          tabsEl.style.display = 'none';
          sel.style.display = opts.length > 8 ? 'block' : 'none';
          return;
        }
        sel.style.display = 'none';
        tabsEl.style.display = 'flex';
        var html = '';
        for (var i = 0; i < opts.length; i++) {
          var v = opts[i].value;
          var label = v === 'TODAS' ? 'Todos' : v;
          html += '<button type="button" class="cat-tab' + (v === current ? ' active' : '') + '" onclick="onSelectCategory(this.getAttribute(\\'data-cat\\'))" data-cat="' + esc(v) + '">' + esc(label) + '</button>';
        }
        tabsEl.innerHTML = html;
      }

      function initUI() {
        document.title = (DATA.storeName || 'Catálogo') + ' — Catálogo';
        document.getElementById('store-title').textContent = DATA.storeName || 'Catálogo';
        document.getElementById('store-footer').textContent =
          (DATA.storeName || '') +
          (DATA.address ? ' · ' + DATA.address : '') +
          (DATA.contact ? ' · Contacto: ' + DATA.contact : '');
        document.getElementById('btn-wa-main').href = buildWaUrl(
          'Hola! Estuve viendo el catálogo de ' + (DATA.storeName || 'su comercio') + ' y quiero hacer una consulta.'
        );
        var updEl = document.getElementById('updated-label');
        if (updEl && !updEl.textContent) {
          updEl.textContent =
            'Actualizado: ' + new Date().toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        }

        var catSel = document.getElementById('cat-select');
        var prev = catSel.value || 'TODAS';
        var cats = {};
        for (var i = 0; i < DATA.items.length; i++) {
          if (DATA.items[i].stock <= 0) continue;
          var nc = normalizeCategory(DATA.items[i].categoria);
          DATA.items[i].categoria = nc;
          if (nc) cats[nc] = true;
        }
        var sorted = Object.keys(cats).sort(function (a, b) { return a.localeCompare(b, 'es'); });
        var html = '<option value="TODAS">Todas las categorías</option>';
        for (var j = 0; j < sorted.length; j++) {
          html += '<option value="' + esc(sorted[j]) + '">' + esc(sorted[j]) + '</option>';
        }
        catSel.innerHTML = html;
        if (cats[prev] || prev === 'TODAS') {
          catSel.value = prev;
        } else {
          catSel.value = 'TODAS';
        }
        renderCategoryTabs();
      }

      function getPageTokens(current, total) {
        if (total <= 7) {
          var arr = [];
          for (var i = 1; i <= total; i++) arr.push(i);
          return arr;
        }
        var tokens = [1];
        var start = Math.max(2, current - 1);
        var end = Math.min(total - 1, current + 1);
        if (start > 2) tokens.push('...');
        for (var p = start; p <= end; p++) tokens.push(p);
        if (end < total - 1) tokens.push('...');
        tokens.push(total);
        return tokens;
      }

      function renderGrid() {
        var container = document.getElementById('catalog-container');
        var q = (document.getElementById('search-input').value || '').toLowerCase().trim();
        var cat = document.getElementById('cat-select').value || 'TODAS';
        var filtered = [];
        for (var i = 0; i < DATA.items.length; i++) {
          var it = DATA.items[i];
          if (it.stock <= 0) continue;
          var itemCat = normalizeCategory(it.categoria);
          if (cat !== 'TODAS' && itemCat !== cat) continue;
          if (q) {
            var hay = (it.nombre + ' ' + it.codigo + ' ' + itemCat).toLowerCase();
            if (hay.indexOf(q) === -1) continue;
          }
          filtered.push(it);
        }

        if (filtered.length === 0) {
          container.innerHTML = '<div class="empty">No hay productos que coincidan con tu búsqueda.</div>';
          return;
        }

        var totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
        if (currentPage > totalPages) currentPage = totalPages;
        if (currentPage < 1) currentPage = 1;
        var startIdx = (currentPage - 1) * PAGE_SIZE;
        var pageItems = filtered.slice(startIdx, startIdx + PAGE_SIZE);

        var cards = '<div class="grid">';
        for (var k = 0; k < pageItems.length; k++) {
          var p = pageItems[k];
          var low = p.stock > 0 && p.stock <= 2;
          var stockClass = low ? 's-low' : 's-ok';
          var stockText = low
            ? 'Últimas ' + p.stock + (p.stock === 1 ? ' unidad' : ' unidades')
            : 'Disponible (' + p.stock + ' un.)';
          var waHref = buildWaUrl(
            'Hola! Quiero consultar por "' + p.nombre + '" que vi en el catálogo.'
          );

          cards +=
            '<article class="card">' +
              '<div>' +
                '<div class="card-top">' +
                  '<span class="cat">' + esc(normalizeCategory(p.categoria)) + '</span>' +
                  '<span class="sku">#' + esc(p.codigo) + '</span>' +
                '</div>' +
                '<h3 class="prod-name">' + esc(p.nombre) + '</h3>' +
                '<div class="stock-line ' + stockClass + '">' +
                  '<span>' + esc(stockText) + '</span>' +
                '</div>' +
              '</div>' +
              '<div class="card-bottom">' +
                '<div>' +
                  '<span class="price-lbl">Precio</span>' +
                  '<span class="price">' + esc(formatARS(p.precio)) + '</span>' +
                '</div>' +
                '<a class="btn btn-teal" href="' + esc(waHref) + '" target="_blank" rel="noopener noreferrer">Consultar</a>' +
              '</div>' +
            '</article>';
        }
        cards += '</div>';

        if (totalPages > 1) {
          var tokens = getPageTokens(currentPage, totalPages);
          cards += '<nav class="pagination" aria-label="Paginación de productos">';
          cards += '<button type="button" class="page-btn" ' + (currentPage === 1 ? 'disabled' : 'onclick="goToPage(' + (currentPage - 1) + ')"') + ' aria-label="Página anterior">&lt;</button>';
          for (var t = 0; t < tokens.length; t++) {
            var tk = tokens[t];
            if (tk === '...') {
              cards += '<span class="page-dots">...</span>';
            } else {
              cards += '<button type="button" class="page-btn' + (tk === currentPage ? ' active' : '') + '" onclick="goToPage(' + tk + ')">' + tk + '</button>';
            }
          }
          cards += '<button type="button" class="page-btn" ' + (currentPage === totalPages ? 'disabled' : 'onclick="goToPage(' + (currentPage + 1) + ')"') + ' aria-label="Página siguiente">&gt;</button>';
          cards += '</nav>';
        }

        container.innerHTML = cards;
      }

      function numVal(f, k) {
        if (!f || !f[k]) return 0;
        if (f[k].integerValue !== undefined) return Number(f[k].integerValue) || 0;
        if (f[k].doubleValue !== undefined) return Number(f[k].doubleValue) || 0;
        return 0;
      }

      function strVal(f, k, fb) {
        return f && f[k] && typeof f[k].stringValue === 'string' ? f[k].stringValue : (fb || '');
      }

      var refreshingNow = false;
      var lastLiveCheckMs = 0;
      async function refrescarEnVivo() {
        if (!DATA.catalogUid || refreshingNow) return;
        refreshingNow = true;
        lastLiveCheckMs = Date.now();
        try {
          var baseDoc =
            'https://firestore.googleapis.com/v1/projects/' +
            encodeURIComponent(DATA.projectId) +
            '/databases/' + encodeURIComponent(DATA.databaseId) +
            '/documents/catalogos/' + encodeURIComponent(DATA.catalogUid);

          var responses = await Promise.all([
            fetch(baseDoc, { cache: 'no-store' }).catch(function () { return null; }),
            fetch(baseDoc + ':runQuery', {
              method: 'POST',
              cache: 'no-store',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                structuredQuery: {
                  from: [{ collectionId: 'items' }],
                  where: {
                    fieldFilter: {
                      field: { fieldPath: 'ownerUid' },
                      op: 'EQUAL',
                      value: { stringValue: DATA.catalogUid }
                    }
                  }
                }
              })
            })
          ]);

          var metaRes = responses[0];
          var metaOk = Boolean(metaRes && metaRes.ok);
          var serverUpdatedDate = null;
          if (metaOk) {
            var metaDoc = await metaRes.json();
            if (metaDoc && metaDoc.fields) {
              var mf = metaDoc.fields;
              DATA.storeName = strVal(mf, 'storeName', DATA.storeName);
              DATA.address = strVal(mf, 'address', DATA.address);
              DATA.contact = strVal(mf, 'contact', DATA.contact);
              if (mf.updatedAt && typeof mf.updatedAt.timestampValue === 'string') {
                var parsedDate = new Date(mf.updatedAt.timestampValue);
                if (!isNaN(parsedDate.getTime())) {
                  serverUpdatedDate = parsedDate;
                }
              }
            }
          }

          var itemsRes = responses[1];
          if (itemsRes && itemsRes.ok) {
            var rows = await itemsRes.json();
            var nextItems = [];
            for (var i = 0; i < rows.length; i++) {
              var doc = rows[i].document;
              if (!doc || !doc.fields) continue;
              var f = doc.fields;
              nextItems.push({
                codigo: strVal(f, 'codigo', ''),
                nombre: strVal(f, 'nombre', 'Producto'),
                categoria: strVal(f, 'categoria', 'Repuestos'),
                precio: Math.max(0, numVal(f, 'precio')),
                stock: Math.max(0, numVal(f, 'stock'))
              });
            }
            if (metaOk || nextItems.length > 0) {
              nextItems.sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });
              DATA.items = nextItems;
              initUI();
              renderGrid();
              updateQuoteHref();
              var labelDate = serverUpdatedDate || new Date();
              document.getElementById('updated-label').textContent =
                'Actualizado: ' + labelDate.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
            }
          }
        } catch (e) {
          // Keeps embedded snapshot offline
        } finally {
          refreshingNow = false;
        }
      }

      ['q-name', 'q-device', 'q-phone', 'q-details'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.addEventListener('input', updateQuoteHref);
      });

      initLogos();
      renderIssueChips();
      initUI();
      renderGrid();
      updateQuoteHref();
      if (DATA.catalogUid) {
        refrescarEnVivo();
        setInterval(function () {
          if (document.visibilityState !== 'hidden') {
            refrescarEnVivo();
          }
        }, 10000);
        document.addEventListener('visibilitychange', function () {
          if (document.visibilityState === 'visible' && Date.now() - lastLiveCheckMs > 2000) {
            refrescarEnVivo();
          }
        });
        window.addEventListener('focus', function () {
          if (Date.now() - lastLiveCheckMs > 2000) {
            refrescarEnVivo();
          }
        });
      }
    </script>
  </body>
</html>`;

  const blob = new Blob([html], {type: 'text/html;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = params.filename || 'Catalogo_TECH.html';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
