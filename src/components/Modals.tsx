import React, {useEffect, useMemo, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import {
  X,
  Wrench,
  Package,
  Printer,
  ShieldAlert,
  Check,
  ScanBarcode,
  Plus,
  Minus,
  Trash2,
  AlertTriangle,
  Pencil,
  Camera,
  CameraOff,
  ZoomIn,
  Image as ImageIcon,
  Upload,
  Link as LinkIcon,
  SwitchCamera,
} from 'lucide-react';
import type {Html5Qrcode} from 'html5-qrcode';
import {
  CLAVE_ZOOM,
  crearLectorCamara,
  describeCameraError,
  detenerLectorSeguro,
  iniciarMejorCamara,
  sonidoEscaneo,
  type CameraDevice,
  type ZoomCapabilities,
} from '../utils/camera';
import type {
  PaymentMethod,
  Product,
  ReceiptData,
  RepairOrder,
  RepairStatus,
  SaleRecord,
} from '../types';
import {formatARS, roundCurrency} from '../utils/format';
import {
  compressImageFileToDataUrl,
  sanitizeProductImageValue,
  validateExternalImageUrlInput,
} from '../utils/productImage';
import {
  TICKET_CSS,
  buildRepairTicketHTML,
  buildSaleTicketHTML,
  getAnchoPapel,
  imprimirTicketIframe,
  prepararLogoTicket,
  prepararLogoWatermark,
  setAnchoPapel,
  type PaperWidth,
  OFFICIAL_LOGO_PATH,
} from '../utils/thermalPrint';
import {productosDeVenta, siguienteNroRecibo} from '../utils/salesAnalytics';

interface RepairModalProps {
  open: boolean;
  editingOrder: RepairOrder | null;
  onClose: () => void;
  onSave: (data: {
    id?: number;
    cliente: string;
    telefono: string;
    equipo: string;
    falla: string;
    estado: RepairStatus;
    presupuesto: number;
    senia: number;
    costo_repuesto: number;
  }) => void;
}

export function RepairModal({open, editingOrder, onClose, onSave}: RepairModalProps) {
  const [cliente, setCliente] = useState('');
  const [telefono, setTelefono] = useState('');
  const [equipo, setEquipo] = useState('');
  const [falla, setFalla] = useState('');
  const [costoRepuesto, setCostoRepuesto] = useState('0');
  const [estado, setEstado] = useState<RepairStatus>('En Reparación');
  const [presupuesto, setPresupuesto] = useState('0');
  const [senia, setSenia] = useState('0');

  useEffect(() => {
    if (open) {
      if (editingOrder) {
        setCliente(editingOrder.cliente);
        setTelefono(editingOrder.telefono);
        setEquipo(editingOrder.equipo);
        setFalla(editingOrder.falla);
        setCostoRepuesto(String(editingOrder.costo_repuesto ?? 0));
        setEstado(editingOrder.estado);
        setPresupuesto(String(editingOrder.presupuesto ?? 0));
        setSenia(String(editingOrder.senia ?? 0));
      } else {
        setCliente('');
        setTelefono('');
        setEquipo('');
        setFalla('');
        setCostoRepuesto('0');
        setEstado('En Reparación');
        setPresupuesto('0');
        setSenia('0');
      }
    }
  }, [open, editingOrder]);

  if (!open) return null;

  const presNum = roundCurrency(Math.max(0, parseFloat(presupuesto || '0') || 0));
  const rawCostoRepuesto = roundCurrency(
    Math.max(0, parseFloat(costoRepuesto || '0') || 0),
  );
  const rawSenia = roundCurrency(Math.max(0, parseFloat(senia || '0') || 0));
  const seniaExceeds = estado !== 'Retirado' && rawSenia > presNum;
  const seniaNum = estado === 'Retirado' ? presNum : Math.min(presNum, rawSenia);
  const saldoRestante = roundCurrency(Math.max(0, presNum - seniaNum));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cliente.trim() || !equipo.trim()) return;
    onSave({
      id: editingOrder?.id,
      cliente: cliente.trim(),
      telefono: telefono.trim(),
      equipo: equipo.trim(),
      falla: falla.trim(),
      estado,
      presupuesto: presNum,
      senia: seniaNum,
      costo_repuesto: rawCostoRepuesto,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="bg-slate-800 text-white px-5 py-4 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Wrench className="w-4 h-4 text-teal-400 shrink-0" />
            <h2 className="text-base font-bold truncate">
              {editingOrder
                ? `Editar Orden ${editingOrder.n_orden}`
                : 'Ingresar Dispositivo al Taller'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-300 hover:text-white p-1 shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 flex-1 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Cliente *
              </label>
              <input
                type="text"
                required
                value={cliente}
                onChange={(e) => setCliente(e.target.value)}
                placeholder="Nombre completo"
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Teléfono
              </label>
              <input
                type="text"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="Ej: 381 1234567"
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Equipo / Modelo *
            </label>
            <input
              type="text"
              required
              value={equipo}
              onChange={(e) => setEquipo(e.target.value)}
              placeholder="Ej: Módulo Samsung A12 / iPhone 11"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Falla Declarada
            </label>
            <textarea
              rows={2}
              value={falla}
              onChange={(e) => setFalla(e.target.value)}
              placeholder="Detalle la falla o trabajo a realizar..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-red-700 mb-1">
                Costo Repuesto (Interno $)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={costoRepuesto}
                onChange={(e) => setCostoRepuesto(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-red-200 bg-red-50/30 text-sm tabular-nums focus:outline-none focus:border-red-500"
              />
              <span className="block text-[11px] text-slate-600 mt-0.5">
                Oculto en el ticket del cliente.
              </span>
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Estado
              </label>
              <select
                value={estado}
                onChange={(e) => setEstado(e.target.value as RepairStatus)}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-600"
              >
                <option value="En Reparación">En Reparación</option>
                <option value="Listo para Entregar">Listo para Entregar</option>
                <option value="Retirado">Retirado / Pagado</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Presupuesto ($)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={presupuesto}
                onChange={(e) => setPresupuesto(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Seña Abonada ($)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={estado === 'Retirado'}
                value={estado === 'Retirado' ? String(presNum) : senia}
                onChange={(e) => setSenia(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-teal-600 disabled:bg-slate-100"
              />
              {seniaExceeds && (
                <p className="text-[11px] text-amber-800 mt-1">
                  La seña supera el presupuesto y se ajustará a {formatARS(presNum)}.
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-teal-50 border border-teal-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-teal-900">
            <span>Saldo Restante</span>
            <span className="tabular-nums text-base">{formatARS(saldoRestante)}</span>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
            >
              <Check className="w-4 h-4" />
              <span>{editingOrder ? 'Actualizar Orden' : 'Guardar Orden'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ProductModalProps {
  open: boolean;
  editingProduct: Product | null;
  onClose: () => void;
  onSave: (product: Product, isEdit: boolean) => void;
}

export function ProductModal({open, editingProduct, onClose, onSave}: ProductModalProps) {
  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState('Repuestos');
  const [stock, setStock] = useState('1');
  const [costo, setCosto] = useState('0');
  const [precio, setPrecio] = useState('0');
  const [imagen, setImagen] = useState('');
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [previewLoadFailed, setPreviewLoadFailed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setImageError(null);
      setImageBusy(false);
      setPreviewLoadFailed(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      if (editingProduct) {
        const cleanImg = sanitizeProductImageValue(editingProduct.imagen);
        setCodigo(editingProduct.codigo);
        setNombre(editingProduct.nombre);
        setCategoria(editingProduct.categoria);
        setStock(String(editingProduct.stock));
        setCosto(String(editingProduct.costo));
        setPrecio(String(editingProduct.precio));
        setImagen(cleanImg);
        setImageUrlInput(cleanImg.startsWith('https://') ? cleanImg : '');
      } else {
        setCodigo('');
        setNombre('');
        setCategoria('Repuestos');
        setStock('1');
        setCosto('0');
        setPrecio('0');
        setImagen('');
        setImageUrlInput('');
      }
    }
  }, [open, editingProduct]);

  if (!open) return null;

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageBusy(true);
    setImageError(null);
    setPreviewLoadFailed(false);
    try {
      const compressedDataUrl = await compressImageFileToDataUrl(file);
      setImagen(compressedDataUrl);
      setImageUrlInput('');
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : 'No se pudo cargar la imagen seleccionada.',
      );
    } finally {
      setImageBusy(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleUrlInputChange = (raw: string) => {
    setImageUrlInput(raw);
    setImageError(null);
    setPreviewLoadFailed(false);
    const trimmed = raw.trim();
    if (!trimmed) {
      setImagen('');
      return;
    }
    const validation = validateExternalImageUrlInput(trimmed);
    if (validation.ok) {
      setImagen(validation.value);
    }
  };

  const handleClearImage = () => {
    setImagen('');
    setImageUrlInput('');
    setImageError(null);
    setPreviewLoadFailed(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (imageBusy) return;
    if (!codigo.trim() || !nombre.trim()) return;

    let finalImagen = sanitizeProductImageValue(imagen);
    if (imageUrlInput.trim()) {
      const validation = validateExternalImageUrlInput(imageUrlInput);
      if (!validation.ok) {
        setImageError(validation.error);
        return;
      }
      finalImagen = validation.value;
    }

    const parsedStock = parseInt(stock || '0', 10);
    const parsedCosto = parseFloat(costo || '0');
    const parsedPrecio = parseFloat(precio || '0');
    onSave(
      {
        codigo: codigo.trim(),
        nombre: nombre.trim(),
        categoria: categoria.trim() || 'Repuestos',
        stock: Number.isFinite(parsedStock) ? Math.max(0, parsedStock) : 0,
        costo: roundCurrency(Number.isFinite(parsedCosto) ? Math.max(0, parsedCosto) : 0),
        precio: roundCurrency(Number.isFinite(parsedPrecio) ? Math.max(0, parsedPrecio) : 0),
        ...(finalImagen ? {imagen: finalImagen} : {}),
      },
      Boolean(editingProduct),
    );
  };

  const isLocalUploadedPhoto = imagen.startsWith('data:image/');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="bg-slate-800 text-white px-5 py-4 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Package className="w-4 h-4 text-teal-400 shrink-0" />
            <h2 className="text-base font-bold truncate">
              {editingProduct ? 'Editar Repuesto' : 'Nuevo Repuesto / Producto'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-300 hover:text-white p-1 shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 flex-1 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Código de Barras *
              </label>
              <input
                type="text"
                required
                readOnly={Boolean(editingProduct)}
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                placeholder="Ej: 2006"
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 font-mono text-sm read-only:bg-slate-100 focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Categoría
              </label>
              <input
                type="text"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                placeholder="Repuestos"
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nombre del Repuesto / Producto *
            </label>
            <input
              type="text"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej: Módulo OLED iPhone 13"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Stock
              </label>
              <input
                type="number"
                min="0"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Costo ($)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={costo}
                onChange={(e) => setCosto(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Precio ($)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={precio}
                onChange={(e) => setPrecio(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          {/* Imagen para el Catálogo */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 min-w-0">
                <ImageIcon className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                <span className="truncate">Imagen para el Catálogo (opcional)</span>
              </span>
              {imagen && (
                <button
                  type="button"
                  onClick={handleClearImage}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-800 shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Quitar</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-3 min-w-0">
              <div className="w-20 h-20 rounded-lg border border-slate-200 bg-white overflow-hidden flex items-center justify-center shrink-0">
                {imagen && !previewLoadFailed ? (
                  <img
                    src={imagen}
                    alt={nombre || 'Vista previa'}
                    onError={() => setPreviewLoadFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ImageIcon className="w-6 h-6 text-slate-300" />
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={imageBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-60 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span className="truncate">
                    {imageBusy ? 'Optimizando foto...' : 'Subir foto desde dispositivo'}
                  </span>
                </button>
                <p className="text-[11px] text-slate-500 leading-snug">
                  {isLocalUploadedPhoto
                    ? 'Foto optimizada lista para sincronizar en tu catálogo.'
                    : 'JPG, PNG o WebP (se comprime automáticamente).'}
                </p>
              </div>
            </div>

            <div className="relative min-w-0">
              <LinkIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="url"
                value={imageUrlInput}
                onChange={(e) => handleUrlInputChange(e.target.value)}
                placeholder="O pegá un enlace https:// de la imagen..."
                aria-label="Enlace de imagen para el catálogo"
                className="w-full min-w-0 pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
              />
            </div>

            {previewLoadFailed && imagen && (
              <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                No se pudo previsualizar ese enlace. Verificá que sea una URL directa a la imagen.
              </p>
            )}

            {imageError && (
              <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                {imageError}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={imageBusy}
              className="px-5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {editingProduct ? 'Guardar Cambios' : 'Agregar Producto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ReceiptModalProps {
  receipt: ReceiptData | null;
  onClose: () => void;
}

export function ReceiptModal({receipt, onClose}: ReceiptModalProps) {
  const [papel, setPapel] = useState<PaperWidth>(() => getAnchoPapel());
  const [thermalLogoUrl, setThermalLogoUrl] = useState<string>(OFFICIAL_LOGO_PATH);
  const [watermarkUrl, setWatermarkUrl] = useState<string | null>(null);

  useEffect(() => {
    prepararLogoTicket().then((url) => setThermalLogoUrl(url));
    prepararLogoWatermark().then((url) => setWatermarkUrl(url));
  }, []);

  const ticketHtml = useMemo(() => {
    if (!receipt) return '';
    if (receipt.type === 'sale') {
      return buildSaleTicketHTML({
        titulo: 'COMPROBANTE DE VENTA',
        nRecibo: receipt.n_recibo,
        fecha: receipt.fecha,
        metodoPago: receipt.metodo_pago,
        items: receipt.items,
        subtotal: receipt.subtotal,
        descuento: receipt.descuento,
        totalFinal: receipt.total,
        pagaCon: receipt.paga_con,
        vuelto: receipt.vuelto,
        logoUrl: thermalLogoUrl,
      });
    }
    return buildRepairTicketHTML(receipt.orden, thermalLogoUrl);
  }, [receipt, thermalLogoUrl]);

  if (!receipt) return null;

  const handleChangePaper = (val: PaperWidth) => {
    setPapel(val);
    setAnchoPapel(val);
  };

  const handlePrint = () => {
    const title =
      receipt.type === 'sale' ? 'Comprobante de venta' : 'Orden de servicio';
    imprimirTicketIframe(ticketHtml, title, papel);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
      <div className="bg-slate-100 rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="bg-teal-700 text-white px-5 py-4 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Printer className="w-4 h-4 shrink-0" />
            <h2 className="text-base font-bold truncate">
              {receipt.type === 'sale'
                ? 'Comprobante de Venta / Servicio'
                : 'Orden de Servicio Técnico'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/85 hover:text-white p-1 shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 sm:p-5 flex-1 overflow-y-auto">
          <style>{TICKET_CSS}</style>
          <div className="relative bg-white border border-slate-200 rounded-xl p-3 sm:p-6 shadow-sm mx-auto w-full max-w-full sm:max-w-[340px] overflow-x-auto overflow-y-hidden">
            {watermarkUrl && (
              <img
                src={watermarkUrl}
                alt=""
                aria-hidden="true"
                className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[230px] max-w-[78%] h-[135px] object-contain opacity-[0.09] z-0 print:hidden"
              />
            )}
            <div
              className="relative z-10"
              dangerouslySetInnerHTML={{__html: ticketHtml}}
            />
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <select
            value={papel}
            onChange={(e) => handleChangePaper(e.target.value as PaperWidth)}
            className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-slate-50 focus:outline-none focus:border-teal-600"
            title="Ancho del papel de la impresora"
          >
            <option value="80">Papel 80 mm</option>
            <option value="58">Papel 58 mm</option>
            <option value="A4">Hoja A4</option>
          </select>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export interface ScannerCartLine {
  prod: Product;
  cantidad: number;
}

interface ScannerCheckoutModalProps {
  open: boolean;
  items: ScannerCartLine[];
  productos: Product[];
  historial: SaleRecord[];
  onAddByCode: (codigo: string) => boolean | void;
  onChangeQty: (index: number, delta: number) => void;
  onRemoveItem: (index: number) => void;
  onCancelSale: () => void;
  onKeepScanning: () => void;
  onConfirmSale: (payload: {
    metodo: PaymentMethod;
    descuento: number;
    pagaCon: number;
  }) => void;
}

export function ScannerCheckoutModal({
  open,
  items,
  historial,
  onAddByCode,
  onChangeQty,
  onRemoveItem,
  onCancelSale,
  onKeepScanning,
  onConfirmSale,
}: ScannerCheckoutModalProps) {
  const [codigoExtra, setCodigoExtra] = useState('');
  const [metodo, setMetodo] = useState<PaymentMethod>('Efectivo');
  const [descuentoStr, setDescuentoStr] = useState('0');
  const [pagaConStr, setPagaConStr] = useState('0');
  const [thermalLogoUrl, setThermalLogoUrl] = useState<string>(OFFICIAL_LOGO_PATH);
  const [watermarkUrl, setWatermarkUrl] = useState<string | null>(null);

  // Inline camera scanner state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [zoomCap, setZoomCap] = useState<ZoomCapabilities | null>(null);
  const [zoomVal, setZoomVal] = useState(1);
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [activeCameraId, setActiveCameraId] = useState<string | null>(null);
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);
  const [lastScannedCode, setLastScannedCode] = useState<string | null>(null);

  const checkoutCamRef = useRef<Html5Qrcode | null>(null);
  const camSessionRef = useRef(0);
  const lastCamScanRef = useRef<{code: string; time: number}>({code: '', time: 0});
  const onAddByCodeRef = useRef(onAddByCode);

  useEffect(() => {
    onAddByCodeRef.current = onAddByCode;
  }, [onAddByCode]);

  useEffect(() => {
    prepararLogoTicket().then((url) => setThermalLogoUrl(url));
    prepararLogoWatermark().then((url) => setWatermarkUrl(url));
  }, []);

  const stopModalCamera = async () => {
    camSessionRef.current += 1;
    const current = checkoutCamRef.current;
    checkoutCamRef.current = null;
    await detenerLectorSeguro(current);
    setCameraActive(false);
    setCameraStarting(false);
    setZoomCap(null);
    setCanSwitchCamera(false);
  };

  useEffect(() => {
    if (!open || items.length === 0) {
      if (!open) {
        void stopModalCamera();
        setCameraError(null);
        setLastScannedCode(null);
      }
      if (items.length === 0) {
        setDescuentoStr('0');
        setPagaConStr('0');
        setCodigoExtra('');
      }
    }
  }, [open, items.length]);

  useEffect(() => {
    return () => {
      camSessionRef.current += 1;
      const current = checkoutCamRef.current;
      checkoutCamRef.current = null;
      void detenerLectorSeguro(current);
    };
  }, []);

  const startModalCamera = async (preferredDeviceId?: string | null) => {
    const sessionId = ++camSessionRef.current;
    await detenerLectorSeguro(checkoutCamRef.current);
    checkoutCamRef.current = null;

    flushSync(() => {
      setCameraError(null);
      setLastScannedCode(null);
      setCameraStarting(true);
      setCameraActive(true);
      setZoomCap(null);
    });

    try {
      const qr = await crearLectorCamara('checkout-qr-reader');
      if (camSessionRef.current !== sessionId) {
        await detenerLectorSeguro(qr);
        return;
      }
      checkoutCamRef.current = qr;
      const result = await iniciarMejorCamara(
        qr,
        (decodedText) => {
          if (camSessionRef.current !== sessionId) return;
          const now = Date.now();
          if (
            decodedText === lastCamScanRef.current.code &&
            now - lastCamScanRef.current.time < 2000
          ) {
            return;
          }
          lastCamScanRef.current = {code: decodedText, time: now};
          const added = onAddByCodeRef.current(decodedText);
          const ok = added !== false;
          sonidoEscaneo(ok);
          setLastScannedCode(ok ? `Agregado: ${decodedText}` : `No disponible: ${decodedText}`);
        },
        preferredDeviceId,
      );
      if (camSessionRef.current !== sessionId) {
        await detenerLectorSeguro(qr);
        checkoutCamRef.current = null;
        return;
      }
      setZoomCap(result.zoom);
      if (result.zoom) setZoomVal(result.zoom.valor);
      setCameras(result.cameras);
      setActiveCameraId(result.activeCameraId);
      setCanSwitchCamera(result.canSwitchCamera);
      setCameraStarting(false);
    } catch (err) {
      if (camSessionRef.current !== sessionId) return;
      await stopModalCamera();
      setCameraError(describeCameraError(err));
    }
  };

  const toggleModalCamera = async () => {
    if (cameraActive) {
      await stopModalCamera();
      return;
    }
    await startModalCamera();
  };

  const handleSwitchModalCamera = async () => {
    if (cameras.length <= 1 || cameraStarting) return;
    const currentIdx = cameras.findIndex((c) => c.id === activeCameraId);
    const nextCamera = cameras[(currentIdx + 1) % cameras.length];
    if (nextCamera) {
      await startModalCamera(nextCamera.id);
    }
  };

  const handleModalZoomChange = (val: number) => {
    setZoomVal(val);
    localStorage.setItem(CLAVE_ZOOM, String(val));
    try {
      checkoutCamRef.current
        ?.applyVideoConstraints({advanced: [{zoom: val}]} as unknown as MediaTrackConstraints)
        .catch(() => undefined);
    } catch {
      // ignore
    }
  };

  const subtotal = roundCurrency(
    items.reduce(
      (s, x) => s + Math.max(0, Number(x.prod.precio) || 0) * Math.max(0, x.cantidad),
      0,
    ),
  );
  const rawDescuento = roundCurrency(
    Math.max(0, parseFloat(descuentoStr || '0') || 0),
  );
  const descuentoExceeds = rawDescuento > subtotal;
  const descuento = roundCurrency(Math.min(subtotal, rawDescuento));
  const total = roundCurrency(Math.max(0, subtotal - descuento));
  const pagaConIngresado = roundCurrency(
    Math.max(0, parseFloat(pagaConStr || '0') || 0),
  );
  const cashInsufficient =
    metodo === 'Efectivo' && pagaConIngresado > 0 && pagaConIngresado < total;
  const pagaCon =
    metodo === 'Efectivo' && pagaConIngresado > 0 ? pagaConIngresado : total;
  const vuelto =
    metodo === 'Efectivo' ? roundCurrency(Math.max(0, pagaCon - total)) : 0;

  const previewHtml = useMemo(() => {
    if (!open || items.length === 0) return '';
    return buildSaleTicketHTML({
      titulo: 'VENTA A CONFIRMAR',
      nRecibo: siguienteNroRecibo(historial),
      metodoPago: metodo,
      items: items.map((x) => ({
        codigo: x.prod.codigo,
        nombre: x.prod.nombre,
        precio: Number(x.prod.precio) || 0,
        costo: Number(x.prod.costo) || 0,
        cantidad: x.cantidad,
      })),
      subtotal,
      descuento,
      totalFinal: total,
      pagaCon,
      vuelto,
      logoUrl: thermalLogoUrl,
    });
  }, [open, items, historial, metodo, subtotal, descuento, total, pagaCon, vuelto, thermalLogoUrl]);

  if (!open) return null;

  const handleAddCode = () => {
    const clean = codigoExtra.trim();
    if (!clean) return;
    onAddByCode(clean);
    setCodigoExtra('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
      <div className="bg-slate-100 rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="bg-teal-700 text-white px-5 py-4 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ScanBarcode className="w-4 h-4 shrink-0" />
            <h2 className="text-base font-bold truncate">Confirmar venta (Escáner)</h2>
          </div>
          <button
            type="button"
            onClick={() => {
              stopModalCamera();
              onKeepScanning();
            }}
            className="text-white/85 hover:text-white p-1 shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold text-slate-600">
              Agregar otro producto por código
            </label>
            <div className="flex items-stretch gap-2">
              <input
                type="text"
                value={codigoExtra}
                onChange={(e) => setCodigoExtra(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCode();
                  }
                }}
                placeholder="Escanee o escriba el código y presione Enter..."
                className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-sm focus:outline-none focus:border-teal-600"
              />
              <button
                type="button"
                onClick={handleAddCode}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 shrink-0"
                title="Agregar código"
                aria-label="Agregar código"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleModalCamera}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors shrink-0 whitespace-nowrap ${
                  cameraActive
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
                title={cameraActive ? 'Cerrar cámara' : 'Iniciar cámara para seguir escaneando'}
                aria-label={cameraActive ? 'Cerrar cámara' : 'Iniciar cámara'}
              >
                {cameraActive ? (
                  <>
                    <CameraOff className="w-4 h-4" />
                    <span className="hidden sm:inline">Cerrar</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4 text-teal-400" />
                    <span>Cámara</span>
                  </>
                )}
              </button>
            </div>

            {cameraActive && (
              <div className="rounded-xl bg-slate-900 text-white p-3 space-y-2 min-w-0 overflow-hidden">
                <div
                  id="checkout-qr-reader"
                  className="w-full min-h-[200px] max-w-sm mx-auto overflow-hidden rounded-lg bg-slate-950"
                />
                {cameraStarting && (
                  <p className="text-xs text-teal-300 text-center">Iniciando cámara...</p>
                )}
                {zoomCap && (
                  <div className="flex items-center gap-2 max-w-sm mx-auto text-xs min-w-0">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <ZoomIn className="w-4 h-4 text-teal-400 shrink-0" />
                      <input
                        type="range"
                        min={zoomCap.min}
                        max={zoomCap.max}
                        step={zoomCap.step}
                        value={zoomVal}
                        onChange={(e) => handleModalZoomChange(parseFloat(e.target.value))}
                        className="flex-1 min-w-0 accent-teal-500"
                        aria-label="Zoom de la cámara"
                      />
                      <span className="font-mono w-10 text-right tabular-nums shrink-0">
                        {zoomVal.toFixed(1)}x
                      </span>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 pt-1">
                  <span className="min-w-0 break-words">
                    {lastScannedCode
                      ? lastScannedCode
                      : 'Apuntá al código: cada lectura se suma sin cerrar esta ventana.'}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {canSwitchCamera && cameras.length > 1 && !cameraStarting && (
                      <button
                        type="button"
                        onClick={handleSwitchModalCamera}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold cursor-pointer"
                      >
                        <SwitchCamera className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                        <span>Cambiar</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={stopModalCamera}
                      className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white font-semibold shrink-0"
                    >
                      Detener cámara
                    </button>
                  </div>
                </div>
              </div>
            )}

            {cameraError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {cameraError}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            {items.map((line, idx) => (
              <div
                key={line.prod.codigo}
                className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {line.prod.nombre}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {formatARS(line.prod.precio)} · stock {line.prod.stock}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onChangeQty(idx, -1)}
                    className="p-1 rounded border border-slate-200 hover:bg-slate-100"
                    aria-label="Restar"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="w-6 text-center text-xs font-bold tabular-nums">
                    {line.cantidad}
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangeQty(idx, 1)}
                    className="p-1 rounded border border-slate-200 hover:bg-slate-100"
                    aria-label="Sumar"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onRemoveItem(idx)}
                  className="p-1.5 rounded text-red-600 hover:bg-red-50"
                  aria-label="Quitar"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 min-w-0">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Método de pago
              </label>
              <select
                value={metodo}
                onChange={(e) => {
                  const next = e.target.value as PaymentMethod;
                  setMetodo(next);
                  if (next !== 'Efectivo') {
                    setPagaConStr('0');
                  }
                }}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:border-teal-600"
              >
                <option value="Efectivo">Efectivo</option>
                <option value="Transferencia">Transferencia</option>
                <option value="Tarjeta de Débito">Tarjeta de Débito</option>
                <option value="Tarjeta de Crédito">Tarjeta de Crédito</option>
              </select>
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Descuento ($)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={descuentoStr}
                onChange={(e) => setDescuentoStr(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm tabular-nums focus:outline-none focus:border-teal-600"
              />
            </div>

            {metodo === 'Efectivo' ? (
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Paga con ($)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={pagaConStr}
                  onChange={(e) => setPagaConStr(e.target.value)}
                  className={`w-full min-w-0 px-3 py-2 rounded-lg border bg-white text-sm tabular-nums focus:outline-none ${
                    cashInsufficient
                      ? 'border-red-400 focus:border-red-600'
                      : 'border-slate-300 focus:border-teal-600'
                  }`}
                />
              </div>
            ) : (
              <div className="min-w-0 flex flex-col justify-end">
                <span className="text-xs font-semibold text-slate-700 mb-1">
                  Importe exacto
                </span>
                <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 truncate">
                  {metodo} ({formatARS(total, false)})
                </div>
              </div>
            )}
          </div>

          {descuentoExceeds && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              El descuento ingresado supera el subtotal y se aplicará hasta {formatARS(subtotal)}.
            </p>
          )}

          {cashInsufficient && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              El monto ingresado en efectivo ({formatARS(pagaConIngresado)}) es menor al total ({formatARS(total)}).
            </p>
          )}

          <div>
            <p className="text-[11px] text-slate-600 text-center mb-2">
              Vista previa del ticket antes de confirmar
            </p>
            <style>{TICKET_CSS}</style>
            <div className="relative bg-white border border-slate-200 rounded-xl p-3 sm:p-5 shadow-sm mx-auto w-full max-w-full sm:max-w-[340px] overflow-x-auto overflow-y-hidden">
              {watermarkUrl && (
                <img
                  src={watermarkUrl}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[230px] max-w-[78%] h-[135px] object-contain opacity-[0.09] z-0 print:hidden"
                />
              )}
              <div
                className="relative z-10"
                dangerouslySetInnerHTML={{__html: previewHtml}}
              />
            </div>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              stopModalCamera();
              setDescuentoStr('0');
              setPagaConStr('0');
              setCodigoExtra('');
              onCancelSale();
            }}
            className="px-3 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-bold"
          >
            Cancelar venta
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                stopModalCamera();
                onKeepScanning();
              }}
              className="px-3.5 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold"
            >
              Seguir escaneando
            </button>
            <button
              type="button"
              disabled={items.length === 0 || cashInsufficient}
              onClick={() => {
                if (cashInsufficient || items.length === 0) return;
                stopModalCamera();
                onConfirmSale({metodo, descuento, pagaCon});
                setDescuentoStr('0');
                setPagaConStr('0');
                setCodigoExtra('');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold"
            >
              <Check className="w-4 h-4" />
              <span>Confirmar venta</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface EditSaleModalProps {
  sale: SaleRecord | null;
  isDuplicate: boolean;
  productos: Product[];
  onClose: () => void;
  onSave: (updated: SaleRecord) => void;
  onDelete: (sale: SaleRecord, restoreStock: boolean) => void;
}

export function EditSaleModal({
  sale,
  isDuplicate,
  productos,
  onClose,
  onSave,
  onDelete,
}: EditSaleModalProps) {
  const [fechaInput, setFechaInput] = useState('');
  const [detalle, setDetalle] = useState('');
  const [metodo, setMetodo] = useState('Efectivo');
  const [totalStr, setTotalStr] = useState('0');
  const [restoreStock, setRestoreStock] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (sale) {
      setFechaInput(String(sale.fecha || '').substring(0, 16).replace(' ', 'T'));
      setDetalle(sale.detalle || '');
      setMetodo(sale.metodo_pago || 'Efectivo');
      setTotalStr(String(Number(sale.total) || 0));
      setRestoreStock(true);
      setFormError(null);
    }
  }, [sale]);

  const affectedProducts = useMemo(() => {
    if (!sale) return [];
    return productosDeVenta(sale, productos);
  }, [sale, productos]);

  if (!sale) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTotal = parseFloat(totalStr);
    if (!fechaInput || !detalle.trim()) {
      setFormError('Completá la fecha y el detalle de la operación.');
      return;
    }
    if (!Number.isFinite(parsedTotal) || parsedTotal < 0) {
      setFormError('Ingresá un monto total válido mayor o igual a 0.');
      return;
    }

    const totalNum = roundCurrency(parsedTotal);
    const totalChanged = Math.abs(totalNum - (Number(sale.total) || 0)) > 0.01;
    const metodoChanged = metodo !== sale.metodo_pago;

    const originalPrefix = String(sale.fecha || '')
      .substring(0, 16)
      .replace(' ', 'T');
    const segundos =
      originalPrefix === fechaInput
        ? String(sale.fecha || '').substring(16, 19) || ':00'
        : ':00';

    const nextSale: SaleRecord = {
      ...sale,
      fecha: `${fechaInput.replace('T', ' ')}${segundos}`,
      detalle: detalle.trim(),
      metodo_pago: metodo,
      total: totalNum,
      editado: new Date().toISOString(),
    };
    if (totalChanged || metodoChanged) {
      nextSale.descuento = 0;
      nextSale.paga_con = totalNum;
      nextSale.vuelto = 0;
    }
    if (detalle.trim() !== sale.detalle) {
      nextSale.items = [];
    }
    onSave(nextSale);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="bg-teal-700 text-white px-5 py-4 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Pencil className="w-4 h-4 shrink-0" />
            <h2 className="text-base font-bold truncate">
              Editar venta · <span className="font-mono">{sale.n_recibo}</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/85 hover:text-white p-1 shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 flex-1 overflow-y-auto">
          {isDuplicate && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Esta venta parece un duplicado: existe otra operación con el mismo
                detalle y monto registrada con pocos minutos de diferencia.
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Fecha y hora
            </label>
            <input
              type="datetime-local"
              required
              value={fechaInput}
              onChange={(e) => setFechaInput(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Detalle
            </label>
            <textarea
              rows={2}
              required
              value={detalle}
              onChange={(e) => setDetalle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Método de pago
              </label>
              <select
                value={metodo}
                onChange={(e) => setMetodo(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-teal-600"
              >
                <option value="Efectivo">Efectivo</option>
                <option value="Transferencia">Transferencia</option>
                <option value="Tarjeta de Débito">Tarjeta de Débito</option>
                <option value="Tarjeta de Crédito">Tarjeta de Crédito</option>
              </select>
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Monto total ($)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={totalStr}
                onChange={(e) => {
                  setTotalStr(e.target.value);
                  if (formError) setFormError(null);
                }}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          {formError && (
            <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {formError}
            </p>
          )}

          <div className="rounded-xl border border-red-200 bg-red-50/40 p-3.5 space-y-2">
            <p className="text-xs font-bold text-red-700">Eliminar venta</p>
            <p className="text-xs text-slate-600">
              Usalo si la venta se registró por error o quedó duplicada. Se quita del
              historial, del panel y de la exportación Excel.
            </p>
            {affectedProducts.length > 0 && (
              <label className="flex items-start gap-2 text-xs text-slate-800 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={restoreStock}
                  onChange={(e) => setRestoreStock(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-teal-600 focus:ring-teal-600"
                />
                <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                  Devolver al inventario:{' '}
                  <strong>
                    {affectedProducts
                      .map((x) => `${x.cantidad}x ${x.prod.nombre}`)
                      .join(', ')}
                  </strong>
                </span>
              </label>
            )}
            <button
              type="button"
              onClick={() => onDelete(sale, affectedProducts.length > 0 && restoreStock)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-300 bg-white hover:bg-red-50 text-xs font-bold text-red-700 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Eliminar esta venta</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
            >
              <Check className="w-4 h-4" />
              <span>Guardar cambios</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Eliminar',
  onCancel,
  onConfirm,
}: ConfirmModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-red-50 text-red-600 shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold text-slate-900 break-words">{title}</h3>
            <p className="text-sm text-slate-600 mt-1 break-words [overflow-wrap:anywhere]">{description}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
