import {Html5Qrcode} from 'html5-qrcode';

export const CLAVE_ZOOM = 'tech_camera_zoom';
const LEGACY_CLAVE_CAMARA = 'tech_camera_id';

export interface CameraDevice {
  id: string;
  label: string;
}

export interface ZoomCapabilities {
  min: number;
  max: number;
  step: number;
  valor: number;
}

export interface CameraStartResult {
  zoom: ZoomCapabilities | null;
  cameras: CameraDevice[];
  activeCameraId: string | null;
  canSwitchCamera: boolean;
}

export function esDispositivoMovil(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isMobileUa =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const isIpadOs = /Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1;
  const coarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches &&
    (navigator.maxTouchPoints || 0) > 0;
  return isMobileUa || isIpadOs || coarsePointer;
}

function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1)
  );
}

function isFrontCameraLabel(label: string): boolean {
  return /\b(front|user|selfie|frontal|facetime)\b/i.test(label || '');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isFatalPermissionOrContextError(err: unknown): boolean {
  const msg = String(
    err instanceof Error ? `${err.name} ${err.message}` : err ?? '',
  ).toLowerCase();
  return (
    msg.includes('notallowed') ||
    msg.includes('permissiondenied') ||
    msg.includes('permission denied') ||
    msg.includes('permission dismissed') ||
    msg.includes('securityerror') ||
    msg.includes('insecure') ||
    msg.includes('only secure origins')
  );
}

export function describeCameraError(err: unknown): string {
  const raw = String(
    err instanceof Error ? `${err.name}: ${err.message}` : err ?? '',
  ).toLowerCase();

  if (
    raw.includes('notallowed') ||
    raw.includes('permissiondenied') ||
    raw.includes('permission denied') ||
    raw.includes('permission dismissed')
  ) {
    return 'Permiso de cámara denegado. Habilitá el acceso a la cámara desde el ícono de candado/ajustes del navegador y volvé a intentar.';
  }
  if (
    raw.includes('insecure') ||
    raw.includes('only secure origins') ||
    raw.includes('securityerror') ||
    (typeof window !== 'undefined' && !window.isSecureContext)
  ) {
    return 'El navegador requiere una conexión segura (HTTPS) para abrir la cámara.';
  }
  if (
    raw.includes('notfound') ||
    raw.includes('devicesnotfound') ||
    raw.includes('requested device not found') ||
    raw.includes('no camera')
  ) {
    return esDispositivoMovil()
      ? 'No se detectó la cámara trasera principal en este dispositivo.'
      : 'No se detectó ninguna cámara disponible en este dispositivo.';
  }
  if (
    raw.includes('notreadable') ||
    raw.includes('trackstart') ||
    raw.includes('could not start video source') ||
    raw.includes('in use')
  ) {
    return 'La cámara está ocupada por otra aplicación o pestaña. Cerrala e intentá nuevamente.';
  }
  if (raw.includes('overconstrained') || raw.includes('constraint')) {
    return esDispositivoMovil()
      ? 'No se pudo iniciar la cámara trasera principal con la configuración actual.'
      : 'La cámara del dispositivo no aceptó la configuración de video. Probá cambiar de cámara o usar ingreso manual.';
  }
  if (raw.includes('not supported') || raw.includes('mediadevices')) {
    return 'Este navegador no habilita la cámara en esta vista. Probá abrir en Chrome o Safari.';
  }
  return 'No se pudo acceder a la cámara. Verificá los permisos del navegador o usá pistola USB / ingreso manual.';
}

export function puntuarCamara(label: string, index: number): number {
  const lower = (label || '').toLowerCase();
  let score = 0;

  // Strongly reject front/selfie/FaceTime cameras
  if (isFrontCameraLabel(lower)) {
    score -= 1000;
  }

  // Strongly reject ultra-wide / gran angular lenses (0.5x / 0.6x)
  const isUltraWide =
    /ultra[\s_-]*wide|ultrawide|gran[\s_-]*angular|super[\s_-]*wide|fisheye|\b0\.[0-9]x?\b/i.test(
      lower,
    );
  if (isUltraWide) {
    score -= 700;
  } else if (/\bwide\b/i.test(lower)) {
    // On mobile, "wide" (without ultra/super) denotes the 1x primary rear lens
    score += 70;
  }

  // Strongly reject auxiliary macro, depth, ToF, IR, or monochrome sensors
  if (
    /\b(macro|depth|profundidad|tof|bokeh|infrared|ir|monochrome|mono|aux|auxiliary)\b/i.test(
      lower,
    )
  ) {
    score -= 650;
  }

  // Deprioritize telephoto lenses (poor close-range focus for barcodes)
  if (/telephoto|\btele\b|periscope|\b(2|3|5|10)x\b/i.test(lower)) {
    score -= 250;
  }

  // Strong preference for rear / environment cameras
  if (/\b(back|rear|environment|trasera|posterior)\b/i.test(lower)) {
    score += 300;
  }

  // Primary rear lens indicators (iOS Triple/Dual/Back Camera & Android Camera2 ID 0)
  if (
    /\b(main|principal|primary|standard|1x|triple\s*camera|dual\s*camera|back\s*camera|rear\s*camera)\b/i.test(
      lower,
    )
  ) {
    score += 180;
  }

  // On Android Camera2 API, camera2 0 is the primary 1x sensor; IDs 2+ are auxiliary lenses
  if (/\b(camera2?\s*0|cam\s*0|id\s*0)\b/i.test(lower) || /(?:^|\s)0(?:,|\s|$)/.test(lower)) {
    score += 180;
  } else if (/\bcamera2?\s*[2-9]\b/i.test(lower)) {
    score -= 140;
  }

  // Slight tie-breaker favoring earlier primary entries
  score -= index * 2;
  return score;
}

function rankCameras(rawDevices: Array<{id: string; label?: string}>): CameraDevice[] {
  return rawDevices
    .filter((d) => typeof d.id === 'string' && d.id.trim().length > 0)
    .map((d, idx) => ({
      device: {
        id: d.id,
        label: d.label?.trim() || `Cámara ${idx + 1}`,
      },
      score: puntuarCamara(d.label || '', idx),
    }))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.device);
}

