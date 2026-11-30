import {useEffect, useRef, useState} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  HardDrive,
  Loader2,
  UserRound,
  WifiOff,
  X,
} from 'lucide-react';
import {useOnlineStatus} from '../hooks/useOnlineStatus';
import {
  prepareWelcomeLogos,
  type ProcessedWelcomeLogos,
} from '../utils/welcomeLogo';
import type {LegalDocType} from './LegalPage';

export type WelcomeScreenStep = 'welcome' | 'auth';

interface WelcomeAuthModalProps {
  open: boolean;
  step: WelcomeScreenStep;
  canDismiss: boolean;
  loading: boolean;
  statusMessage: string | null;
  errorMessage: string | null;
  onStart: () => void;
  onBackToWelcome: () => void;
  onGoogleLogin: () => void;
  onContinueAsGuest: () => void;
  onClose: () => void;
  onNavigateLegal: (doc: LegalDocType) => void;
}

function GoogleLogoSvg() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-5 h-5 shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

interface CornerLogoSpec {
  id: string;
  positionStyle: React.CSSProperties;
  baseTiltDeg: number;
  parallaxFactor: number;
}

const CORNER_LOGOS: CornerLogoSpec[] = [
  {
    id: 'top-left',
    positionStyle: {
      top: 'clamp(10px, 2.6vh, 32px)',
      left: 'clamp(10px, 2.6vw, 36px)',
    },
    baseTiltDeg: -7,
    parallaxFactor: -14,
  },
  {
    id: 'top-right',
    positionStyle: {
      top: 'clamp(10px, 2.6vh, 32px)',
      right: 'clamp(10px, 2.6vw, 36px)',
    },
    baseTiltDeg: 7,
    parallaxFactor: 16,
  },
  {
    id: 'bottom-left',
    positionStyle: {
      bottom: 'clamp(10px, 2.6vh, 32px)',
      left: 'clamp(10px, 2.6vw, 36px)',
    },
    baseTiltDeg: 6,
    parallaxFactor: 14,
  },
  {
    id: 'bottom-right',
    positionStyle: {
      bottom: 'clamp(10px, 2.6vh, 32px)',
      right: 'clamp(10px, 2.6vw, 36px)',
    },
    baseTiltDeg: -7,
    parallaxFactor: -16,
  },
];

