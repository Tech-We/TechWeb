import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import {
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  CheckCircle2,
  Wrench,
  Package,
  Camera,
  CameraOff,
  CornerDownLeft,
  ZoomIn,
  SwitchCamera,
} from 'lucide-react';
import type {Html5Qrcode} from 'html5-qrcode';
import type {CartItem, PaymentMethod, Product, RepairOrder} from '../types';
import {formatARS, roundCurrency} from '../utils/format';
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

interface PosSectionProps {
  productos: Product[];
  reparaciones: RepairOrder[];
  modalOpen: boolean;
  onCheckout: (payload: {
    items: CartItem[];
    descuento: number;
    metodoPago: PaymentMethod;
    pagaCon: number;
  }) => boolean | void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function PosSection({
  productos,
  reparaciones,
  modalOpen,
  onCheckout,
  onNotify,
}: PosSectionProps) {
  const [posTab, setPosTab] = useState<'productos' | 'reparaciones'>('productos');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [lastScanStatus, setLastScanStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [descuentoStr, setDescuentoStr] = useState('0');
  const [metodoPago, setMetodoPago] = useState<PaymentMethod>('Efectivo');
  const [pagaConStr, setPagaConStr] = useState('');

  // Camera state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [zoomCap, setZoomCap] = useState<ZoomCapabilities | null>(null);
  const [zoomVal, setZoomVal] = useState(1);
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [activeCameraId, setActiveCameraId] = useState<string | null>(null);
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);

  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const posCameraRef = useRef<Html5Qrcode | null>(null);
  const camSessionRef = useRef(0);
  const lastCamScanRef = useRef<{code: string; time: number}>({code: '', time: 0});
  const usbBufferRef = useRef<{buf: string; lastTime: number}>({buf: '', lastTime: 0});
  const cartRef = useRef<CartItem[]>(cart);
  cartRef.current = cart;

  useEffect(() => {
    barcodeInputRef.current?.focus();
    return () => {
      if (posCameraRef.current) {
        if (posCameraRef.current.isScanning) {
          posCameraRef.current.stop().catch(() => undefined);
        }
        posCameraRef.current = null;
      }
    };
  }, []);

  // Keep cart maxStock & prices synchronized with live inventory/repairs updates
  useEffect(() => {
    setCart((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next: CartItem[] = [];
      for (const item of prev) {
        if (item.es_reparacion && item.id) {
          const liveRep = reparaciones.find((r) => r.id === item.id);
          if (!liveRep || liveRep.estado === 'Retirado') {
            changed = true;
            continue;
          }
          const liveSaldo = roundCurrency(
            Math.max(0, (liveRep.presupuesto || 0) - (liveRep.senia || 0)),
          );
          if (liveSaldo !== item.precio) {
            changed = true;
            next.push({...item, precio: liveSaldo});
          } else {
            next.push(item);
          }
        } else if (item.codigo) {
          const liveProd = productos.find((p) => p.codigo === item.codigo);
          if (!liveProd || liveProd.stock <= 0) {
            changed = true;
            continue;
          }
          const cappedQty = Math.min(item.cantidad, liveProd.stock);
          if (
            cappedQty !== item.cantidad ||
            liveProd.stock !== item.maxStock ||
            liveProd.precio !== item.precio ||
            liveProd.nombre !== item.nombre
          ) {
            changed = true;
            next.push({
              ...item,
              nombre: liveProd.nombre,
              precio: liveProd.precio,
              cantidad: cappedQty,
              maxStock: liveProd.stock,
            });
          } else {
            next.push(item);
          }
        } else {
          next.push(item);
        }
      }
      return changed ? next : prev;
    });
  }, [productos, reparaciones]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return productos.filter(
      (p) =>
        !q ||
        p.nombre.toLowerCase().includes(q) ||
        p.codigo.toLowerCase().includes(q) ||
        p.categoria.toLowerCase().includes(q),
    );
  }, [productos, searchQuery]);

