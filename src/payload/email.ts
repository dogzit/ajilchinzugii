import { nodemailerAdapter } from '@payloadcms/email-nodemailer';

/**
 * Outgoing mail for the admin panel.
 *
 * Payload sends exactly one kind of message on this site: the password-reset
 * link. Without a transport it writes that mail to the server log, where an
 * editor will never see it — so "Forgot password" silently does nothing.
 *
 * The variable names are the ones the nightly-backup workflow already uses,
 * so one mailbox serves both and there is one set of credentials to rotate.
 *
 * Nothing is configured unless the host, user and password are all present:
 * `pnpm build`, the tests and a fresh clone must all run without mail
 * credentials.
 */

export type MailSettings = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromAddress: string;
  fromName: string;
};

const trimmed = (value: string | undefined): string => value?.trim() ?? '';

export function readMailSettings(
  env: NodeJS.ProcessEnv = process.env,
): MailSettings | null {
  const host = trimmed(env.SMTP_HOST);
  const user = trimmed(env.SMTP_USER);
  const password = trimmed(env.SMTP_PASSWORD);

  if (!host || !user || !password) return null;

  const port = Number(trimmed(env.SMTP_PORT) || '587');
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;

  return {
    host,
    port,
    // 465 is implicit TLS; 587 and 25 start in the clear and upgrade.
    secure: port === 465,
    user,
    password,
    // Many providers reject a From that is not the authenticated mailbox.
    fromAddress: trimmed(env.SMTP_FROM) || user,
    fromName: trimmed(env.SMTP_FROM_NAME) || 'Ажилчин Зөгий',
  };
}

export type ResendSettings = {
  apiKey: string;
  fromAddress: string;
  fromName: string;
};

/**
 * Resend settings, when a key is present.
 *
 * The From address still comes from the SMTP variables when they are set, so
 * one mailbox and one signature serve both transports and there is nothing
 * to keep in step by hand.
 */
export function readResendSettings(
  env: NodeJS.ProcessEnv = process.env,
): ResendSettings | null {
  const apiKey = trimmed(env.RESEND_API_KEY);
  if (!apiKey) return null;

  const fromAddress = trimmed(env.RESEND_FROM) || trimmed(env.SMTP_FROM);
  if (!fromAddress) return null;

  return {
    apiKey,
    fromAddress,
    fromName: trimmed(env.RESEND_FROM_NAME) || trimmed(env.SMTP_FROM_NAME) || 'Ажилчин Зөгий',
  };
}

export type CloudflareMailSettings = {
  fromAddress: string;
  fromName: string;
};

/**
 * Cloudflare Email Sending, when a sender is named.
 *
 * `EMAIL_FROM` must be an address on a domain onboarded to Email Sending
 * (Compute → Email Service → Email Sending). Until it is set, this transport
 * stays off and the other two are tried, so adding the binding changes
 * nothing on its own: a half-configured sender would fail every reset with
 * E_SENDER_DOMAIN_NOT_CONFIGURED instead.
 */
export function readCloudflareMailSettings(
  env: NodeJS.ProcessEnv = process.env,
): CloudflareMailSettings | null {
  const fromAddress = trimmed(env.EMAIL_FROM);
  if (!fromAddress) return null;

  return {
    fromAddress,
    fromName: trimmed(env.EMAIL_FROM_NAME) || trimmed(env.SMTP_FROM_NAME) || 'Ажилчин Зөгий',
  };
}

/** True inside workerd, where a TCP socket to an SMTP server is not available. */
export function onWorkers(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    (navigator as { userAgent?: string }).userAgent === 'Cloudflare-Workers'
  );
}

/**
 * Payload inherits nodemailer's address type, which may be a string, an
 * object with a display name, or a list mixing both. Resend wants plain
 * strings, so every shape is flattened to one.
 */
type Address = unknown;

const one = (value: unknown): string | null => {
  if (typeof value === 'string') return value.trim() || null;
  if (value && typeof value === 'object' && 'address' in value) {
    const { address, name } = value as { address?: string; name?: string };
    if (!address) return null;
    return name ? `${name} <${address}>` : address;
  }
  return null;
};

const list = (value: Address): string[] =>
  (Array.isArray(value) ? value : [value])
    .map(one)
    .filter((entry): entry is string => Boolean(entry));

/**
 * Payload's email adapter over Resend's HTTP API.
 *
 * SMTP is a TCP protocol and a Worker cannot open one, so nodemailer stops
 * working the moment the site runs on Cloudflare — and "Forgot password"
 * stops with it, silently, because Payload falls back to writing the mail
 * into a log nobody reads. HTTP works on both runtimes, so this is the
 * transport wherever a key is set.
 */
export function resendAdapter(settings: ResendSettings) {
  return () => ({
    name: 'resend',
    defaultFromAddress: settings.fromAddress,
    defaultFromName: settings.fromName,
    sendEmail: async (message: {
      to?: Address;
      cc?: Address;
      bcc?: Address;
      from?: unknown;
      subject?: unknown;
      html?: unknown;
      text?: unknown;
      replyTo?: unknown;
    }) => {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${settings.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: one(message.from) ?? `${settings.fromName} <${settings.fromAddress}>`,
          to: list(message.to),
          ...(list(message.cc).length ? { cc: list(message.cc) } : {}),
          ...(list(message.bcc).length ? { bcc: list(message.bcc) } : {}),
          subject: typeof message.subject === 'string' ? message.subject : '',
          ...(typeof message.html === 'string' ? { html: message.html } : {}),
          ...(typeof message.text === 'string' ? { text: message.text } : {}),
          ...(one(message.replyTo) ? { reply_to: one(message.replyTo) } : {}),
        }),
      });

      if (!response.ok) {
        // The body can carry the address that was refused; the key never
        // appears in it, and the key is the only secret in this request.
        const detail = await response.text().catch(() => '');
        throw new Error(
          `Resend refused the message (${response.status}): ${detail.slice(0, 300)}`,
        );
      }

      return response.json();
    },
  });
}