async function listCamerasWithoutOpeningStream(): Promise<CameraDevice[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = devices
      .filter((d) => d.kind === 'videoinput' && d.deviceId && d.label)
      .map((d) => ({id: d.deviceId, label: d.label}));
    return rankCameras(videoInputs);
  } catch {
    return [];
  }
}

export async function listarCamarasOrdenadas(): Promise<CameraDevice[]> {
  const alreadyPermitted = await listCamerasWithoutOpeningStream();
  if (alreadyPermitted.length > 0) {
    return alreadyPermitted;
  }
  const devices = await Html5Qrcode.getCameras();
  return rankCameras(devices || []);
}

export async function elegirMejorCamara(): Promise<CameraDevice | null> {
  const ranked = await listarCamarasOrdenadas();
  return ranked.length > 0 ? ranked[0] : null;
}

export async function crearLectorCamara(elementId: string): Promise<Html5Qrcode> {
  if (!document.getElementById(elementId)) {
    throw new Error(`Contenedor de cámara "${elementId}" no encontrado.`);
  }
  return new Html5Qrcode(elementId, false);
}

export async function detenerLectorSeguro(lector: Html5Qrcode | null): Promise<void> {
  if (!lector) return;
  try {
    if (lector.isScanning) {
      await lector.stop();
    }
  } catch {
    // ignore stop error
  }
  try {
    lector.clear();
  } catch {
    // ignore clear error
  }
}