  const pendingRepairs = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return reparaciones
      .filter((r) => r.estado !== 'Retirado')
      .filter(
        (r) =>
          !q ||
          r.n_orden.toLowerCase().includes(q) ||
          r.cliente.toLowerCase().includes(q) ||
          r.equipo.toLowerCase().includes(q),
      );
  }, [reparaciones, searchQuery]);

  const addProductToCart = useCallback(
    (prod: Product): boolean => {
      if (prod.stock <= 0) {
        onNotify('error', `"${prod.nombre}" no tiene stock disponible.`);
        return false;
      }

      const currentCart = cartRef.current;
      const existing = currentCart.find(
        (i) => !i.es_reparacion && i.codigo === prod.codigo,
      );
      if (existing) {
        if (existing.cantidad >= prod.stock) {
          onNotify(
            'error',
            `Sin stock suficiente de "${prod.nombre}" (disponible: ${prod.stock}).`,
          );
          return false;
        }
        const nextCart = currentCart.map((i) =>
          !i.es_reparacion && i.codigo === prod.codigo
            ? {...i, cantidad: i.cantidad + 1, maxStock: prod.stock}
            : i,
        );
        cartRef.current = nextCart;
        setCart(nextCart);
        return true;
      }

      const nextCart: CartItem[] = [
        ...currentCart,
        {
          codigo: prod.codigo,
          nombre: prod.nombre,
          precio: prod.precio,
          cantidad: 1,
          es_reparacion: false,
          maxStock: prod.stock,
        },
      ];
      cartRef.current = nextCart;
      setCart(nextCart);
      return true;
    },
    [onNotify],
  );

  const addRepairToCart = useCallback(
    (rep: RepairOrder): boolean => {
      const saldo = roundCurrency(Math.max(0, (rep.presupuesto || 0) - (rep.senia || 0)));
      const currentCart = cartRef.current;
      const already = currentCart.some((i) => i.es_reparacion && i.id === rep.id);
      if (already) {
        onNotify('info', `La orden ${rep.n_orden} ya está en el carrito.`);
        return false;
      }
      const nextCart: CartItem[] = [
        ...currentCart,
        {
          id: rep.id,
          nombre: `Reparación ${rep.n_orden} (${rep.equipo})`,
          precio: saldo,
          cantidad: 1,
          es_reparacion: true,
        },
      ];
      cartRef.current = nextCart;
      setCart(nextCart);
      return true;
    },
    [onNotify],
  );

  const processBarcodePOS = useCallback(
    (rawCode: string) => {
      const code = String(rawCode ?? '').trim();
      if (!code) return;
      const norm = code.toLowerCase();

      const prod = productos.find((p) => p.codigo.toLowerCase() === norm);
      if (prod) {
        const ok = addProductToCart(prod);
        sonidoEscaneo(ok);
        if (ok) {
          setLastScanStatus({
            ok: true,
            message: `${prod.nombre} · ${formatARS(prod.precio, false)} agregado al carrito`,
          });
        }
        return;
      }

      const rep = reparaciones.find(
        (r) => r.n_orden.toLowerCase() === norm && r.estado !== 'Retirado',
      );
      if (rep) {
        const ok = addRepairToCart(rep);
        sonidoEscaneo(ok);
        if (ok) {
          setLastScanStatus({
            ok: true,
            message: `Reparación ${rep.n_orden} · ${rep.cliente} agregada al carrito`,
          });
        }
        return;
      }

      sonidoEscaneo(false);
      setLastScanStatus({
        ok: false,
        message: `Código "${code}" no encontrado en el inventario.`,
      });
      onNotify(
        'error',
        `No hay ningún producto con el código "${code}". Cargalo desde Escáner / Movimiento.`,
      );
    },
    [productos, reparaciones, addProductToCart, addRepairToCart, onNotify],
  );

  const processBarcodePOSRef = useRef(processBarcodePOS);
  useEffect(() => {
    processBarcodePOSRef.current = processBarcodePOS;
  }, [processBarcodePOS]);

  // Global USB barcode wedge listener when POS is active and no modal/input has focus
  useEffect(() => {
    const onDocKeyDown = (e: KeyboardEvent) => {
      if (modalOpen) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.tagName === 'SELECT' ||
          t.isContentEditable)
      ) {
        return;
      }

      const ahora = Date.now();
      if (ahora - usbBufferRef.current.lastTime > 80) {
        usbBufferRef.current.buf = '';
      }
      usbBufferRef.current.lastTime = ahora;

      if (e.key === 'Enter') {
        if (usbBufferRef.current.buf.length >= 3) {
          e.preventDefault();
          processBarcodePOS(usbBufferRef.current.buf);
        }
        usbBufferRef.current.buf = '';
      } else if (e.key.length === 1) {
        usbBufferRef.current.buf += e.key;
      }
    };

    document.addEventListener('keydown', onDocKeyDown);
    return () => document.removeEventListener('keydown', onDocKeyDown);
  }, [modalOpen, processBarcodePOS]);

  const stopCameraPOS = async () => {
    camSessionRef.current += 1;
    const current = posCameraRef.current;
    posCameraRef.current = null;
    await detenerLectorSeguro(current);
    setCameraActive(false);
    setCameraStarting(false);
    setZoomCap(null);
    setCanSwitchCamera(false);
  };

  useEffect(() => {
    return () => {
      camSessionRef.current += 1;
      const current = posCameraRef.current;
      posCameraRef.current = null;
      void detenerLectorSeguro(current);
    };
  }, []);

  const startCameraPOS = async (preferredDeviceId?: string | null) => {
    const sessionId = ++camSessionRef.current;
    await detenerLectorSeguro(posCameraRef.current);
    posCameraRef.current = null;

    flushSync(() => {
      setCameraError(null);
      setCameraStarting(true);
      setCameraActive(true);
      setZoomCap(null);
    });

    try {
      const qr = await crearLectorCamara('pos-qr-reader');
      if (camSessionRef.current !== sessionId) {
        await detenerLectorSeguro(qr);
        return;
      }
      posCameraRef.current = qr;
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
          processBarcodePOSRef.current(decodedText);
        },
        preferredDeviceId,
      );
      if (camSessionRef.current !== sessionId) {
        await detenerLectorSeguro(qr);
        posCameraRef.current = null;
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
      await stopCameraPOS();
      const friendly = describeCameraError(err);
      setCameraError(friendly);
      onNotify('error', friendly);
    }
  };

  const toggleCameraPOS = async () => {
    if (cameraActive) {
      await stopCameraPOS();
      return;
    }
    await startCameraPOS();
  };

  const handleSwitchCameraPOS = async () => {
    if (cameras.length <= 1 || cameraStarting) return;
    const currentIdx = cameras.findIndex((c) => c.id === activeCameraId);
    const nextCamera = cameras[(currentIdx + 1) % cameras.length];
    if (nextCamera) {
      await startCameraPOS(nextCamera.id);
    }
  };

  const handleZoomChangePOS = (val: number) => {
    setZoomVal(val);
    localStorage.setItem(CLAVE_ZOOM, String(val));
    try {
      posCameraRef.current
        ?.applyVideoConstraints({advanced: [{zoom: val}]} as unknown as MediaTrackConstraints)
        .catch(() => undefined);
    } catch {
      // ignore
    }
  };

  const handleManualBarcodeSubmit = () => {
    const clean = barcodeInput.trim();
    if (!clean) {
      barcodeInputRef.current?.focus();
      return;
    }
    processBarcodePOS(clean);
    setBarcodeInput('');
    barcodeInputRef.current?.focus();
  };

  const handleBarcodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleManualBarcodeSubmit();
    }
  };

  const updateCartQty = (index: number, delta: number) => {
    const currentCart = cartRef.current;
    const target = currentCart[index];
    if (!target || target.es_reparacion) return;

    const liveStock = target.codigo
      ? (productos.find((p) => p.codigo === target.codigo)?.stock ?? target.maxStock)
      : target.maxStock;
    const nextQty = target.cantidad + delta;

    if (liveStock !== undefined && nextQty > liveStock) {
      onNotify('error', `Stock máximo disponible: ${liveStock} un.`);
      return;
    }

    const nextCart =
      nextQty <= 0
        ? currentCart.filter((_, idx) => idx !== index)
        : currentCart.map((item, idx) =>
            idx === index ? {...item, cantidad: nextQty, maxStock: liveStock} : item,
          );
    cartRef.current = nextCart;
    setCart(nextCart);
  };

  const removeFromCart = (index: number) => {
    const nextCart = cartRef.current.filter((_, idx) => idx !== index);
    cartRef.current = nextCart;
    setCart(nextCart);
  };

  const subtotal = roundCurrency(
    cart.reduce((sum, item) => sum + item.precio * item.cantidad, 0),
  );
  const rawDescuento = Math.max(0, parseFloat(descuentoStr || '0') || 0);
  const descuento = roundCurrency(Math.min(subtotal, rawDescuento));
  const total = roundCurrency(Math.max(0, subtotal - descuento));

  const parsedPagaCon = parseFloat(pagaConStr || '0');
  const hasExplicitCashInput =
    metodoPago === 'Efectivo' &&
    pagaConStr.trim() !== '' &&
    Number.isFinite(parsedPagaCon) &&
    parsedPagaCon > 0;
  const cashInsufficient = hasExplicitCashInput && parsedPagaCon < total;
  const pagaConNum =
    metodoPago !== 'Efectivo'
      ? total
      : hasExplicitCashInput
        ? roundCurrency(Math.max(0, parsedPagaCon))
        : total;
  const vuelto =
    metodoPago !== 'Efectivo'
      ? 0
      : roundCurrency(Math.max(0, pagaConNum - total));

  const handleFinalize = () => {
    if (cart.length === 0) {
      onNotify('error', 'Agregá al menos un producto o reparación al carrito.');
      return;
    }
    if (cashInsufficient) {
      onNotify(
        'error',
        `El monto ingresado (${formatARS(pagaConNum)}) es menor al total (${formatARS(total)}).`,
      );
      return;
    }
    const ok = onCheckout({
      items: cart,
      descuento,
      metodoPago,
      pagaCon: pagaConNum,
    });
    if (ok !== false) {
      cartRef.current = [];
      setCart([]);
      setDescuentoStr('0');
      setPagaConStr('');
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 break-words">
          Punto de Venta
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
        {/* Left Catalog */}
        <div className="lg:col-span-8 min-w-0 w-full space-y-4">
          {/* Segmented Switch */}
          <div className="bg-white p-1.5 rounded-xl border border-slate-200 grid grid-cols-2 gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setPosTab('productos')}
              className={`flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 px-2.5 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors min-w-0 cursor-pointer ${
                posTab === 'productos'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Package className="w-4 h-4 shrink-0" />
              <span className="truncate">Repuestos / Accesorios</span>
            </button>
            <button
              type="button"
              onClick={() => setPosTab('reparaciones')}
              className={`flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 px-2.5 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors min-w-0 cursor-pointer ${
                posTab === 'reparaciones'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Wrench className="w-4 h-4 shrink-0" />
              <span className="truncate">Cobrar Reparación</span>
            </button>
          </div>

          {/* Search & Barcode + Camera */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center text-xs">
              <label
                htmlFor="pos-barcode-input"
                className="font-bold uppercase tracking-wider text-teal-700"
              >
                Buscar producto por código
              </label>
            </div>

            <div className="flex items-stretch rounded-lg border-2 border-teal-700 overflow-hidden bg-white min-w-0 w-full">
              <div className="flex items-center pl-2.5 sm:pl-3 text-teal-700 shrink-0">
                <ScanBarcode className="w-5 h-5" />
              </div>
              <input
                ref={barcodeInputRef}
                id="pos-barcode-input"
                type="text"
                autoComplete="off"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onKeyDown={handleBarcodeKeyDown}
                placeholder="Código o N° orden..."
                className="flex-1 min-w-0 px-2.5 sm:px-3 py-2.5 text-sm font-mono text-slate-900 placeholder:text-slate-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleManualBarcodeSubmit}
                className="px-3 bg-teal-50 hover:bg-teal-100 text-teal-800 border-l border-teal-100 transition-colors shrink-0 cursor-pointer"
                title="Buscar código"
                aria-label="Buscar código"
              >
                <CornerDownLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleCameraPOS}
                className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {cameraActive ? (
                  <>
                    <CameraOff className="w-4 h-4" />
                    <span className="hidden sm:inline">Cerrar</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4" />
                    <span className="hidden sm:inline">Cámara</span>
                  </>
                )}
              </button>
            </div>

            {cameraActive && (
              <div className="rounded-xl bg-slate-900 text-white p-3 space-y-2 min-w-0 overflow-hidden">
                <div
                  id="pos-qr-reader"
                  className="w-full min-h-[220px] max-w-sm mx-auto overflow-hidden rounded-lg bg-slate-950"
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
                        onChange={(e) => handleZoomChangePOS(parseFloat(e.target.value))}
                        className="flex-1 min-w-0 accent-teal-500"
                      />
                      <span className="font-mono w-10 text-right tabular-nums shrink-0">
                        {zoomVal.toFixed(1)}x
                      </span>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 pt-1">
                  <span className="min-w-0 break-words">Apunte al código: cada lectura se suma al carrito.</span>
                  <div className="flex items-center gap-2 shrink-0">
                    {canSwitchCamera && cameras.length > 1 && !cameraStarting && (
                      <button
                        type="button"
                        onClick={handleSwitchCameraPOS}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold cursor-pointer"
                      >
                        <SwitchCamera className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                        <span>Cambiar</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={stopCameraPOS}
                      className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white font-semibold shrink-0 cursor-pointer"
                    >
                      Cerrar cámara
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

            {lastScanStatus && (
              <p
                className={`text-xs font-medium break-words ${
                  lastScanStatus.ok ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {lastScanStatus.message}
              </p>
            )}

            <div className="relative min-w-0">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nombre, código o N° de orden..."
                className="w-full min-w-0 pl-10 pr-4 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-teal-600"
              />
            </div>
          </div>

          {/* Grid Items */}
          {posTab === 'productos' ? (
            filteredProducts.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 py-12 px-4 text-center text-sm text-slate-600">
                No se encontraron repuestos o accesorios.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5 min-w-0">
                {filteredProducts.map((p) => (
                  <button
                    key={p.codigo}
                    type="button"
                    onClick={() => addProductToCart(p)}
                    disabled={p.stock <= 0}
                    className={`w-full min-w-0 overflow-hidden text-left rounded-xl border p-4 transition-all flex flex-col justify-between gap-3 ${
                      p.stock <= 0
                        ? 'bg-slate-50 border-slate-200 opacity-75 cursor-not-allowed'
                        : 'bg-white border-slate-200 hover:border-teal-600 hover:bg-teal-50/30 cursor-pointer'
                    }`}
                  >
                    <div className="w-full min-w-0">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-600 mb-1.5 min-w-0">
                        <span className="truncate min-w-0">{p.categoria}</span>
                        <span className="font-mono shrink-0 max-w-[45%] truncate">#{p.codigo}</span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 leading-snug break-words [overflow-wrap:anywhere]">
                        {p.nombre}
                      </h3>
                    </div>

                    <div className="w-full flex flex-wrap items-baseline justify-between gap-2 pt-2 border-t border-slate-100 min-w-0">
                      <span
                        className={`text-xs font-semibold tabular-nums ${
                          p.stock <= 2 ? 'text-red-700' : 'text-slate-600'
                        }`}
                      >
                        Stock: {p.stock} un.
                      </span>
                      <span className="text-base font-bold text-teal-700 tabular-nums break-words">
                        {formatARS(p.precio, false)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )
          ) : pendingRepairs.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 py-12 px-4 text-center text-sm text-slate-600">
              No hay reparaciones pendientes de cobro.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
              {pendingRepairs.map((r) => {
                const saldo = Math.max(0, (r.presupuesto || 0) - (r.senia || 0));
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => addRepairToCart(r)}
                    className="w-full min-w-0 overflow-hidden text-left bg-white rounded-xl border border-slate-200 hover:border-teal-600 hover:bg-teal-50/30 p-4 transition-colors flex flex-col justify-between gap-3 cursor-pointer"
                  >
                    <div className="w-full min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1.5 min-w-0">
                        <span className="font-mono font-bold text-slate-900 truncate">
                          {r.n_orden}
                        </span>
                        <span className="font-semibold text-amber-800 shrink-0">{r.estado}</span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 break-words [overflow-wrap:anywhere]">{r.equipo}</h3>
                      <p className="text-xs text-slate-600 mt-0.5 break-words [overflow-wrap:anywhere]">
                        {r.cliente} · Presupuesto {formatARS(r.presupuesto, false)} (Seña{' '}
                        {formatARS(r.senia, false)})
                      </p>
                    </div>
                    <div className="w-full flex flex-wrap items-baseline justify-between gap-2 pt-2 border-t border-slate-100 min-w-0">
                      <span className="text-xs font-medium text-slate-600">
                        Saldo a cobrar
                      </span>
                      <span className="text-base font-bold text-teal-700 tabular-nums break-words">
                        {formatARS(saldo, false)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Sticky Cart */}
        <div className="lg:col-span-4 min-w-0 w-full bg-white rounded-xl border border-slate-200 p-4 sm:p-5 lg:sticky lg:top-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <ShoppingCart className="w-4 h-4 text-teal-700 shrink-0" />
              <h2 className="text-base font-bold text-slate-900 truncate">Carrito de Cobro</h2>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  cartRef.current = [];
                  setCart([]);
                }}
                className="text-xs font-semibold text-red-700 hover:text-red-800 cursor-pointer"
              >
                Vaciar
              </button>
            )}
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 min-w-0">
            {cart.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-600">
                El carrito está vacío. Seleccioná un producto o reparación.
              </p>
            ) : (
              cart.map((item, idx) => (
                <div
                  key={`${item.es_reparacion ? 'rep' : 'prod'}-${item.id ?? item.codigo}`}
                  className="py-2.5 flex items-center justify-between gap-2 min-w-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {item.nombre}
                    </p>
                    <p className="text-xs text-slate-600 tabular-nums">
                      {formatARS(item.precio, false)} c/u
                    </p>
                  </div>

                  {!item.es_reparacion && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCartQty(idx, -1)}
                        className="p-1 rounded border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                        aria-label="Restar unidad"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-6 text-center text-xs font-bold tabular-nums">
                        {item.cantidad}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(idx, 1)}
                        className="p-1 rounded border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                        aria-label="Sumar unidad"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-bold text-teal-700 tabular-nums">
                      {formatARS(item.precio * item.cantidad, false)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeFromCart(idx)}
                      className="text-slate-500 hover:text-red-700 p-1 cursor-pointer"
                      aria-label="Quitar del carrito"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-slate-200 pt-3 space-y-2.5 text-sm min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 text-slate-700 min-w-0">
              <span>Subtotal</span>
              <span className="font-semibold tabular-nums break-words">{formatARS(subtotal)}</span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-slate-700 min-w-0">
              <label htmlFor="pos-discount">Descuento ($)</label>
              <input
                id="pos-discount"
                type="number"
                min="0"
                max={subtotal}
                step="0.01"
                value={descuentoStr}
                onChange={(e) => setDescuentoStr(e.target.value)}
                className="w-28 max-w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-right font-semibold tabular-nums text-slate-900 focus:outline-none focus:border-teal-600"
              />
            </div>

            {rawDescuento > subtotal && subtotal > 0 && (
              <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                El descuento se ajustó al subtotal ({formatARS(subtotal)}).
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-base font-bold text-slate-900 min-w-0">
              <span>Total a Cobrar</span>
              <span className="text-lg sm:text-xl text-teal-700 tabular-nums break-words">{formatARS(total)}</span>
            </div>
          </div>

          <div className="space-y-3 pt-1 min-w-0">
            <div className="min-w-0">
              <label
                htmlFor="pos-payment-method"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Método de Pago
              </label>
              <select
                id="pos-payment-method"
                value={metodoPago}
                onChange={(e) => {
                  const nextMethod = e.target.value as PaymentMethod;
                  setMetodoPago(nextMethod);
                  if (nextMethod !== 'Efectivo') {
                    setPagaConStr('');
                  }
                }}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-teal-600"
              >
                <option value="Efectivo">Efectivo</option>
                <option value="Transferencia">Transferencia</option>
                <option value="Tarjeta de Débito">Tarjeta de Débito</option>
                <option value="Tarjeta de Crédito">Tarjeta de Crédito</option>
              </select>
            </div>

            {metodoPago === 'Efectivo' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
                <div className="min-w-0">
                  <label
                    htmlFor="pos-paga-con"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Paga con ($)
                  </label>
                  <input
                    id="pos-paga-con"
                    type="number"
                    min="0"
                    step="0.01"
                    value={pagaConStr}
                    onChange={(e) => setPagaConStr(e.target.value)}
                    placeholder={String(total)}
                    className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold tabular-nums text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-teal-600"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Vuelto ($)
                  </label>
                  <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm font-bold text-teal-700 tabular-nums truncate">
                    {formatARS(vuelto)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between gap-2 text-xs text-slate-700 min-w-0">
                <span className="font-medium">Pago exacto ({metodoPago})</span>
                <span className="font-bold text-teal-700 tabular-nums shrink-0">{formatARS(total)}</span>
              </div>
            )}

            {cashInsufficient && (
              <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 break-words">
                Faltan {formatARS(roundCurrency(total - pagaConNum))} para cubrir el total.
              </p>
            )}

            <button
              type="button"
              onClick={handleFinalize}
              disabled={cashInsufficient}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Finalizar y Cobrar</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
