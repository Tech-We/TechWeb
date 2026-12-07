import type {User} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  CatalogProductItem,
  Product,
  PublicCatalogMeta,
  RepairOrder,
  RepairStatus,
  SaleItem,
  SaleRecord,
} from '../types';
import {getActiveDb} from './firebaseClient';
import {handleFirestoreError, OperationType} from './firestoreErrors';
import {sanitizeProductImageValue} from './productImage';
import {STORE_ADDRESS, STORE_CONTACT} from './thermalPrint';

export const DEFAULT_CATALOG_STORE_NAME = 'TECH — Servicio Técnico Especializado';

export interface CloudDataset {
  productos: Product[];
  reparaciones: RepairOrder[];
  historial: SaleRecord[];
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;

function sanitizeToValidDocId(prefix: string, rawKey: string): string {
  const trimmed = String(rawKey ?? '').trim();
  const candidate = `${prefix}${trimmed}`;
  if (candidate.length >= 1 && candidate.length <= 128 && VALID_ID_RE.test(candidate)) {
    return candidate;
  }
  // Deterministic hex encoding for arbitrary barcodes (spaces, slashes, dots, unicode)
  let hex = '';
  for (let i = 0; i < trimmed.length; i++) {
    hex += trimmed.charCodeAt(i).toString(16).padStart(4, '0');
  }
  const encoded = `${prefix}h_${hex || 'empty'}`;
  return encoded.slice(0, 128);
}

function productDocId(codigo: string): string {
  return sanitizeToValidDocId('p_', codigo);
}

function repairDocId(r: RepairOrder): string {
  return sanitizeToValidDocId('r_', String(r.id));
}

function saleDocId(nRecibo: string): string {
  return sanitizeToValidDocId('s_', nRecibo);
}

function buildProductPayload(uid: string, p: Product, includeCreateFields: boolean) {
  const base = {
    nombre: String(p.nombre || 'Producto').slice(0, 160),
    categoria: String(p.categoria || 'Repuestos').slice(0, 80),
    costo: Math.max(0, Number(p.costo) || 0),
    precio: Math.max(0, Number(p.precio) || 0),
    stock: Math.max(0, Number(p.stock) || 0),
    imagen: sanitizeProductImageValue(p.imagen),
    updatedAt: serverTimestamp(),
  };
  if (includeCreateFields) {
    return {
      ownerUid: uid,
      codigo: String(p.codigo).slice(0, 64),
      ...base,
      createdAt: serverTimestamp(),
    };
  }
  return base;
}

export function sanitizeProductForPublicCatalog(p: Product): CatalogProductItem {
  const cleanImagen = sanitizeProductImageValue(p.imagen);
  return {
    codigo: String(p.codigo).slice(0, 64),
    nombre: String(p.nombre || 'Producto').slice(0, 160),
    categoria: String(p.categoria || 'Repuestos').slice(0, 80),
    precio: Math.max(0, Number(p.precio) || 0),
    stock: Math.max(0, Number(p.stock) || 0),
    ...(cleanImagen ? {imagen: cleanImagen} : {}),
  };
}

function buildCatalogItemPayload(
  uid: string,
  p: Product,
  includeCreateFields: boolean,
): Record<string, unknown> {
  const clean = sanitizeProductForPublicCatalog(p);
  const base = {
    nombre: clean.nombre,
    categoria: clean.categoria,
    precio: clean.precio,
    stock: clean.stock,
    imagen: clean.imagen ?? '',
    updatedAt: serverTimestamp(),
  };
  if (includeCreateFields) {
    return {
      ownerUid: uid,
      codigo: clean.codigo,
      ...base,
      createdAt: serverTimestamp(),
    };
  }
  return base;
}

function catalogFieldsDiffer(a: Product, b: Product): boolean {
  const ca = sanitizeProductForPublicCatalog(a);
  const cb = sanitizeProductForPublicCatalog(b);
  return (
    ca.nombre !== cb.nombre ||
    ca.categoria !== cb.categoria ||
    ca.precio !== cb.precio ||
    ca.stock !== cb.stock ||
    (ca.imagen ?? '') !== (cb.imagen ?? '')
  );
}

function buildRepairPayload(uid: string, r: RepairOrder, includeCreateFields: boolean) {
  const validStatuses: RepairStatus[] = [
    'En Reparación',
    'Listo para Entregar',
    'Retirado',
  ];
  const estado: RepairStatus = validStatuses.includes(r.estado)
    ? r.estado
    : 'En Reparación';

  const updatable = {
    cliente: String(r.cliente || 'Cliente').slice(0, 120),
    telefono: String(r.telefono ?? '').slice(0, 40),
    equipo: String(r.equipo || 'Equipo').slice(0, 160),
    falla: String(r.falla ?? '').slice(0, 500),
    estado,
    presupuesto: Math.max(0, Number(r.presupuesto) || 0),
    senia: Math.max(0, Number(r.senia) || 0),
    costo_repuesto: Math.max(0, Number(r.costo_repuesto) || 0),
    fecha: String(r.fecha || '').slice(0, 32) || new Date().toISOString().slice(0, 10),
    updatedAt: serverTimestamp(),
  };

  if (includeCreateFields) {
    const cleanOrder = sanitizeToValidDocId('', String(r.n_orden || `TFX-${r.id}`)).slice(0, 32);
    return {
      ownerUid: uid,
      id: Math.max(0, Number(r.id) || 0),
      n_orden: cleanOrder,
      ...updatable,
      createdAt: serverTimestamp(),
    };
  }
  return updatable;
}

function sanitizeSaleItems(items?: SaleItem[]): SaleItem[] | undefined {
  if (!Array.isArray(items)) return undefined;
  return items.slice(0, 100).map((it) => {
    const clean: SaleItem = {
      nombre: String(it.nombre || 'Item').slice(0, 160),
      precio: Math.max(0, Number(it.precio) || 0),
      cantidad: Math.max(1, Number(it.cantidad) || 1),
    };
    if (it.codigo !== undefined) clean.codigo = String(it.codigo).slice(0, 64);
    if (it.costo !== undefined) clean.costo = Math.max(0, Number(it.costo) || 0);
    if (it.es_reparacion !== undefined) clean.es_reparacion = Boolean(it.es_reparacion);
    return clean;
  });
}

function buildSalePayload(uid: string, s: SaleRecord, includeCreateFields: boolean) {
  const updatable: Record<string, unknown> = {
    fecha: String(s.fecha || '').slice(0, 32) || new Date().toISOString().slice(0, 19).replace('T', ' '),
    detalle: String(s.detalle || 'Venta').slice(0, 600),
    metodo_pago: String(s.metodo_pago || 'Efectivo').slice(0, 40),
    total: Math.max(0, Number(s.total) || 0),
    updatedAt: serverTimestamp(),
  };

  if (typeof s.descuento === 'number' && Number.isFinite(s.descuento)) {
    updatable.descuento = Math.max(0, s.descuento);
  }
  if (typeof s.paga_con === 'number' && Number.isFinite(s.paga_con)) {
    updatable.paga_con = Math.max(0, s.paga_con);
  }
  if (typeof s.vuelto === 'number' && Number.isFinite(s.vuelto)) {
    updatable.vuelto = Math.max(0, s.vuelto);
  }
  if (typeof s.editado === 'string' && s.editado.length > 0) {
    updatable.editado = s.editado.slice(0, 40);
  }
  const cleanItems = sanitizeSaleItems(s.items);
  if (cleanItems !== undefined) {
    updatable.items = cleanItems;
  }

  if (includeCreateFields) {
    const cleanReceipt = sanitizeToValidDocId('', String(s.n_recibo || 'TFX-REC-1')).slice(0, 40);
    return {
      ownerUid: uid,
      n_recibo: cleanReceipt,
      ...updatable,
      createdAt: serverTimestamp(),
    };
  }
  return updatable;
}

export async function ensureUserProfile(user: User): Promise<void> {
  const firestore = getActiveDb();
  const userRef = doc(firestore, 'users', user.uid);
  const path = `users/${user.uid}`;
  try {
    const snap = await getDoc(userRef);
    const email = (user.email || `${user.uid}@google.local`).slice(0, 160);
    const displayName = user.displayName ? user.displayName.slice(0, 120) : undefined;
    const photoURL = user.photoURL ? user.photoURL.slice(0, 500) : undefined;

    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        ownerUid: user.uid,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (displayName) payload.displayName = displayName;
      if (photoURL) payload.photoURL = photoURL;
      await setDoc(userRef, payload);
    } else {
      const updatePayload: Record<string, unknown> = {
        email,
        updatedAt: serverTimestamp(),
      };
      if (displayName) updatePayload.displayName = displayName;
      if (photoURL) updatePayload.photoURL = photoURL;
      await updateDoc(userRef, updatePayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

function mapDocToProduct(data: Record<string, unknown>): Product {
  const cleanImagen = sanitizeProductImageValue(data.imagen);
  return {
    codigo: String(data.codigo ?? ''),
    nombre: String(data.nombre ?? ''),
    categoria: String(data.categoria ?? 'Repuestos'),
    costo: Number(data.costo) || 0,
    precio: Number(data.precio) || 0,
    stock: Number(data.stock) || 0,
    ...(cleanImagen ? {imagen: cleanImagen} : {}),
  };
}

function mapDocToRepair(data: Record<string, unknown>): RepairOrder {
  return {
    id: Number(data.id) || 0,
    n_orden: String(data.n_orden ?? ''),
    cliente: String(data.cliente ?? ''),
    telefono: String(data.telefono ?? ''),
    equipo: String(data.equipo ?? ''),
    falla: String(data.falla ?? ''),
    estado: (data.estado as RepairStatus) || 'En Reparación',
    presupuesto: Number(data.presupuesto) || 0,
    senia: Number(data.senia) || 0,
    costo_repuesto: Number(data.costo_repuesto) || 0,
    fecha: String(data.fecha ?? ''),
  };
}

function mapDocToSale(data: Record<string, unknown>): SaleRecord {
  const sale: SaleRecord = {
    n_recibo: String(data.n_recibo ?? ''),
    fecha: String(data.fecha ?? ''),
    detalle: String(data.detalle ?? ''),
    metodo_pago: String(data.metodo_pago ?? 'Efectivo'),
    total: Number(data.total) || 0,
  };
  if (typeof data.descuento === 'number') sale.descuento = data.descuento;
  if (typeof data.paga_con === 'number') sale.paga_con = data.paga_con;
  if (typeof data.vuelto === 'number') sale.vuelto = data.vuelto;
  if (typeof data.editado === 'string') sale.editado = data.editado;
  if (Array.isArray(data.items)) sale.items = data.items as SaleItem[];
  return sale;
}

export async function fetchUserCloudData(uid: string): Promise<CloudDataset> {
  try {
    const firestore = getActiveDb();
    const prodQ = query(
      collection(firestore, 'users', uid, 'productos'),
      where('ownerUid', '==', uid),
    );
    const repQ = query(
      collection(firestore, 'users', uid, 'reparaciones'),
      where('ownerUid', '==', uid),
    );
    const histQ = query(
      collection(firestore, 'users', uid, 'historial'),
      where('ownerUid', '==', uid),
    );

    const [prodSnap, repSnap, histSnap] = await Promise.all([
      getDocs(prodQ),
      getDocs(repQ),
      getDocs(histQ),
    ]);

    const productos = prodSnap.docs
      .map((d) => mapDocToProduct(d.data() as Record<string, unknown>))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));

    const reparaciones = repSnap.docs
      .map((d) => mapDocToRepair(d.data() as Record<string, unknown>))
      .sort((a, b) => a.id - b.id);

    const historial = histSnap.docs
      .map((d) => mapDocToSale(d.data() as Record<string, unknown>))
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.n_recibo.localeCompare(b.n_recibo));

    return {productos, reparaciones, historial};
  } catch (err) {
    return handleFirestoreError(err, OperationType.LIST, `users/${uid}`);
  }
}

export function subscribeUserCloudData(
  uid: string,
  callbacks: {
    onProductos: (items: Product[]) => void;
    onReparaciones: (items: RepairOrder[]) => void;
    onHistorial: (items: SaleRecord[]) => void;
    onError: (err: Error) => void;
  },
): Unsubscribe {
  const firestore = getActiveDb();
  const prodQ = query(
    collection(firestore, 'users', uid, 'productos'),
    where('ownerUid', '==', uid),
  );
  const repQ = query(
    collection(firestore, 'users', uid, 'reparaciones'),
    where('ownerUid', '==', uid),
  );
  const histQ = query(
    collection(firestore, 'users', uid, 'historial'),
    where('ownerUid', '==', uid),
  );

  const reportError = (err: unknown, path: string) => {
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch (wrapped) {
      callbacks.onError(
        wrapped instanceof Error ? wrapped : new Error(String(wrapped)),
      );
    }
  };

  const unsubProd = onSnapshot(
    prodQ,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDocToProduct(d.data() as Record<string, unknown>))
        .sort((a, b) => a.nombre.localeCompare(b.nombre));
      callbacks.onProductos(items);
    },
    (err) => reportError(err, `users/${uid}/productos`),
  );

  const unsubRep = onSnapshot(
    repQ,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDocToRepair(d.data() as Record<string, unknown>))
        .sort((a, b) => a.id - b.id);
      callbacks.onReparaciones(items);
    },
    (err) => reportError(err, `users/${uid}/reparaciones`),
  );

  const unsubHist = onSnapshot(
    histQ,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDocToSale(d.data() as Record<string, unknown>))
        .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.n_recibo.localeCompare(b.n_recibo));
      callbacks.onHistorial(items);
    },
    (err) => reportError(err, `users/${uid}/historial`),
  );

  return () => {
    unsubProd();
    unsubRep();
    unsubHist();
  };
}

