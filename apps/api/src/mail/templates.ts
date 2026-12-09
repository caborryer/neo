interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Pie opcional del correo: un texto y, si hace falta, un enlace al final. */
export interface EmailFooter {
  text: string;
  link?: { label: string; href: string };
}

const LINK_VALID_24H: EmailFooter = { text: 'El enlace es válido por 24 horas.' };

function footerHtml(footer: EmailFooter | undefined): string {
  if (!footer) return '';
  const link = footer.link ? ` <a href="${escapeHtml(footer.link.href)}" style="color:#6e6e73">${escapeHtml(footer.link.label)}</a>` : '';
  return `\n<p style="font-size:13px;color:#6e6e73;margin:16px 0 0">${escapeHtml(footer.text)}${link}</p>`;
}

function layout(title: string, body: string, ctaLabel: string, link: string, footer?: EmailFooter): string {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#f5f5f7;font-family:Inter,Arial,sans-serif;color:#1d1d1f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:16px;padding:32px;max-width:480px">
<tr><td><div style="font-size:22px;font-weight:700;letter-spacing:.02em;color:#0A0A0A">neoTRAINING</div>
<h1 style="font-size:20px;margin:24px 0 8px">${escapeHtml(title)}</h1>
<p style="font-size:15px;line-height:1.5;margin:0 0 24px">${body}</p>
<a href="${escapeHtml(link)}" style="display:inline-block;background:#0A0A0A;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:600">${escapeHtml(ctaLabel)}</a>
<p style="font-size:13px;color:#6e6e73;margin:24px 0 0">Si el botón no funciona, copia este enlace en tu navegador:<br>${escapeHtml(link)}</p>${footerHtml(footer)}
</td></tr></table></td></tr></table></body></html>`;
}

export function invitationEmail(firstName: string, link: string): EmailContent {
  const name = escapeHtml(firstName);
  return {
    subject: 'Te invitaron a Neo',
    html: layout('¡Bienvenida a Neo!', `Hola ${name}, tu Coach creó tu cuenta. Crea tu contraseña para empezar a entrenar.`, 'Crear mi contraseña', link, LINK_VALID_24H),
    text: `Hola ${firstName}, tu Coach creó tu cuenta en Neo. Crea tu contraseña aquí (válido 24 horas): ${link}`,
  };
}

export function resetPasswordEmail(firstName: string, link: string): EmailContent {
  const name = escapeHtml(firstName);
  return {
    subject: 'Recupera tu contraseña de Neo',
    html: layout('Recupera tu contraseña', `Hola ${name}, recibimos una solicitud para restablecer tu contraseña. Si no fuiste tú, ignora este mensaje.`, 'Restablecer contraseña', link, LINK_VALID_24H),
    text: `Hola ${firstName}, restablece tu contraseña aquí (válido 24 horas): ${link}\nSi no fuiste tú, ignora este mensaje.`,
  };
}

export interface NotificationEmailInput {
  subject: string;
  title: string;
  body: string;
  ctaLabel: string;
  link: string;
  /** Enlace a las preferencias de avisos (pie del correo). */
  preferencesLink: string;
}

const FOOTER_TEXT = 'Recibes este correo porque activaste los avisos por correo en Neo. Puedes desactivarlos en tu perfil.';

/** HU-37: correo genérico de avisos. El cuerpo ya viene renderizado con el tono de la comunidad. */
export function notificationEmail(input: NotificationEmailInput): EmailContent {
  const bodyHtml = escapeHtml(input.body).replace(/\r?\n/g, '<br>');
  return {
    subject: input.subject,
    html: layout(input.title, bodyHtml, input.ctaLabel, input.link, { text: FOOTER_TEXT, link: { label: 'Preferencias de avisos', href: input.preferencesLink } }),
    text: `${input.title}\n\n${input.body}\n\n${input.ctaLabel}: ${input.link}\n\n${FOOTER_TEXT} ${input.preferencesLink}`,
  };
}
