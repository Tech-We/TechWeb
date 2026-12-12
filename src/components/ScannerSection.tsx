import React, {useEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import {
  ArrowDownToLine,
  ShoppingCart,
  ScanBarcode,
  Camera,
  CameraOff,
  Check,
  ZoomIn,
  Trash2,
  Receipt,
  SwitchCamera,
} from 'lucide-react';
import type {Html5Qrcode} from 'html5-qrcode';
import type {Product} from '../types';
import {formatARS} from '../utils/format';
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
import type {ScannerCartLine} from './Modals';
import {ProductImageField, useProductImageField} from './ProductImageField';

interface ScannerSectionProps {
  mode: 'ENTRADA' | 'VENTA';
  onChangeMode: (mode: 'ENTRADA' | 'VENTA') => void;
  prefillCode?: string;
  onClearPrefill: () => void;
  productos: Product[];
  scannerCart: ScannerCartLine[];
  onStockEntry: (product: Product, addQuantity: number) => void;
  onAddScannerSaleItem: (prod: Product) => boolean | void;
  onOpenScannerConfirm: () => void;
  onClearScannerCart: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function ScannerSection({
  mode,
  onChangeMode,
  prefillCode,
  onClearPrefill,
  productos,
  scannerCart,
  onStockEntry,
  onAddScannerSaleItem,
  onOpenScannerConfirm,
  onClearScannerCart,
  onNotify,
}: ScannerSectionProps) {
  const [barcodeInput, setBarcodeInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [zoomCap, setZoomCap] = useState<ZoomCapabilities | null>(null);
  const [zoomVal, setZoomVal] = useState(1);
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [activeCameraId, setActiveCameraId] = useState<string | null>(null);
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);

  const [formVisible, setFormVisible] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState('Repuestos');
  const [costo, setCosto] = useState('0');
  const [precio, setPrecio] = useState('0');
  const [cantidad, setCantidad] = useState('1');
  const {
    imagen,
    imageUrlInput,
    imageBusy,
    imageError,
    previewLoadFailed,
    setPreviewLoadFailed,
    fileInputRef,
    resetImage,
    handleFileSelected,
    handleUrlInputChange,
    handleClearImage,
    validateImageForSubmit,
  } = useProductImageField();

  const inputRef = useRef<HTMLInputElement>(null);
  const scannerInstanceRef = useRef<Html5Qrcode | null>(null);
  const camSessionRef = useRef(0);
  const scanLockRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, [mode]);

  const handleBarcodeLookup = (rawCode: string): boolean => {
    const clean = rawCode.trim();
    if (!clean) return false;

    const existing = productos.find(
      (p) => p.codigo.toLowerCase() === clean.toLowerCase(),
    );

    if (mode === 'ENTRADA') {
      setCodigo(existing ? existing.codigo : clean);
      if (existing) {
        setNombre(existing.nombre);
        setCategoria(existing.categoria || 'Repuestos');
        setCosto(String(existing.costo));
        setPrecio(String(existing.precio));
        resetImage(existing.imagen || '');
      } else {
        setNombre('');
        setCategoria('Repuestos');
        setCosto('0');
        setPrecio('0');
        resetImage('');
      }
      setCantidad('1');
      setFormVisible(true);
      return true;
    } else {
      if (!existing) {
        onNotify('error', `Producto con código "${clean}" no encontrado en inventario.`);
        return false;
      }
      if (existing.stock <= 0) {
        onNotify('error', `El producto "${existing.nombre}" no tiene stock disponible.`);
        return false;
      }
      const added = onAddScannerSaleItem(existing);
      if (added !== false) {
        setBarcodeInput('');
        inputRef.current?.focus();
      }
      return added !== false;
    }
  };

  const handleLookupRef = useRef(handleBarcodeLookup);
  useEffect(() => {
    handleLookupRef.current = handleBarcodeLookup;
  });

  useEffect(() => {
    if (prefillCode) {
      setBarcodeInput(prefillCode);
      handleBarcodeLookup(prefillCode);
      onClearPrefill();
    }
  }, [prefillCode]);

  const stopCamera = async () => {
    camSessionRef.current += 1;
    const current = scannerInstanceRef.current;
    scannerInstanceRef.current = null;
    await detenerLectorSeguro(current);
    setCameraActive(false);
    setCameraStarting(false);
    setZoomCap(null);
    setCanSwitchCamera(false);
  };

  useEffect(() => {
    return () => {
      camSessionRef.current += 1;
      const current = scannerInstanceRef.current;
      scannerInstanceRef.current = null;
      void detenerLectorSeguro(current);
    };
  }, []);

  const startCameraWithDevice = async (preferredDeviceId?: string | null) => {
    const sessionId = ++camSessionRef.current;
    scanLockRef.current = false;

    await detenerLectorSeguro(scannerInstanceRef.current);
    scannerInstanceRef.current = null;

    flushSync(() => {
      setCameraError(null);
      setCameraStarting(true);
      setCameraActive(true);
      setZoomCap(null);
    });

    try {
      const qr = await crearLectorCamara('qr-reader-container');
      if (camSessionRef.current !== sessionId) {
        await detenerLectorSeguro(qr);
        return;
      }
      scannerInstanceRef.current = qr;
      const result = await iniciarMejorCamara(
        qr,
        (decodedText) => {
          if (scanLockRef.current || camSessionRef.current !== sessionId) return;
          scanLockRef.current = true;
          setBarcodeInput(decodedText);
          const ok = handleLookupRef.current(decodedText);
          sonidoEscaneo(ok);
          void stopCamera();
        },
        preferredDeviceId,
      );
      if (camSessionRef.current !== sessionId) {
        await detenerLectorSeguro(qr);
        scannerInstanceRef.current = null;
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
      await stopCamera();
      const friendly = describeCameraError(err);
      setCameraError(friendly);
      onNotify('error', friendly);
    }
  };

  const toggleCamera = async () => {
    if (cameraActive) {
      await stopCamera();
      return;
    }
    await startCameraWithDevice();
  };

  const handleSwitchCamera = async () => {
    if (cameras.length <= 1 || cameraStarting) return;
    const currentIdx = cameras.findIndex((c) => c.id === activeCameraId);
    const nextCamera = cameras[(currentIdx + 1) % cameras.length];
    if (nextCamera) {
      await startCameraWithDevice(nextCamera.id);
    }
  };

  const handleZoomChange = (val: number) => {
    setZoomVal(val);
    localStorage.setItem(CLAVE_ZOOM, String(val));
    try {
      scannerInstanceRef.current
        ?.applyVideoConstraints({advanced: [{zoom: val}]} as unknown as MediaTrackConstraints)
        .catch(() => undefined);
    } catch {
      // ignore
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleBarcodeLookup(barcodeInput);
    }
  };

  const handleConfirmEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (imageBusy) return;
    const cleanCode = codigo.trim();
    if (!cleanCode) {
      onNotify('error', 'El código del producto no puede estar vacío.');
      return;
    }
    if (!nombre.trim()) {
      onNotify('error', 'Ingresá el nombre del repuesto o producto.');
      return;
    }
    const imgCheck = validateImageForSubmit();
    if (!imgCheck.ok) return;

    const parsedQty = parseInt(cantidad || '1', 10);
    const qty = Math.max(1, Number.isFinite(parsedQty) ? parsedQty : 1);
    const parsedCosto = parseFloat(costo || '0');
    const parsedPrecio = parseFloat(precio || '0');
    onStockEntry(
      {
        codigo: cleanCode,
        nombre: nombre.trim(),
        categoria: categoria.trim() || 'Repuestos',
        costo: Math.max(0, Number.isFinite(parsedCosto) ? parsedCosto : 0),
        precio: Math.max(0, Number.isFinite(parsedPrecio) ? parsedPrecio : 0),
        stock: qty,
        ...(imgCheck.imagen ? {imagen: imgCheck.imagen} : {}),
      },
      qty,
    );
    resetImage('');
    setFormVisible(false);
    setBarcodeInput('');
    inputRef.current?.focus();
  };

  const cartUnits = scannerCart.reduce((s, x) => s + x.cantidad, 0);
  const cartSubtotal = scannerCart.reduce(
    (s, x) => s + (Number(x.prod.precio) || 0) * x.cantidad,
    0,
  );

  return (
    <div className="space-y-6 min-w-0">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 break-words">
          Escáner y Movimiento de Stock
        </h1>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
        <button
          type="button"
          onClick={() => {
            onChangeMode('ENTRADA');
            setFormVisible(false);
            resetImage('');
          }}
          className={`flex items-center justify-center gap-2.5 py-3.5 px-4 sm:px-5 rounded-xl text-sm font-bold transition-colors border min-w-0 text-center cursor-pointer ${
            mode === 'ENTRADA'
              ? 'bg-teal-700 text-white border-teal-700'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <ArrowDownToLine className="w-4 h-4 shrink-0" />
          <span>Modo Ingreso (Stockear)</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onChangeMode('VENTA');
            setFormVisible(false);
            resetImage('');
          }}
          className={`flex items-center justify-center gap-2.5 py-3.5 px-4 sm:px-5 rounded-xl text-sm font-bold transition-colors border min-w-0 text-center cursor-pointer ${
            mode === 'VENTA'
              ? 'bg-red-600 text-white border-red-600'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <ShoppingCart className="w-4 h-4 shrink-0" />
          <span>Modo Egreso (Venta / Salida)</span>
        </button>
      </div>

      {/* Dark Scanner Console */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-6 lg:p-8 border border-slate-800 min-w-0 overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center min-w-0">
          <div className={`${cameraActive ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-4 min-w-0`}>
            <span
              className={`inline-block px-3 py-1 rounded-md text-xs font-bold tracking-wide uppercase ${
                mode === 'ENTRADA' ? 'bg-teal-700 text-white' : 'bg-red-600 text-white'
              }`}
            >
              {mode === 'ENTRADA'
                ? 'Módulo de ingreso rápido'
                : 'Módulo de egreso / salida'}
            </span>

            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-white">
                {mode === 'ENTRADA'
                  ? 'Carga Directa de Stock con Código de Barras'
                  : 'Salida de Stock por Venta o Reparación'}
              </h2>
              <p className="text-sm text-slate-300 mt-1">
                Utilizá pistola USB, cámara o escribí el código para operar.
              </p>
            </div>

            <div>
              <label
                htmlFor="scanner-barcode-input"
                className="block text-xs font-semibold uppercase tracking-wider text-teal-300 mb-2"
              >
                Escanear Código de Barras
              </label>
              <div className="flex items-stretch gap-2 min-w-0">
                <div className="relative flex-1 min-w-0">
                  <ScanBarcode className="w-5 h-5 text-teal-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={inputRef}
                    id="scanner-barcode-input"
                    type="text"
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Ingrese código y presione Enter..."
                    className="w-full min-w-0 pl-11 pr-3 py-3.5 rounded-xl bg-slate-950 border-2 border-teal-500 text-teal-100 placeholder:text-slate-400 font-mono text-sm focus:outline-none focus:border-teal-300"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleBarcodeLookup(barcodeInput)}
                  className="px-3.5 sm:px-4 py-3 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Buscar
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={toggleCamera}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-semibold border border-slate-700 transition-colors"
              >
                {cameraActive ? (
                  <>
                    <CameraOff className="w-4 h-4 text-red-400" />
                    <span>Cerrar Cámara</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4 text-teal-400" />
                    <span>Escanear con la Cámara</span>
                  </>
                )}
              </button>
            </div>

            {cameraError && (
              <p className="text-xs text-red-300 bg-red-950/50 border border-red-800/70 rounded-lg px-3 py-2">
                {cameraError}
              </p>
            )}
          </div>

          {cameraActive && (
            <div className="lg:col-span-5 min-w-0 w-full">
              <div className="rounded-xl bg-slate-950 border border-slate-700 p-3 text-center space-y-2.5 min-w-0 overflow-hidden">
                <div
                  id="qr-reader-container"
                  className="w-full min-h-[220px] max-w-full overflow-hidden rounded-lg bg-slate-900"
                />
                {cameraStarting && (
                  <p className="text-xs text-teal-300">Iniciando cámara...</p>
                )}
                {zoomCap && (
                  <div className="flex items-center gap-2 text-xs text-slate-200 pt-1 min-w-0">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <ZoomIn className="w-4 h-4 text-teal-400 shrink-0" />
                      <input
                        type="range"
                        min={zoomCap.min}
                        max={zoomCap.max}
                        step={zoomCap.step}
                        value={zoomVal}
                        onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
                        className="flex-1 min-w-0 accent-teal-500"
                        aria-label="Zoom de la cámara"
                      />
                      <span className="font-mono w-10 text-right tabular-nums shrink-0">
                        {zoomVal.toFixed(1)}x
                      </span>
                    </div>
                  </div>
                )}
                {canSwitchCamera && cameras.length > 1 && !cameraStarting && (
                  <div className="flex justify-center pt-0.5">
                    <button
                      type="button"
                      onClick={handleSwitchCamera}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
                    >
                      <SwitchCamera className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                      <span>Cambiar lente / cámara</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Venta en curso banner */}
      {scannerCart.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 min-w-0">
          <div className="flex items-center gap-3 text-sm text-red-900 min-w-0">
            <ShoppingCart className="w-5 h-5 text-red-600 shrink-0" />
            <div className="min-w-0 break-words">
              <strong>Venta en curso:</strong>{' '}
              <span className="tabular-nums">
                {cartUnits} artículo(s) · {formatARS(cartSubtotal)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <button
              type="button"
              onClick={onOpenScannerConfirm}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
            >
              <Receipt className="w-3.5 h-3.5 shrink-0" />
              <span>Ver y confirmar</span>
            </button>
            <button
              type="button"
              onClick={onClearScannerCart}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-300 bg-white hover:bg-red-100 text-red-700 text-xs font-bold"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>Vaciar</span>
            </button>
          </div>
        </div>
      )}

      {/* Product Detail Card for Stock Entry */}
      {formVisible && mode === 'ENTRADA' && (
        <form
          onSubmit={handleConfirmEntry}
          className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 space-y-5 min-w-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 min-w-0">
            <h3 className="text-base font-bold text-slate-900">
              Detalles del Producto Escaneado
            </h3>
            <span className="text-xs font-mono text-slate-500 break-all">Código {codigo}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 min-w-0">
            <div className="lg:col-span-1 min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Código
              </label>
              <input
                type="text"
                value={codigo}
                readOnly
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono text-sm text-slate-700"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-2 min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nombre del Repuesto / Producto
              </label>
              <input
                type="text"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                required
                placeholder="Ej: Módulo Display Samsung A12"
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Categoría
              </label>
              <input
                type="text"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Costo ($)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={costo}
                onChange={(e) => setCosto(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Precio Venta ($)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={precio}
                onChange={(e) => setPrecio(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          {/* Imagen opcional para el Catálogo */}
          <ProductImageField
            productName={nombre}
            helperNote="Opcional: podés cargarla ahora o agregarla más adelante desde Inventario."
            imagen={imagen}
            imageUrlInput={imageUrlInput}
            imageBusy={imageBusy}
            imageError={imageError}
            previewLoadFailed={previewLoadFailed}
            fileInputRef={fileInputRef}
            onPreviewError={() => setPreviewLoadFailed(true)}
            onFileSelected={handleFileSelected}
            onUrlInputChange={handleUrlInputChange}
            onClearImage={handleClearImage}
          />

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2 border-t border-slate-100 min-w-0">
            <div className="w-full sm:w-40 min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Cantidad a Ingresar
              </label>
              <input
                type="number"
                min="1"
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value)}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-900 tabular-nums focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  setFormVisible(false);
                  resetImage('');
                }}
                className="flex-1 sm:flex-initial px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={imageBusy}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>Confirmar Ingreso</span>
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