/**
 * The `send_email` binding, as much of it as this file uses. Declared here
 * rather than taken from ambient Workers types, so the file still compiles
 * where no Cloudflare types are present.
 */
type BindingAddress = string | { email: string; name: string };

export type SendEmailBinding = {
  send(message: {
    from: BindingAddress;
    to: BindingAddress[];
    cc?: BindingAddress[];
    bcc?: BindingAddress[];
    replyTo?: BindingAddress;
    subject: string;
    html?: string;
    text?: string;
  }): Promise<{ messageId: string }>;
};

/**
 * One address in the binding's shape. Payload writes its From as
 * `"Name" <address>`, which the binding does not parse, so that form is
 * taken apart into `{ email, name }` here.
 */
const bindingAddress = (value: unknown): BindingAddress | null => {
  if (typeof value === 'string') {
    const text = value.trim();
    const named = /^"?([^"<]*?)"?\s*<([^<>\s]+)>$/.exec(text);
    if (!named) return text || null;
    const [, name, email] = named as unknown as [string, string, string];
    return name.trim() ? { email, name: name.trim() } : email;
  }
  if (value && typeof value === 'object' && 'address' in value) {
    const { address, name } = value as { address?: string; name?: string };
    if (!address) return null;
    return name ? { email: address, name } : address;
  }
  return null;
};

const bindingList = (value: Address): BindingAddress[] =>
  (Array.isArray(value) ? value : [value])
    .map(bindingAddress)
    .filter((entry): entry is BindingAddress => Boolean(entry));

/** The Worker's `EMAIL` binding, looked up when a message is sent. */
async function workerEmailBinding(): Promise<SendEmailBinding | undefined> {
  const { getCloudflareContext } = await import('@opennextjs/cloudflare');
  const { env } = await getCloudflareContext({ async: true });
  return (env as { EMAIL?: SendEmailBinding }).EMAIL;
}

/**
 * Payload's email adapter over Cloudflare Email Sending.
 *
 * The binding is looked up per message rather than at config evaluation:
 * the Worker's `env` belongs to a request, and the config is built before
 * the first one. No API key is involved; the binding is the credential.
 */
export function cloudflareEmailAdapter(
  settings: CloudflareMailSettings,
  getBinding: () => Promise<SendEmailBinding | undefined> = workerEmailBinding,
) {
  return () => ({
    name: 'cloudflare-email',
    defaultFromAddress: settings.fromAddress,
    defaultFromName: settings.fromName,
    sendEmail: async (message: {
      to?: Address;
      cc?: Address;
      bcc?: Address;
      from?: unknown;
      subject?: unknown;
      html?: unknown;
      text?: unknown;
      replyTo?: unknown;
    }) => {
      const binding = await getBinding();
      if (!binding) {
        throw new Error(
          'EMAIL_FROM is set but the Worker has no EMAIL binding. Check the ' +
            '`send_email` entry in wrangler.jsonc.',
        );
      }

      const cc = bindingList(message.cc);
      const bcc = bindingList(message.bcc);
      const replyTo = bindingAddress(message.replyTo);

      try {
        return await binding.send({
          from: bindingAddress(message.from) ?? {
            email: settings.fromAddress,
            name: settings.fromName,
          },
          to: bindingList(message.to),
          ...(cc.length ? { cc } : {}),
          ...(bcc.length ? { bcc } : {}),
          ...(replyTo ? { replyTo } : {}),
          subject: typeof message.subject === 'string' ? message.subject : '',
          ...(typeof message.html === 'string' ? { html: message.html } : {}),
          ...(typeof message.text === 'string' ? { text: message.text } : {}),
        });
      } catch (error) {
        // The code (E_SENDER_DOMAIN_NOT_CONFIGURED, E_RECIPIENT_PLAN_RESTRICTED,
        // …) is what an operator needs; the message body never appears here.
        const code = (error as { code?: unknown })?.code;
        const detail = error instanceof Error ? error.message.slice(0, 300) : '';
        throw new Error(
          `Cloudflare Email Sending refused the message${
            typeof code === 'string' ? ` (${code})` : ''
          }: ${detail}`,
        );
      }
    },
  });
}

export function buildEmailAdapter(
  env: NodeJS.ProcessEnv = process.env,
  runtime: { workers: boolean } = { workers: onWorkers() },
) {
  // On Workers, Cloudflare's own sender first: no third party, no key.
  if (runtime.workers) {
    const cloudflare = readCloudflareMailSettings(env);
    if (cloudflare) return cloudflareEmailAdapter(cloudflare);
  }

  // HTTP next: it is the only one of the remaining two that works everywhere.
  const resend = readResendSettings(env);
  if (resend) return resendAdapter(resend);

  const settings = readMailSettings(env);
  if (!settings) return undefined;

  // SMTP is configured but unusable here. Returning undefined rather than an
  // adapter that throws on every send keeps Payload's own "no transport"
  // warning as the thing an operator sees.
  if (runtime.workers) return undefined;

  return nodemailerAdapter({
    defaultFromAddress: settings.fromAddress,
    defaultFromName: settings.fromName,
    transportOptions: {
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      auth: { user: settings.user, pass: settings.password },
    },
  });
}