function stableStringify(obj: unknown): string {
  return JSON.stringify(obj, (_, val) => {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      return Object.keys(val)
        .sort()
        .reduce<Record<string, unknown>>((acc, k) => {
          acc[k] = (val as Record<string, unknown>)[k];
          return acc;
        }, {});
    }
    return val;
  });
}

const ensuredCatalogUids = new Set<string>();
const syncedCatalogUids = new Set<string>();
const syncedCatalogItemIdsByUid = new Map<string, Set<string>>();

export function clearCatalogSyncCache(): void {
  ensuredCatalogUids.clear();
  syncedCatalogUids.clear();
  syncedCatalogItemIdsByUid.clear();
}

function mapDocToCatalogItem(data: Record<string, unknown>): CatalogProductItem {
  const cleanImagen = sanitizeProductImageValue(data.imagen);
  return {
    codigo: String(data.codigo ?? ''),
    nombre: String(data.nombre ?? ''),
    categoria: String(data.categoria ?? 'Repuestos'),
    precio: Math.max(0, Number(data.precio) || 0),
    stock: Math.max(0, Number(data.stock) || 0),
    ...(cleanImagen ? {imagen: cleanImagen} : {}),
  };
}

function mapDocToCatalogMeta(
  catalogUid: string,
  data: Record<string, unknown>,
): PublicCatalogMeta {
  const rawUpdated = data.updatedAt as {toMillis?: () => number} | undefined;
  return {
    ownerUid: String(data.ownerUid ?? catalogUid),
    storeName: String(data.storeName ?? DEFAULT_CATALOG_STORE_NAME),
    address: String(data.address ?? STORE_ADDRESS),
    contact: String(data.contact ?? STORE_CONTACT),
    updatedAtMs:
      rawUpdated && typeof rawUpdated.toMillis === 'function'
        ? rawUpdated.toMillis()
        : undefined,
  };
}

