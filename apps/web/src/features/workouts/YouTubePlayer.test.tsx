import { act, render, screen } from '@testing-library/react';
import { buildEmbedUrl, parseBlockingError, YouTubePlayer } from './YouTubePlayer';

const ORIGIN = 'https://www.youtube-nocookie.com';
const ID = 'dQw4w9WgXcQ';

function send(data: unknown, opts: { origin?: string; source?: MessageEventSource | null } = {}) {
  const frame = document.querySelector('iframe');
  const event = new MessageEvent('message', {
    data,
    origin: opts.origin ?? ORIGIN,
    source: 'source' in opts ? opts.source : (frame?.contentWindow as MessageEventSource | null),
  });
  act(() => {
    window.dispatchEvent(event);
  });
}
const err = (info: unknown) => JSON.stringify({ event: 'onError', info });

describe('buildEmbedUrl', () => {
  it('activa enablejsapi y codifica origen e ID', () => {
    const url = buildEmbedUrl('a b/c', 'http://localhost:5173');
    expect(url).toBe(`${ORIGIN}/embed/a%20b%2Fc?enablejsapi=1&origin=http%3A%2F%2Flocalhost%3A5173&rel=0`);
  });
});

describe('parseBlockingError', () => {
  it('acepta códigos bloqueantes en texto JSON, objeto o cadena numérica', () => {
    expect(parseBlockingError(err(150))).toBe(150);
    expect(parseBlockingError({ event: 'onError', info: 101 })).toBe(101);
    expect(parseBlockingError(err('153'))).toBe(153);
    expect(parseBlockingError(err(100))).toBe(100);
  });
  it('ignora lo inesperado', () => {
    for (const v of ['basura', null, undefined, 5, '[]', err(2), err(5), err('x'), JSON.stringify({ event: 'onReady' }), JSON.stringify({ event: 'infoDelivery', info: 150 })]) {
      expect(parseBlockingError(v)).toBeNull();
    }
  });
});

describe('YouTubePlayer', () => {
  it('muestra el iframe y el enlace secundario', () => {
    render(<YouTubePlayer videoId={ID} />);
    const frame = screen.getByTitle('Video del entrenamiento');
    expect(frame.getAttribute('src')!.startsWith(`${ORIGIN}/embed/${ID}?enablejsapi=1`)).toBe(true);
    const link = screen.getByRole('link', { name: /¿No carga el video\? Ver en YouTube/ });
    expect(link).toHaveAttribute('href', `https://www.youtube.com/watch?v=${ID}`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('con error 150 reemplaza el iframe por la tarjeta y avisa con onBlocked', () => {
    const onBlocked = vi.fn();
    render(<YouTubePlayer videoId={ID} title="Mi clase" onBlocked={onBlocked} />);
    send(err(150));
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByRole('group', { name: 'Mi clase' })).toBeInTheDocument();
    expect(screen.getByText('Este video no se puede reproducir aquí')).toBeInTheDocument();
    expect(screen.getByText('Su autor solo permite verlo en YouTube.')).toBeInTheDocument();
    const btn = screen.getByRole('link', { name: 'Ver “Mi clase” en YouTube (se abre en una pestaña nueva)' });
    expect(btn).toHaveAttribute('href', `https://www.youtube.com/watch?v=${ID}`);
    expect(btn).toHaveAttribute('target', '_blank');
    expect(btn).toHaveAttribute('rel', 'noopener noreferrer');
    expect(onBlocked).toHaveBeenCalledWith(150);
  });

  it('si la miniatura falla, deja de mostrarla y conserva el botón', () => {
    const { container } = render(<YouTubePlayer videoId={ID} />);
    send(err(150));
    const img = container.querySelector('img')!;
    expect(img).toBeInTheDocument();
    act(() => {
      img.dispatchEvent(new Event('error'));
    });
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('link', { name: /Ver .* en YouTube/ })).toBeInTheDocument();
  });

  it('con error 100 muestra el texto de video no disponible', () => {
    render(<YouTubePlayer videoId={ID} />);
    send({ event: 'onError', info: 100 });
    expect(screen.getByText('El video no está disponible. Intenta abrirlo en YouTube.')).toBeInTheDocument();
  });

  it('la variante preview muestra el texto para la Coach', () => {
    render(<YouTubePlayer videoId={ID} variant="preview" />);
    send(err(101));
    expect(screen.getByText(/Tus usuarias verán un botón para abrirlo allí/)).toBeInTheDocument();
  });

  it('ignora mensajes de otro origen o de otra ventana', () => {
    render(<YouTubePlayer videoId={ID} />);
    send(err(150), { origin: 'https://evil.example' });
    send(err(150), { source: window });
    send(err(150), { source: null });
    expect(screen.getByTitle('Video del entrenamiento')).toBeInTheDocument();
  });

  it('ignora datos basura y eventos que no son errores bloqueantes', () => {
    render(<YouTubePlayer videoId={ID} />);
    send('no es json {');
    send(42);
    send(JSON.stringify({ event: 'onReady' }));
    send(JSON.stringify({ event: 'infoDelivery', info: { currentTime: 1 } }));
    send(err(2));
    expect(screen.getByTitle('Video del entrenamiento')).toBeInTheDocument();
  });

  it('reinicia el estado al cambiar de video', () => {
    const { rerender } = render(<YouTubePlayer videoId={ID} />);
    send(err(150));
    expect(screen.queryByTitle('Video del entrenamiento')).toBeNull();
    rerender(<YouTubePlayer videoId="abcdefghijk" />);
    expect(screen.getByTitle('Video del entrenamiento')).toBeInTheDocument();
  });

  it('quita el listener al desmontar', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { unmount } = render(<YouTubePlayer videoId={ID} />);
    const frame = screen.getByTitle('Video del entrenamiento') as HTMLIFrameElement;
    const source = frame.contentWindow as MessageEventSource;
    unmount();
    expect(remove).toHaveBeenCalledWith('message', expect.any(Function));
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data: err(150), origin: ORIGIN, source }));
    });
    expect(errors).not.toHaveBeenCalled();
  });

  it('envía el saludo "listening" tras cargar el iframe', () => {
    vi.useFakeTimers();
    try {
      render(<YouTubePlayer videoId={ID} />);
      const frame = screen.getByTitle('Video del entrenamiento') as HTMLIFrameElement;
      const post = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined);
      act(() => {
        frame.dispatchEvent(new Event('load'));
      });
      expect(post).toHaveBeenCalledTimes(1);
      expect(post).toHaveBeenCalledWith(expect.stringContaining('"event":"listening"'), ORIGIN);
      act(() => {
        vi.advanceTimersByTime(250 * 20);
      });
      expect(post).toHaveBeenCalledTimes(10);
    } finally {
      vi.useRealTimers();
    }
  });
});
