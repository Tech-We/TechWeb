import React, {useCallback, useRef, useState} from 'react';
import {Image as ImageIcon, Link as LinkIcon, Trash2, Upload} from 'lucide-react';
import {
  compressImageFileToDataUrl,
  sanitizeProductImageValue,
  validateExternalImageUrlInput,
} from '../utils/productImage';

export function useProductImageField(initialValue = '') {
  const cleanInitial = sanitizeProductImageValue(initialValue);
  const [imagen, setImagen] = useState(cleanInitial);
  const [imageUrlInput, setImageUrlInput] = useState(
    cleanInitial.startsWith('https://') ? cleanInitial : '',
  );
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [previewLoadFailed, setPreviewLoadFailed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resetImage = useCallback((nextValue = '') => {
    const clean = sanitizeProductImageValue(nextValue);
    setImagen(clean);
    setImageUrlInput(clean.startsWith('https://') ? clean : '');
    setImageBusy(false);
    setImageError(null);
    setPreviewLoadFailed(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  const handleFileSelected = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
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
  }, []);

  const handleUrlInputChange = useCallback((raw: string) => {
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
  }, []);

  const handleClearImage = useCallback(() => {
    resetImage('');
  }, [resetImage]);

  const validateImageForSubmit = useCallback(():
    | {ok: true; imagen: string}
    | {ok: false} => {
    let finalImagen = sanitizeProductImageValue(imagen);
    if (imageUrlInput.trim()) {
      const validation = validateExternalImageUrlInput(imageUrlInput);
      if (!validation.ok) {
        setImageError(validation.error);
        return {ok: false};
      }
      finalImagen = validation.value;
    }
    return {ok: true, imagen: finalImagen};
  }, [imagen, imageUrlInput]);

  return {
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
  };
}

interface ProductImageFieldProps {
  productName?: string;
  helperNote?: string;
  imagen: string;
  imageUrlInput: string;
  imageBusy: boolean;
  imageError: string | null;
  previewLoadFailed: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onPreviewError: () => void;
  onFileSelected: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUrlInputChange: (raw: string) => void;
  onClearImage: () => void;
}

export function ProductImageField({
  productName,
  helperNote,
  imagen,
  imageUrlInput,
  imageBusy,
  imageError,
  previewLoadFailed,
  fileInputRef,
  onPreviewError,
  onFileSelected,
  onUrlInputChange,
  onClearImage,
}: ProductImageFieldProps) {
  const isLocalUploadedPhoto = imagen.startsWith('data:image/');

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3 min-w-0">
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 min-w-0">
          <ImageIcon className="w-3.5 h-3.5 text-teal-700 shrink-0" />
          <span className="truncate">Imagen para el Catálogo (opcional)</span>
        </span>
        {imagen && (
          <button
            type="button"
            onClick={onClearImage}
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
              alt={productName || 'Vista previa'}
              onError={onPreviewError}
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
            onChange={onFileSelected}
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
              : helperNote || 'JPG, PNG o WebP (se comprime automáticamente).'}
          </p>
        </div>
      </div>

      <div className="relative min-w-0">
        <LinkIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="url"
          value={imageUrlInput}
          onChange={(e) => onUrlInputChange(e.target.value)}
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
  );
}