export async function iniciarMejorCamara(
  lector: Html5Qrcode,
  onDecode: (decodedText: string) => void,
  preferredDeviceId?: string | null,
): Promise<CameraStartResult> {
  try {
    localStorage.removeItem(LEGACY_CLAVE_CAMARA);
  } catch {
    // ignore storage access issues
  }

  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    throw new Error(
      typeof window !== 'undefined' && !window.isSecureContext
        ? 'insecure context'
        : 'mediaDevices not supported',
    );
  }

  const mobile = esDispositivoMovil();
  const ios = isIOSDevice();

  // Check if labels are already available without opening a temporary probe stream
  let cameras = await listCamerasWithoutOpeningStream();
  let usedProbeStream = false;

  // On Android/desktop, if labels aren't unlocked yet, probe via getCameras() to distinguish camera2 0 vs auxiliary lenses.
  // On iOS, skip probe stream (which often wakes front camera) and rely on exact 'environment' constraint directly.
  if (cameras.length === 0 && !ios) {
    try {
      const devices = await Html5Qrcode.getCameras();
      cameras = rankCameras(devices || []);
      usedProbeStream = true;
    } catch (enumErr) {
      if (isFatalPermissionOrContextError(enumErr)) {
        throw enumErr;
      }
      cameras = [];
    }
  }

  // Give mobile/desktop drivers a brief window to release the temporary getCameras() probe stream
  if (usedProbeStream) {
    await sleep(140);
  }

  // On mobile devices, strictly allow only rear primary-capable cameras (never front/selfie)
  const mobileEligibleCameras = mobile
    ? cameras.filter((c) => !isFrontCameraLabel(c.label) && puntuarCamara(c.label, 0) > 0)
    : cameras;

  const preferredCamera =
    !mobile && preferredDeviceId
      ? cameras.find((c) => c.id === preferredDeviceId) ?? null
      : null;
  const bestCamera = preferredCamera ?? mobileEligibleCameras[0] ?? null;

  const scanOptions = {
    fps: 12,
    qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
      const width = Math.max(120, Math.min(320, Math.floor(viewfinderWidth * 0.82)));
      const height = Math.max(75, Math.min(190, Math.floor(viewfinderHeight * 0.56)));
      return {width, height};
    },
  };

  const handleSuccess = (decodedText: string) => {
    onDecode(decodedText);
  };
  const handleError = () => undefined;

  type StartAttempt = {
    source: string | MediaTrackConstraints;
    config: Parameters<Html5Qrcode['start']>[1];
    cameraId: string | null;
  };

  const attempts: StartAttempt[] = [];

  if (bestCamera) {
    attempts.push({
      source: bestCamera.id,
      config: {
        ...scanOptions,
        videoConstraints: {
          deviceId: {exact: bestCamera.id},
          width: {ideal: 1280},
          height: {ideal: 720},
        },
      },
      cameraId: bestCamera.id,
    });
    attempts.push({
      source: bestCamera.id,
      config: scanOptions,
      cameraId: bestCamera.id,
    });
  }

  if (mobile) {
    // Strictly lock mobile to the rear main camera ('environment') — never fall back to 'user' selfie camera
    attempts.push({
      source: {facingMode: {exact: 'environment'}},
      config: {
        ...scanOptions,
        videoConstraints: {
          facingMode: {exact: 'environment'},
          width: {ideal: 1280},
          height: {ideal: 720},
        },
      },
      cameraId: null,
    });
    attempts.push({
      source: {facingMode: {exact: 'environment'}},
      config: scanOptions,
      cameraId: null,
    });
    attempts.push({
      source: {facingMode: 'environment'},
      config: scanOptions,
      cameraId: null,
    });
  } else {
    attempts.push({
      source: {facingMode: 'environment'},
      config: {
        ...scanOptions,
        videoConstraints: {
          facingMode: {ideal: 'environment'},
          width: {ideal: 1280},
          height: {ideal: 720},
        },
      },
      cameraId: null,
    });
    attempts.push({
      source: {facingMode: 'environment'},
      config: scanOptions,
      cameraId: null,
    });
    attempts.push({
      source: {facingMode: 'user'},
      config: scanOptions,
      cameraId: null,
    });
  }

  let started = false;
  let lastError: unknown = null;
  let resolvedCameraId: string | null = null;

  for (const attempt of attempts) {
    try {
      await lector.start(attempt.source, attempt.config, handleSuccess, handleError);
      started = true;
      resolvedCameraId = attempt.cameraId;
      break;
    } catch (err) {
      lastError = err;
      await detenerLectorSeguro(lector);
      if (isFatalPermissionOrContextError(err)) {
        throw err;
      }
      await sleep(80);
    }
  }

  if (!started) {
    throw lastError ?? new Error('Unable to start camera');
  }

  if (cameras.length === 0) {
    cameras = await listCamerasWithoutOpeningStream();
  }

  let activeCameraId = resolvedCameraId;
  let zoomCap: ZoomCapabilities | null = null;

  try {
    const capabilities = lector.getRunningTrackCapabilities() as unknown as {
      focusMode?: string[];
      zoom?: {min?: number; max?: number; step?: number};
    };
    const settings = lector.getRunningTrackSettings() as unknown as {
      zoom?: number;
      deviceId?: string;
    };

    if (settings?.deviceId && !activeCameraId) {
      activeCameraId = settings.deviceId;
    }

    if (
      Array.isArray(capabilities?.focusMode) &&
      capabilities.focusMode.includes('continuous')
    ) {
      await lector
        .applyVideoConstraints({
          advanced: [{focusMode: 'continuous'}],
        } as unknown as MediaTrackConstraints)
        .catch(() => undefined);
    }

    const zoom = capabilities?.zoom;
    if (
      zoom &&
      typeof zoom.min === 'number' &&
      typeof zoom.max === 'number' &&
      zoom.max > zoom.min
    ) {
      // Never start or allow zooming below 1.0x (prevents switching to ultra-wide lens)
      const safeMin = zoom.max >= 1 ? Math.max(zoom.min, 1) : zoom.min;
      const step = typeof zoom.step === 'number' && zoom.step > 0 ? zoom.step : 0.1;
      const savedRaw = parseFloat(localStorage.getItem(CLAVE_ZOOM) || '');
      const valor = Number.isFinite(savedRaw)
        ? Math.min(zoom.max, Math.max(safeMin, savedRaw))
        : safeMin;

      const currentZoom =
        typeof settings?.zoom === 'number' ? settings.zoom : undefined;
      if (valor > zoom.min || (currentZoom !== undefined && currentZoom < safeMin)) {
        await lector
          .applyVideoConstraints({
            advanced: [{zoom: valor}],
          } as unknown as MediaTrackConstraints)
          .catch(() => undefined);
      }

      zoomCap = {
        min: safeMin,
        max: zoom.max,
        step,
        valor,
      };
    }
  } catch {
    // Capabilities unsupported on this device/browser
  }

  return {
    zoom: zoomCap,
    cameras,
    activeCameraId,
    canSwitchCamera: !mobile && cameras.length > 1,
  };
}

export function sonidoEscaneo(ok = true): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext?: typeof AudioContext})
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (ok) {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1180, now);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.12);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.setValueAtTime(220, now + 0.08);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.23);
    }

    setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 350);
  } catch {
    // Ignore audio errors
  }
}
