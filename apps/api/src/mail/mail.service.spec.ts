import { MailService, maskEmail, parseSender } from './mail.service';

const config = (over: Record<string, unknown> = {}) => ({ get: (k: string) => ({ WEB_ORIGIN: 'https://neo.example.com', MAIL_FROM: 'neoTRAINING <no-reply@neo.example.com>', ...over })[k] }) as any;

describe('MailService · Resend (API HTTPS)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('envía por la API de Resend con la clave en Authorization y el enlace con el token', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"id":"1"}', { status: 200 }));
    const mail = new MailService(config({ MAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_secret' }));
    await expect(mail.sendInvitation('ana@mail.com', 'Ana', 'tok en/1')).resolves.toBe(true);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.resend.com/emails');
    expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer re_secret');
    const body = JSON.parse(init!.body as string);
    expect(body).toMatchObject({ from: 'neoTRAINING <no-reply@neo.example.com>', to: ['ana@mail.com'] });
    expect(body.text).toContain('https://neo.example.com/reset-password?token=tok%20en%2F1&invitation=1');
  });

  it('un error del proveedor no rompe la operación: devuelve false y no filtra el correo completo en el log', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"message":"bad"}', { status: 403 }));
    const mail = new MailService(config({ MAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_secret' }));
    const logged: string[] = [];
    jest.spyOn((mail as any).logger, 'error').mockImplementation((m: unknown) => void logged.push(String(m)));
    await expect(mail.sendPasswordReset('ana@mail.com', 'Ana', 't')).resolves.toBe(false);
    expect(logged[0]).toContain('a***@mail.com');
    expect(logged[0]).not.toContain('ana@mail.com');
    expect(logged[0]).not.toContain('re_secret');
  });

  it('maskEmail', () => {
    expect(maskEmail('ana@mail.com')).toBe('a***@mail.com');
  });
});

describe('MailService · Brevo (API HTTPS)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('envía por la API de Brevo con api-key, remitente separado y el enlace con el token', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"messageId":"1"}', { status: 201 }));
    const mail = new MailService(config({ MAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'xkeysib-secret' }));
    await expect(mail.sendInvitation('ana@mail.com', 'Ana', 'tok en/1')).resolves.toBe(true);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init!.method).toBe('POST');
    expect(init!.headers).toEqual({ 'api-key': 'xkeysib-secret', 'content-type': 'application/json', accept: 'application/json' });
    const body = JSON.parse(init!.body as string);
    expect(body.sender).toEqual({ name: 'neoTRAINING', email: 'no-reply@neo.example.com' });
    expect(body.to).toEqual([{ email: 'ana@mail.com' }]);
    expect(body.subject).toEqual(expect.any(String));
    expect(body.htmlContent).toEqual(expect.any(String));
    expect(body.textContent).toContain('https://neo.example.com/reset-password?token=tok%20en%2F1&invitation=1');
  });

  it('interpreta MAIL_FROM con nombre, entre comillas y como correo suelto', async () => {
    const senderFor = async (from: string) => {
      const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }));
      await new MailService(config({ MAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'k', MAIL_FROM: from })).sendPasswordReset('ana@mail.com', 'Ana', 't');
      const body = JSON.parse(fetchMock.mock.calls[0]![1]!.body as string);
      fetchMock.mockRestore();
      return body.sender;
    };
    expect(await senderFor('Neo <no-reply@x.com>')).toEqual({ name: 'Neo', email: 'no-reply@x.com' });
    expect(await senderFor('"Neo <x@gmail.com>"')).toEqual({ name: 'Neo', email: 'x@gmail.com' });
    expect(await senderFor('"Neo Training" <x@gmail.com>')).toEqual({ name: 'Neo Training', email: 'x@gmail.com' });
    expect(await senderFor('x@gmail.com')).toEqual({ email: 'x@gmail.com' });
    expect(await senderFor('<x@gmail.com>')).toEqual({ email: 'x@gmail.com' });
  });

  it('parseSender', () => {
    expect(parseSender('  Neo <a@b.com>  ')).toEqual({ name: 'Neo', email: 'a@b.com' });
    expect(parseSender('a@b.com')).toEqual({ email: 'a@b.com' });
  });

  it('un error del proveedor no rompe la operación: devuelve false y no filtra el correo completo ni la clave', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"message":"bad"}', { status: 401 }));
    const mail = new MailService(config({ MAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'xkeysib-secret' }));
    const logged: string[] = [];
    jest.spyOn((mail as any).logger, 'error').mockImplementation((m: unknown) => void logged.push(String(m)));
    await expect(mail.sendPasswordReset('ana@mail.com', 'Ana', 't')).resolves.toBe(false);
    expect(logged[0]).toContain('Brevo respondió 401');
    expect(logged[0]).toContain('a***@mail.com');
    expect(logged[0]).not.toContain('ana@mail.com');
    expect(logged[0]).not.toContain('xkeysib-secret');
  });
});

describe('MailService.sendNotification (HU-37)', () => {
  afterEach(() => jest.restoreAllMocks());
  const content = { subject: '¡Nuevo reto! 💪', title: '¡Nuevo reto! 💪', body: '¡Hola, bonitas! Ya está disponible «Plancha».\nVamos.', ctaLabel: 'Abrir Neo', link: 'https://neo.example.com/app/daily-challenges/dc1' };

  it('envía con layout genérico, pie de avisos con enlace a preferencias y sin el texto de "24 horas"', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"id":"1"}', { status: 200 }));
    const mail = new MailService(config({ MAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_secret' }));
    await expect(mail.sendNotification('ana@mail.com', 'Ana', content)).resolves.toBe(true);
    const body = JSON.parse(fetchMock.mock.calls[0]![1]!.body as string);
    expect(body.subject).toBe('¡Nuevo reto! 💪');
    expect(body.html).toContain('Recibes este correo porque activaste los avisos por correo en Neo. Puedes desactivarlos en tu perfil.');
    expect(body.html).toContain('href="https://neo.example.com/app/profile#notificaciones"');
    expect(body.html).toContain('href="https://neo.example.com/app/daily-challenges/dc1"');
    expect(body.html).toContain('Vamos.');
    expect(body.html).toContain('<br>');
    expect(body.html).not.toContain('24 horas');
    expect(body.text).toContain('https://neo.example.com/app/profile#notificaciones');
  });

  it('escapa HTML del contenido', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    const mail = new MailService(config({ MAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_secret' }));
    await mail.sendNotification('ana@mail.com', 'Ana', { ...content, body: '<script>alert(1)</script>' });
    const html = JSON.parse(fetchMock.mock.calls[0]![1]!.body as string).html as string;
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('un fallo del proveedor devuelve false', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('x', { status: 500 }));
    const mail = new MailService(config({ MAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_secret' }));
    jest.spyOn((mail as any).logger, 'error').mockImplementation(() => undefined);
    await expect(mail.sendNotification('ana@mail.com', 'Ana', content)).resolves.toBe(false);
  });

  it('las invitaciones y recuperaciones conservan su pie "El enlace es válido por 24 horas." idéntico', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    const mail = new MailService(config({ MAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_secret' }));
    await mail.sendInvitation('ana@mail.com', 'Ana', 'tok');
    const html = JSON.parse(fetchMock.mock.calls[0]![1]!.body as string).html as string;
    expect(html).toContain('</p>\n<p style="font-size:13px;color:#6e6e73;margin:16px 0 0">El enlace es válido por 24 horas.</p>\n</td></tr>');
    expect(html).not.toContain('avisos por correo');
  });
});
