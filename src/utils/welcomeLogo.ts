export const WELCOME_LOGO_ASSET_PATH = '/assets/aistudio/tech_7b9229da.png';

export interface ProcessedWelcomeLogos {
  darkBgUrl: string;
  lightBgUrl: string;
  aspectRatio: number;
}

let cachedLogosPromise: Promise<ProcessedWelcomeLogos> | null = null;

function loadRawLogo(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar el logo.'));
    img.src = src;
  });
}

/**
 * Strips the dark/black rectangular background from `/assets/aistudio/tech_7b9229da.png`,
 * tightly crops to the actual G-TECH emblem, and builds two transparent PNG variants:
 *  - darkBgUrl: vibrant G + white/silver "TECH" for dark 3D backgrounds
 *  - lightBgUrl: vibrant G + dark-slate "TECH" for clean white card frames (zero black boxes)
 */
export function prepareWelcomeLogos(): Promise<ProcessedWelcomeLogos> {
  if (cachedLogosPromise) return cachedLogosPromise;

  cachedLogosPromise = loadRawLogo(WELCOME_LOGO_ASSET_PATH)
    .then((img) => {
      const w = img.naturalWidth || 512;
      const h = img.naturalHeight || 512;
      const srcCanvas = document.createElement('canvas');
      srcCanvas.width = w;
      srcCanvas.height = h;
      const srcCtx = srcCanvas.getContext('2d');
      if (!srcCtx) {
        return {
          darkBgUrl: WELCOME_LOGO_ASSET_PATH,
          lightBgUrl: WELCOME_LOGO_ASSET_PATH,
          aspectRatio: 1.55,
        };
      }

      srcCtx.drawImage(img, 0, 0, w, h);
      const srcData = srcCtx.getImageData(0, 0, w, h);
      const pixels = srcData.data;

      const darkCanvas = document.createElement('canvas');
      darkCanvas.width = w;
      darkCanvas.height = h;
      const darkCtx = darkCanvas.getContext('2d')!;
      const darkImg = darkCtx.createImageData(w, h);
      const darkPx = darkImg.data;

      const lightCanvas = document.createElement('canvas');
      lightCanvas.width = w;
      lightCanvas.height = h;
      const lightCtx = lightCanvas.getContext('2d')!;
      const lightImg = lightCtx.createImageData(w, h);
      const lightPx = lightImg.data;

      let minX = w;
      let minY = h;
      let maxX = -1;
      let maxY = -1;

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const r = pixels[i];
          const g = pixels[i + 1];
          const b = pixels[i + 2];
          const maxCh = Math.max(r, g, b);
          const minCh = Math.min(r, g, b);
          const satSpread = maxCh - minCh;

          // Strip both inner pure black (#000) and outer midnight navy (#050a18)
          const isOuterNavyBg = r < 26 && g < 34 && b < 58 && satSpread < 44;
          let alpha = 0;
          if (!isOuterNavyBg && maxCh > 30) {
            if (maxCh >= 68) {
              alpha = 255;
            } else {
              alpha = Math.round(((maxCh - 30) / 38) * 255);
            }
          }

          if (alpha > 8) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }

          // Un-premultiply edge brightness against black to eliminate dark edge halos
          const aNorm = alpha / 255;
          const cleanR =
            aNorm > 0.08 ? Math.min(255, Math.round(r / Math.max(0.28, aNorm))) : r;
          const cleanG =
            aNorm > 0.08 ? Math.min(255, Math.round(g / Math.max(0.28, aNorm))) : g;
          const cleanB =
            aNorm > 0.08 ? Math.min(255, Math.round(b / Math.max(0.28, aNorm))) : b;

          // Dark background variant keeps luminous white/silver TECH + vibrant cyan/magenta G
          darkPx[i] = cleanR;
          darkPx[i + 1] = cleanG;
          darkPx[i + 2] = cleanB;
          darkPx[i + 3] = alpha;

          // Light background variant converts white/silver lettering to deep crisp slate (#0f172a)
          const isNeutralWhiteSilver = satSpread < 46 && minCh > 115;
          if (isNeutralWhiteSilver) {
            const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            const inkTone = Math.max(15, Math.min(72, Math.round(85 - luma * 68)));
            lightPx[i] = inkTone;
            lightPx[i + 1] = inkTone + 8;
            lightPx[i + 2] = inkTone + 26;
            lightPx[i + 3] = alpha;
          } else {
            lightPx[i] = cleanR;
            lightPx[i + 1] = cleanG;
            lightPx[i + 2] = cleanB;
            lightPx[i + 3] = alpha;
          }
        }
      }

      darkCtx.putImageData(darkImg, 0, 0);
      lightCtx.putImageData(lightImg, 0, 0);

      if (maxX <= minX || maxY <= minY) {
        return {
          darkBgUrl: WELCOME_LOGO_ASSET_PATH,
          lightBgUrl: WELCOME_LOGO_ASSET_PATH,
          aspectRatio: 1.55,
        };
      }

      const pad = Math.max(4, Math.round(Math.min(w, h) * 0.015));
      const cropX = Math.max(0, minX - pad);
      const cropY = Math.max(0, minY - pad);
      const cropW = Math.min(w - cropX, maxX - minX + 1 + pad * 2);
      const cropH = Math.min(h - cropY, maxY - minY + 1 + pad * 2);

      const exportCropped = (source: HTMLCanvasElement): string => {
        const out = document.createElement('canvas');
        out.width = cropW;
        out.height = cropH;
        const outCtx = out.getContext('2d');
        if (!outCtx) return WELCOME_LOGO_ASSET_PATH;
        outCtx.drawImage(source, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
        return out.toDataURL('image/png');
      };

      return {
        darkBgUrl: exportCropped(darkCanvas),
        lightBgUrl: exportCropped(lightCanvas),
        aspectRatio: cropW / Math.max(1, cropH),
      };
    })
    .catch(() => ({
      darkBgUrl: WELCOME_LOGO_ASSET_PATH,
      lightBgUrl: WELCOME_LOGO_ASSET_PATH,
      aspectRatio: 1.55,
    }));

  return cachedLogosPromise;
}
