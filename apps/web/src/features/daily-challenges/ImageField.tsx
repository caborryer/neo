import { useRef, useState } from 'react';
import { AppButton } from '@/components/ui/AppButton';
import { IMAGE_TYPES, MAX_IMAGE_MB, mediaApi } from '@/features/nutrition/nutritionApi';
import { ApiError } from '@/services/apiClient';

export interface ImageFieldProps {
  label: string;
  /** Id del MediaAsset actual ('' si no hay). */
  value: string;
  onChange: (assetId: string) => void;
  alt: string;
  error?: string;
  compact?: boolean;
}

/** Subida de una imagen con los mismos límites que Contenido (JPG, PNG o WebP, hasta MAX_IMAGE_MB). */
export function ImageField({ label, value, onChange, alt, error, compact }: ImageFieldProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  async function onPick(file: File | undefined) {
    if (!file) return;
    setUploadError(null);
    if (!IMAGE_TYPES.includes(file.type)) return setUploadError('Usa una imagen JPG, PNG o WebP.');
    if (file.size > MAX_IMAGE_MB * 1024 * 1024) return setUploadError(`La imagen supera ${MAX_IMAGE_MB} MB.`);
    setUploading(true);
    try {
      onChange((await mediaApi.uploadImage(file)).id);
    } catch (e) {
      setUploadError(e instanceof ApiError && e.statusCode < 500 ? e.message : 'No pudimos subir la imagen. Intenta de nuevo.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const shown = uploadError ?? error;
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{label}</span>
      {value && <img src={`/api/v1/media/${value}`} alt={alt} className={compact ? 'aspect-video w-full max-w-48 rounded-neo-card border border-neo-border object-cover' : 'aspect-video w-full max-w-sm rounded-neo-card border border-neo-border object-cover'} />}
      <div className="flex flex-wrap gap-2">
        <input ref={fileRef} type="file" accept={IMAGE_TYPES.join(',')} aria-label={`Elegir archivo: ${label}`} className="sr-only" onChange={(e) => void onPick(e.target.files?.[0])} />
        <AppButton variant="secondary" loading={uploading} onClick={() => fileRef.current?.click()}>{value ? 'Cambiar imagen' : 'Subir imagen'}</AppButton>
        {value && <AppButton variant="ghost" onClick={() => onChange('')}>Quitar</AppButton>}
      </div>
      {!compact && <p className="text-xs text-neo-muted">JPG, PNG o WebP de hasta {MAX_IMAGE_MB} MB.</p>}
      {shown && <p role="alert" className="text-xs text-red-700">{shown}</p>}
    </div>
  );
}
