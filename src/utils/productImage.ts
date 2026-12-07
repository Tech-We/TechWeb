export const MAX_PRODUCT_IMAGE_LENGTH = 200000;
export const MAX_EXTERNAL_IMAGE_URL_LENGTH = 2000;
export const TARGET_COMPRESSED_DATA_URL_LENGTH = 160000;
const MAX_RAW_UPLOAD_BYTES = 15 * 1024 * 1024;

const SAFE_HTTPS_URL_RE = /^https:\/\/[^\s]+$/;
const SAFE_DATA_IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function isValidProductImageValue(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  if (val.length === 0) return true;
  if (val.length > MAX_PRODUCT_IMAGE_LENGTH) return false;
  if (val.length <= MAX_EXTERNAL_IMAGE_URL_LENGTH && SAFE_HTTPS_URL_RE.test(val)) {
    return true;
  }
  return SAFE_DATA_IMAGE_RE.test(val);
}

export function sanitizeProductImageValue(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  return isValidProductImageValue(trimmed) ? trimmed : '';
}

export function validateExternalImageUrlInput(
  raw: string,
): {ok: true; value: string} | {ok: false; error: string} {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return {ok: true, value: ''};
  }
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) {
    if (trimmed.length <= MAX_PRODUCT_IMAGE_LENGTH) {
      return {ok: true, value: trimmed};
    }
    return {
      ok: false,
      error: 'La imagen supera el tamaño permitido. Probá seleccionando otra foto.',
    };
  }
  if (trimmed.length > MAX_EXTERNAL_IMAGE_URL_LENGTH) {
    return {
      ok: false,
      error: 'El enlace de la imagen es demasiado largo (máximo 2000 caracteres).',
    };
  }
  if (/\s/.test(trimmed)) {
    return {
      ok: false,
      error: 'El enlace de la imagen no puede contener espacios.',
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return {
        ok: false,
        error: 'Usá un enlace seguro que empiece con https://.',
      };
    }
  } catch {
    return {
      ok: false,
      error: 'Ingresá un enlace válido que empiece con https://.',
    };
  }
  return SAFE_HTTPS_URL_RE.test(trimmed)
    ? {ok: true, value: trimmed}
    : {ok: false, error: 'Ingresá un enlace https:// válido.'};
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo leer el archivo de imagen seleccionado.'));
    img.src = src;
  });
}

export async function compressImageFileToDataUrl(file: File): Promise<string> {
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('Seleccioná un archivo de imagen válido (JPG, PNG o WebP).');
  }
  if (file.size > MAX_RAW_UPLOAD_BYTES) {
    throw new Error('La foto supera los 15 MB. Elegí una imagen más liviana.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) {
      throw new Error('La imagen seleccionada no tiene dimensiones válidas.');
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Tu navegador no pudo procesar la imagen.');
    }

    const maxSides = [480, 360, 280];
    const mimeQualities: Array<{mime: 'image/webp' | 'image/jpeg'; quality: number}> = [
      {mime: 'image/webp', quality: 0.78},
      {mime: 'image/jpeg', quality: 0.78},
      {mime: 'image/webp', quality: 0.64},
      {mime: 'image/jpeg', quality: 0.64},
      {mime: 'image/jpeg', quality: 0.5},
    ];

    for (const maxSide of maxSides) {
      const scale = Math.min(1, maxSide / Math.max(naturalW, naturalH));
      const targetW = Math.max(1, Math.round(naturalW * scale));
      const targetH = Math.max(1, Math.round(naturalH * scale));
      canvas.width = targetW;
      canvas.height = targetH;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      for (const {mime, quality} of mimeQualities) {
        const candidate = canvas.toDataURL(mime, quality);
        if (
          candidate.length <= TARGET_COMPRESSED_DATA_URL_LENGTH &&
          SAFE_DATA_IMAGE_RE.test(candidate)
        ) {
          return candidate;
        }
      }
    }

    throw new Error(
      'No se pudo comprimir la foto lo suficiente. Probá con otra imagen o pegá un enlace https://.',
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