export async function ensurePublicCatalogDoc(
  uid: string,
  metaUpdate?: Partial<Pick<PublicCatalogMeta, 'storeName' | 'address' | 'contact'>>,
): Promise<void> {
  if (!metaUpdate && ensuredCatalogUids.has(uid)) return;
  const firestore = getActiveDb();
  const catalogRef = doc(firestore, 'catalogos', uid);
  const path = `catalogos/${uid}`;
  try {
    const snap = await getDoc(catalogRef);

    if (!snap.exists()) {
      const storeName = String(
        metaUpdate?.storeName || DEFAULT_CATALOG_STORE_NAME,
      ).slice(0, 120);
      const address = String(metaUpdate?.address ?? STORE_ADDRESS).slice(0, 160);
      const contact = String(metaUpdate?.contact ?? STORE_CONTACT).slice(0, 40);
      await setDoc(catalogRef, {
        ownerUid: uid,
        storeName: storeName || DEFAULT_CATALOG_STORE_NAME,
        address,
        contact,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (metaUpdate) {
      const existingData = snap.data() as Record<string, unknown>;
      const nextStoreName = String(
        metaUpdate.storeName ?? existingData.storeName ?? DEFAULT_CATALOG_STORE_NAME,
      ).slice(0, 120);
      const nextAddress = String(
        metaUpdate.address ?? existingData.address ?? STORE_ADDRESS,
      ).slice(0, 160);
      const nextContact = String(
        metaUpdate.contact ?? existingData.contact ?? STORE_CONTACT,
      ).slice(0, 40);
      await updateDoc(catalogRef, {
        storeName: nextStoreName || DEFAULT_CATALOG_STORE_NAME,
        address: nextAddress,
        contact: nextContact,
        updatedAt: serverTimestamp(),
      });
    }
    ensuredCatalogUids.add(uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchPublicCatalogMeta(
  catalogUid: string,
): Promise<PublicCatalogMeta | null> {
  if (!VALID_ID_RE.test(catalogUid)) return null;
  const firestore = getActiveDb();
  const path = `catalogos/${catalogUid}`;
  try {
    const snap = await getDoc(doc(firestore, 'catalogos', catalogUid));
    if (!snap.exists()) return null;
    return mapDocToCatalogMeta(catalogUid, snap.data() as Record<string, unknown>);
  } catch (err) {
    return handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function syncFullPublicCatalog(
  uid: string,
  productos: Product[],
): Promise<void> {
  const firestore = getActiveDb();
  await ensurePublicCatalogDoc(uid);

  type Op =
    | {kind: 'set'; ref: ReturnType<typeof doc>; data: Record<string, unknown>}
    | {kind: 'update'; ref: ReturnType<typeof doc>; data: Record<string, unknown>}
    | {kind: 'delete'; ref: ReturnType<typeof doc>};

  try {
    const existingSnap = await getDocs(
      query(
        collection(firestore, 'catalogos', uid, 'items'),
        where('ownerUid', '==', uid),
      ),
    );

    const existingByDocId = new Map<string, CatalogProductItem>();
    existingSnap.docs.forEach((d) => {
      existingByDocId.set(d.id, mapDocToCatalogItem(d.data() as Record<string, unknown>));
    });

    const desiredByDocId = new Map<string, Product>();
    productos.forEach((p) => {
      desiredByDocId.set(productDocId(p.codigo), p);
    });

    const ops: Op[] = [];

    existingByDocId.forEach((_, docId) => {
      if (!desiredByDocId.has(docId)) {
        ops.push({
          kind: 'delete',
          ref: doc(firestore, 'catalogos', uid, 'items', docId),
        });
      }
    });

    desiredByDocId.forEach((prod, docId) => {
      const existingItem = existingByDocId.get(docId);
      const ref = doc(firestore, 'catalogos', uid, 'items', docId);
      if (!existingItem) {
        ops.push({
          kind: 'set',
          ref,
          data: buildCatalogItemPayload(uid, prod, true),
        });
      } else {
        const cleanDesired = sanitizeProductForPublicCatalog(prod);
        if (
          existingItem.nombre !== cleanDesired.nombre ||
          existingItem.categoria !== cleanDesired.categoria ||
          existingItem.precio !== cleanDesired.precio ||
          existingItem.stock !== cleanDesired.stock ||
          (existingItem.imagen ?? '') !== (cleanDesired.imagen ?? '')
        ) {
          ops.push({
            kind: 'update',
            ref,
            data: buildCatalogItemPayload(uid, prod, false),
          });
        }
      }
    });

    if (ops.length > 0) {
      ops.push({
        kind: 'update',
        ref: doc(firestore, 'catalogos', uid),
        data: {updatedAt: serverTimestamp()},
      });

      const CHUNK_SIZE = 400;
      for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
        const slice = ops.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(firestore);
        for (const op of slice) {
          if (op.kind === 'set') {
            batch.set(op.ref, op.data);
          } else if (op.kind === 'update') {
            batch.update(op.ref, op.data);
          } else {
            batch.delete(op.ref);
          }
        }
        await batch.commit();
      }
    }

    syncedCatalogUids.add(uid);
    syncedCatalogItemIdsByUid.set(uid, new Set(desiredByDocId.keys()));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `catalogos/${uid}/items`);
  }
}

export function subscribePublicCatalog(
  catalogUid: string,
  callbacks: {
    onMeta: (meta: PublicCatalogMeta | null) => void;
    onItems: (items: CatalogProductItem[]) => void;
    onError: (err: Error) => void;
  },
): Unsubscribe {
  if (!VALID_ID_RE.test(catalogUid)) {
    callbacks.onMeta(null);
    callbacks.onItems([]);
    return () => undefined;
  }

  const firestore = getActiveDb();
  const metaRef = doc(firestore, 'catalogos', catalogUid);
  const itemsQ = query(
    collection(firestore, 'catalogos', catalogUid, 'items'),
    where('ownerUid', '==', catalogUid),
  );

  const reportError = (err: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      callbacks.onError(
        wrapped instanceof Error ? wrapped : new Error(String(wrapped)),
      );
    }
  };

  const unsubMeta = onSnapshot(
    metaRef,
    (snap) => {
      if (!snap.exists()) {
        callbacks.onMeta(null);
        return;
      }
      callbacks.onMeta(
        mapDocToCatalogMeta(catalogUid, snap.data() as Record<string, unknown>),
      );
    },
    (err) => reportError(err, OperationType.GET, `catalogos/${catalogUid}`),
  );

  const unsubItems = onSnapshot(
    itemsQ,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDocToCatalogItem(d.data() as Record<string, unknown>))
        .sort((a, b) => a.nombre.localeCompare(b.nombre));
      callbacks.onItems(items);
    },
    (err) => reportError(err, OperationType.LIST, `catalogos/${catalogUid}/items`),
  );

  return () => {
    unsubMeta();
    unsubItems();
  };
}

export async function syncCloudDatasetDiff(
  uid: string,
  prev: CloudDataset,
  next: CloudDataset,
): Promise<void> {
  type Op =
    | {kind: 'set'; ref: ReturnType<typeof doc>; data: Record<string, unknown>}
    | {kind: 'update'; ref: ReturnType<typeof doc>; data: Record<string, unknown>}
    | {kind: 'delete'; ref: ReturnType<typeof doc>};

  const ops: Op[] = [];
  const catalogOps: Op[] = [];

  const firestore = getActiveDb();

  // 1. Productos diff (+ automatic sanitized mirror for public catalog)
  const prevProdMap = new Map(prev.productos.map((p) => [p.codigo, p]));
  const nextProdMap = new Map(next.productos.map((p) => [p.codigo, p]));

  const knownCatalogIds = syncedCatalogItemIdsByUid.get(uid);

  prevProdMap.forEach((_, codigo) => {
    if (!nextProdMap.has(codigo)) {
      const docId = productDocId(codigo);
      ops.push({
        kind: 'delete',
        ref: doc(firestore, 'users', uid, 'productos', docId),
      });
      if (!knownCatalogIds || knownCatalogIds.has(docId)) {
        catalogOps.push({
          kind: 'delete',
          ref: doc(firestore, 'catalogos', uid, 'items', docId),
        });
      }
    }
  });

  nextProdMap.forEach((prod, codigo) => {
    const oldProd = prevProdMap.get(codigo);
    const docId = productDocId(codigo);
    const ref = doc(firestore, 'users', uid, 'productos', docId);
    const catalogRef = doc(firestore, 'catalogos', uid, 'items', docId);

    if (!oldProd) {
      ops.push({
        kind: 'set',
        ref,
        data: buildProductPayload(uid, prod, true),
      });
      catalogOps.push({
        kind: knownCatalogIds?.has(docId) ? 'update' : 'set',
        ref: catalogRef,
        data: buildCatalogItemPayload(uid, prod, !knownCatalogIds?.has(docId)),
      });
    } else if (stableStringify(oldProd) !== stableStringify(prod)) {
      ops.push({
        kind: 'update',
        ref,
        data: buildProductPayload(uid, prod, false),
      });
      if (catalogFieldsDiffer(oldProd, prod) || (knownCatalogIds && !knownCatalogIds.has(docId))) {
        const alreadyInCatalog = !knownCatalogIds || knownCatalogIds.has(docId);
        catalogOps.push({
          kind: alreadyInCatalog ? 'update' : 'set',
          ref: catalogRef,
          data: buildCatalogItemPayload(uid, prod, !alreadyInCatalog),
        });
      }
    }
  });

  // 2. Reparaciones diff
  const prevRepMap = new Map(prev.reparaciones.map((r) => [r.id, r]));
  const nextRepMap = new Map(next.reparaciones.map((r) => [r.id, r]));

  prevRepMap.forEach((oldRep, id) => {
    if (!nextRepMap.has(id)) {
      ops.push({
        kind: 'delete',
        ref: doc(firestore, 'users', uid, 'reparaciones', repairDocId(oldRep)),
      });
    }
  });

  nextRepMap.forEach((rep, id) => {
    const oldRep = prevRepMap.get(id);
    const ref = doc(firestore, 'users', uid, 'reparaciones', repairDocId(rep));
    if (!oldRep) {
      ops.push({
        kind: 'set',
        ref,
        data: buildRepairPayload(uid, rep, true),
      });
    } else if (stableStringify(oldRep) !== stableStringify(rep)) {
      ops.push({
        kind: 'update',
        ref,
        data: buildRepairPayload(uid, rep, false),
      });
    }
  });

  // 3. Historial diff
  const prevHistMap = new Map(prev.historial.map((s) => [s.n_recibo, s]));
  const nextHistMap = new Map(next.historial.map((s) => [s.n_recibo, s]));

  prevHistMap.forEach((_, nRecibo) => {
    if (!nextHistMap.has(nRecibo)) {
      ops.push({
        kind: 'delete',
        ref: doc(firestore, 'users', uid, 'historial', saleDocId(nRecibo)),
      });
    }
  });

  nextHistMap.forEach((sale, nRecibo) => {
    const oldSale = prevHistMap.get(nRecibo);
    const ref = doc(firestore, 'users', uid, 'historial', saleDocId(nRecibo));
    if (!oldSale) {
      ops.push({
        kind: 'set',
        ref,
        data: buildSalePayload(uid, sale, true),
      });
    } else if (stableStringify(oldSale) !== stableStringify(sale)) {
      ops.push({
        kind: 'update',
        ref,
        data: buildSalePayload(uid, sale, false),
      });
    }
  });

  const needsFullCatalogSync = !syncedCatalogUids.has(uid);
  const combinedOps: Op[] = [...ops];
  let includedCatalogInBatch = false;

  if (!needsFullCatalogSync && catalogOps.length > 0) {
    await ensurePublicCatalogDoc(uid);
    combinedOps.push(...catalogOps, {
      kind: 'update',
      ref: doc(firestore, 'catalogos', uid),
      data: {updatedAt: serverTimestamp()},
    });
    includedCatalogInBatch = true;
  }

  const commitOps = async (list: Op[]) => {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < list.length; i += CHUNK_SIZE) {
      const slice = list.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(firestore);
      for (const op of slice) {
        if (op.kind === 'set') {
          batch.set(op.ref, op.data);
        } else if (op.kind === 'update') {
          batch.update(op.ref, op.data);
        } else {
          batch.delete(op.ref);
        }
      }
      await batch.commit();
    }
  };

  let forceFullCatalogFallback = false;

  if (combinedOps.length > 0) {
    try {
      await commitOps(combinedOps);
      if (includedCatalogInBatch) {
        syncedCatalogItemIdsByUid.set(
          uid,
          new Set(next.productos.map((p) => productDocId(p.codigo))),
        );
      }
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as {code?: unknown}).code)
          : '';
      if (includedCatalogInBatch && code === 'not-found') {
        try {
          if (ops.length > 0) {
            await commitOps(ops);
          }
          forceFullCatalogFallback = true;
        } catch (innerErr) {
          handleFirestoreError(innerErr, OperationType.WRITE, `users/${uid}`);
        }
      } else {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
      }
    }
  }

  if (needsFullCatalogSync || forceFullCatalogFallback) {
    await syncFullPublicCatalog(uid, next.productos);
  }
}
