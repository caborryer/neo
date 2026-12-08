import { useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, PlayCircle } from 'lucide-react';

const PLAYER_ORIGIN = 'https://www.youtube-nocookie.com';
/** Códigos de error del reproductor: 100 no disponible; 101/150/153 incrustación bloqueada por el autor. */
const BLOCKING_ERRORS = [100, 101, 150, 153];
const HANDSHAKE_INTERVAL_MS = 250;
const HANDSHAKE_MAX_TRIES = 10;

/** URL de la incrustación con la API de mensajes activada (sin cargar scripts externos). */
export function buildEmbedUrl(videoId: string, origin: string): string {
  return `${PLAYER_ORIGIN}/embed/${encodeURIComponent(videoId)}?enablejsapi=1&origin=${encodeURIComponent(origin)}&rel=0`;
}

/** Enlace para ver el video directamente en YouTube. */
export const youtubeWatchUrl = (videoId: string) => `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;

/** Devuelve el código de error bloqueante del mensaje del reproductor, o null si no aplica. */
export function parseBlockingError(raw: unknown): number | null {
  try {
    const data: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!data || typeof data !== 'object') return null;
    const { event, info } = data as { event?: unknown; info?: unknown };
    if (event !== 'onError') return null;
    const code = typeof info === 'string' && /^\d+$/.test(info.trim()) ? Number(info) : info;
    return typeof code === 'number' && BLOCKING_ERRORS.includes(code) ? code : null;
  } catch {
    return null;
  }
}

interface YouTubePlayerProps {
  videoId: string;
  title?: string;
  /** Se llama cuando el reproductor informa que el video no puede mostrarse aquí. */
  onBlocked?: (code: number) => void;
  /** `preview` ajusta el texto para la Coach al previsualizar. */
  variant?: 'member' | 'preview';
}

/** Reproductor de YouTube sin cookies (§9.1). El ID se valida en el backend; aquí además se codifica. */
export function YouTubePlayer({ videoId, title = 'Video del entrenamiento', onBlocked, variant = 'member' }: YouTubePlayerProps) {
  const instanceId = useId();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const onBlockedRef = useRef(onBlocked);
  const [blockedCode, setBlockedCode] = useState<number | null>(null);
  const [loadCount, setLoadCount] = useState(0);
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    onBlockedRef.current = onBlocked;
  });

  // Reinicia el estado al cambiar de video.
  useEffect(() => {
    setBlockedCode(null);
    setLoadCount(0);
    setThumbFailed(false);
  }, [videoId]);

  // Escucha los mensajes del reproductor (solo del origen y la ventana del iframe).
  useEffect(() => {
    if (blockedCode !== null) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== PLAYER_ORIGIN) return;
      const frame = iframeRef.current;
      if (!frame || !frame.contentWindow || event.source !== frame.contentWindow) return;
      const code = parseBlockingError(event.data);
      if (code === null) return;
      setBlockedCode(code);
      onBlockedRef.current?.(code);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [videoId, blockedCode]);

  // Handshake: avisa al reproductor que escuchamos; reintenta hasta que llegue algún mensaje.
  useEffect(() => {
    if (loadCount === 0 || blockedCode !== null) return;
    let tries = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = undefined;
      window.removeEventListener('message', onAny);
    };
    const onAny = (event: MessageEvent) => {
      if (event.origin === PLAYER_ORIGIN && event.source === iframeRef.current?.contentWindow) stop();
    };
    const send = () => {
      const target = iframeRef.current?.contentWindow;
      if (!target || tries >= HANDSHAKE_MAX_TRIES) return stop();
      tries += 1;
      target.postMessage(JSON.stringify({ event: 'listening', id: instanceId, channel: 'widget' }), PLAYER_ORIGIN);
    };
    window.addEventListener('message', onAny);
    send();
    timer = setInterval(send, HANDSHAKE_INTERVAL_MS);
    return stop;
  }, [loadCount, videoId, blockedCode, instanceId]);

  const watchUrl = youtubeWatchUrl(videoId);

  if (blockedCode !== null) {
    const detail =
      variant === 'preview'
        ? 'El autor de este video no permite reproducirlo fuera de YouTube. Tus usuarias verán un botón para abrirlo allí. Si prefieres, usa otro video.'
        : blockedCode === 100
          ? 'El video no está disponible. Intenta abrirlo en YouTube.'
          : 'Su autor solo permite verlo en YouTube.';
    return (
      <div className="space-y-2">
        <div role="group" aria-label={title} className="relative aspect-video w-full overflow-hidden rounded-neo-card bg-black">
          {!thumbFailed && (
            <img src={youtubeThumbnail(videoId)} alt="" className="absolute inset-0 h-full w-full object-cover" onError={() => setThumbFailed(true)} />
          )}
          <div className="absolute inset-0 bg-black/60" aria-hidden="true" />
          <div className="relative flex h-full flex-col items-center justify-center gap-2 p-4 text-center text-white">
            <PlayCircle className="h-8 w-8" aria-hidden="true" />
            <p className="text-base font-semibold">Este video no se puede reproducir aquí</p>
            <p className="max-w-md text-sm">{detail}</p>
            <a
              href={watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Ver “${title}” en YouTube (se abre en una pestaña nueva)`}
              className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-neo-card bg-white px-4 py-2 text-sm font-semibold text-black hover:bg-gray-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Ver en YouTube
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="aspect-video w-full overflow-hidden rounded-neo-card bg-black">
        <iframe
          ref={iframeRef}
          className="h-full w-full"
          src={buildEmbedUrl(videoId, window.location.origin)}
          title={title}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          onLoad={() => setLoadCount((n) => n + 1)}
        />
      </div>
      <a href={watchUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-neo-muted hover:underline">
        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        ¿No carga el video? Ver en YouTube
      </a>
    </div>
  );
}

/** Miniatura pública de YouTube (la subida de miniaturas propias llega con el almacenamiento privado, Fase 3). */
export const youtubeThumbnail = (videoId: string) => `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg`;