export function WelcomeAuthModal({
  open,
  step,
  canDismiss,
  loading,
  statusMessage,
  errorMessage,
  onStart,
  onBackToWelcome,
  onGoogleLogin,
  onContinueAsGuest,
  onClose,
  onNavigateLegal,
}: WelcomeAuthModalProps) {
  const isOnline = useOnlineStatus();
  const [logos, setLogos] = useState<ProcessedWelcomeLogos | null>(null);
  const [pointer, setPointer] = useState<{nx: number; ny: number}>({nx: 0, ny: 0});
  const [reducedMotion, setReducedMotion] = useState(false);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    prepareWelcomeLogos().then((res) => {
      if (active) setLogos(res);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (!open || reducedMotion) {
      setPointer({nx: 0, ny: 0});
      return;
    }

    const handleMouseMove = (e: MouseEvent) => {
      if (rafRef.current !== null) return;
      const {clientX, clientY} = e;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const nx = clientX / Math.max(1, window.innerWidth) - 0.5;
        const ny = clientY / Math.max(1, window.innerHeight) - 0.5;
        setPointer({nx, ny});
      });
    };

    const handleMouseLeave = () => {
      setPointer({nx: 0, ny: 0});
    };

    window.addEventListener('mousemove', handleMouseMove, {passive: true});
    document.addEventListener('mouseleave', handleMouseLeave);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseleave', handleMouseLeave);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [open, reducedMotion]);

  // Trigger "Comenzar" when pressing Enter on the welcome cover
  useEffect(() => {
    if (!open || step !== 'welcome' || loading) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      e.preventDefault();
      onStart();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, step, loading, onStart]);

  if (!open) return null;

  const activeNx = reducedMotion ? 0 : pointer.nx;
  const activeNy = reducedMotion ? 0 : pointer.ny;

  const centerRx = -4 - activeNy * 12;
  const centerRy = 6 + activeNx * 16;
  const centerTx = activeNx * -22;
  const centerTy = activeNy * -18;

  const badgeRx = -activeNy * 14;
  const badgeRy = activeNx * 18;
  const badgeTx = activeNx * 6;
  const badgeTy = activeNy * 6;

  return (
    <div
      className="fixed inset-0 z-[60] overflow-hidden bg-[#050a18] select-none"
      role="dialog"
      aria-modal="true"
      aria-label={
        step === 'welcome'
          ? 'Bienvenida a G TECH'
          : 'Selección de ingreso a G TECH'
      }
    >
      {/* Subtle Radial Center Glow matching Logo Palette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(14, 165, 233, 0.24) 0%, rgba(168, 85, 247, 0.14) 34%, rgba(5, 10, 24, 0) 70%)',
        }}
      />

      {/* Fine Dot Grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-75"
        style={{
          backgroundImage:
            'radial-gradient(rgba(148, 163, 184, 0.24) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
          maskImage:
            'radial-gradient(ellipse 85% 85% at 50% 50%, #000 55%, transparent 100%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 85% 85% at 50% 50%, #000 55%, transparent 100%)',
        }}
      />

      {/* 1 Large Centered Interactive 3D Logo Behind the Card */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] flex items-center justify-center p-4"
      >
        {logos && (
          <div
            className="relative transition-transform duration-300 ease-out"
            style={{
              width: 'clamp(340px, min(88vw, 82vh), 920px)',
              aspectRatio: `${logos.aspectRatio}`,
              transform: `perspective(920px) translate3d(${centerTx.toFixed(1)}px, ${centerTy.toFixed(1)}px, 0) rotateX(${centerRx.toFixed(2)}deg) rotateY(${centerRy.toFixed(2)}deg)`,
              transformStyle: 'preserve-3d',
            }}
          >
            {/* Depth Ghost Layer */}
            <img
              src={logos.darkBgUrl}
              alt=""
              draggable={false}
              className="absolute inset-0 w-full h-full object-contain opacity-[0.16] blur-[2px]"
              style={{
                transform: 'translate3d(14px, 18px, -30px)',
              }}
            />
            {/* Primary Center 3D Logo */}
            <img
              src={logos.darkBgUrl}
              alt=""
              draggable={false}
              className="relative w-full h-full object-contain opacity-[0.46]"
              style={{
                filter: 'drop-shadow(0 22px 44px rgba(14, 165, 233, 0.30))',
                transform: 'translateZ(18px)',
              }}
            />
          </div>
        )}
      </div>

      {/* 4 Corner Logos with Rounded Borders, Subtle Shadow, Slight Tilt & 3D Parallax */}
      {logos &&
        CORNER_LOGOS.map((corner) => {
          const tx = activeNx * corner.parallaxFactor;
          const ty = activeNy * corner.parallaxFactor;
          const rx = -activeNy * 11;
          const ry = activeNx * 13;
          return (
            <div
              key={corner.id}
              aria-hidden="true"
              className="pointer-events-none absolute z-[2]"
              style={corner.positionStyle}
            >
              <div
                className="rounded-2xl sm:rounded-3xl bg-[#081026]/80 border border-white/12 backdrop-blur-md p-2 sm:p-3.5 shadow-[0_18px_40px_-10px_rgba(0,0,0,0.65)] transition-transform duration-300 ease-out"
                style={{
                  width: 'clamp(92px, min(23vw, 25vh), 250px)',
                  transform: `perspective(680px) translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) rotateZ(${corner.baseTiltDeg}deg) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`,
                  transformStyle: 'preserve-3d',
                }}
              >
                <img
                  src={logos.darkBgUrl}
                  alt=""
                  draggable={false}
                  className="w-full h-auto object-contain opacity-90"
                  style={{
                    aspectRatio: `${logos.aspectRatio}`,
                    filter: 'drop-shadow(0 6px 14px rgba(56, 189, 248, 0.25))',
                  }}
                />
              </div>
            </div>
          );
        })}

      {/* Centered Foreground Container */}
      <div className="relative z-20 h-full w-full overflow-y-auto flex items-center justify-center p-4 sm:p-6">
        {step === 'welcome' ? (
          /* STEP 1: Initial Welcome Cover Card */
          <div className="relative w-full max-w-[430px] rounded-3xl bg-white/90 backdrop-blur-xl border border-white/75 shadow-[0_32px_90px_-15px_rgba(2,6,23,0.78)] p-6 sm:p-9 text-center my-auto select-text">
            {canDismiss && !loading && (
              <button
                type="button"
                onClick={onClose}
                className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            )}

            {/* Clean White Logo Frame with Smooth 3D Cursor Tilt (Zero Black Borders) */}
            <div className="flex justify-center">
              <div
                className="inline-flex items-center justify-center rounded-2xl bg-white border border-slate-200/90 shadow-[0_14px_34px_-10px_rgba(15,23,42,0.14)] px-6 py-4 transition-transform duration-200 ease-out"
                style={{
                  transform: `perspective(520px) translate3d(${badgeTx.toFixed(1)}px, ${badgeTy.toFixed(1)}px, 0) rotateX(${badgeRx.toFixed(2)}deg) rotateY(${badgeRy.toFixed(2)}deg)`,
                  transformStyle: 'preserve-3d',
                }}
              >
                {logos ? (
                  <img
                    src={logos.lightBgUrl}
                    alt="G - TECH"
                    draggable={false}
                    className="h-14 sm:h-16 w-auto object-contain"
                    style={{aspectRatio: `${logos.aspectRatio}`}}
                  />
                ) : (
                  <div className="h-14 sm:h-16 w-28 flex items-center justify-center text-sm font-extrabold tracking-tight text-slate-800">
                    G - TECH
                  </div>
                )}
              </div>
            </div>

            {/* Small Brand Label */}
            <p className="mt-5 text-xs font-semibold tracking-[0.2em] text-slate-500">
              [G - TECH]
            </p>

            {/* Headline */}
            <h1 className="mt-2.5 text-2xl sm:text-[1.85rem] font-extrabold tracking-tight text-slate-900 leading-tight text-balance">
              Bienvenida a un nuevo día
            </h1>

            {/* Subtitle */}
            <p className="mt-2 text-sm sm:text-base font-medium text-slate-600">
              ¿Lista para comenzar?
            </p>

            {/* Primary CTA Button (also activated by Enter) */}
            <button
              type="button"
              disabled={loading}
              onClick={onStart}
              className="mt-7 w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-sky-600 via-blue-600 to-fuchsia-600 hover:brightness-110 active:scale-[0.99] disabled:opacity-60 text-white text-base font-bold shadow-[0_14px_30px_-8px_rgba(37,99,235,0.5)] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 cursor-pointer"
            >
              <span>Comenzar</span>
              <ArrowRight className="w-5 h-5 shrink-0" />
            </button>
          </div>
        ) : (
          /* STEP 2: Account / Mode Selection Window */
          <div className="relative w-full max-w-md rounded-3xl bg-white/95 backdrop-blur-xl border border-white/80 shadow-[0_32px_90px_-15px_rgba(2,6,23,0.8)] max-h-[92dvh] overflow-y-auto my-auto select-text">
            {/* Top Bar: Back to Welcome (Top-Left) + Optional Close */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 sm:px-7 pt-5">
              <button
                type="button"
                disabled={loading}
                onClick={onBackToWelcome}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-100 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Volver a bienvenida</span>
              </button>

              {canDismiss && !loading && (
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                  aria-label="Cerrar"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            <div className="px-5 sm:px-7 pb-6 pt-4 space-y-5">
              {/* Brand Header */}
              <div className="text-center space-y-2.5">
                <div
                  className="inline-flex items-center justify-center rounded-2xl bg-white border border-slate-200/90 shadow-sm px-5 py-3 mx-auto transition-transform duration-200 ease-out"
                  style={{
                    transform: `perspective(520px) translate3d(${badgeTx.toFixed(1)}px, ${badgeTy.toFixed(1)}px, 0) rotateX(${badgeRx.toFixed(2)}deg) rotateY(${badgeRy.toFixed(2)}deg)`,
                  }}
                >
                  {logos ? (
                    <img
                      src={logos.lightBgUrl}
                      alt="G - TECH"
                      draggable={false}
                      className="h-11 sm:h-12 w-auto object-contain"
                      style={{aspectRatio: `${logos.aspectRatio}`}}
                    />
                  ) : (
                    <div className="h-11 sm:h-12 w-24 flex items-center justify-center text-xs font-extrabold text-slate-800">
                      G - TECH
                    </div>
                  )}
                </div>
                <div>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight text-balance">
                    ¡Elige con qué deseas ingresar!
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
                    Seleccioná tu cuenta para guardar inventario, reparaciones e historial de ventas.
                  </p>
                </div>
              </div>

              {/* Alerts / Progress */}
              {!isOnline && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 font-medium flex items-start gap-2">
                  <WifiOff className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                  <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                    Sin conexión a internet. Podés entrar como{' '}
                    <strong>Invitado</strong> y seguir trabajando offline en este equipo.
                  </span>
                </div>
              )}

              {errorMessage && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 font-medium break-words [overflow-wrap:anywhere]">
                  {errorMessage}
                </div>
              )}

              {statusMessage && (
                <div className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900 font-medium flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0 text-teal-700" />
                  <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                    {statusMessage}
                  </span>
                </div>
              )}

              {/* Google Sign-In */}
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={loading || !isOnline}
                  onClick={() => onGoogleLogin()}
                  className="gsi-material-button w-full flex items-center justify-center gap-3 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 active:bg-slate-100 border border-[#747775]/40 text-[#1f1f1f] text-sm font-semibold shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <GoogleLogoSvg />
                  <span className="gsi-material-button-contents">
                    Iniciar sesión con Google
                  </span>
                </button>
              </div>

              {/* Divider */}
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  o bien
                </span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              {/* Guest Mode Option */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={onContinueAsGuest}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <UserRound className="w-4 h-4 text-slate-600" />
                  <span>Entrar como Invitado</span>
                </button>
                <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-600 text-center">
                  <HardDrive className="w-3 h-3 text-slate-500 shrink-0" />
                  <span>
                    En modo invitado los datos se guardan localmente en este equipo.
                  </span>
                </p>
              </div>

              {/* Public Legal Links Footer */}
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-center text-[11px] text-slate-500">
                <a
                  href="/privacidad"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigateLegal('privacidad');
                  }}
                  className="hover:text-teal-700 font-medium underline underline-offset-2 transition-colors"
                >
                  Política de Privacidad
                </a>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <a
                  href="/terminos"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigateLegal('terminos');
                  }}
                  className="hover:text-teal-700 font-medium underline underline-offset-2 transition-colors"
                >
                  Términos de Servicio
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
