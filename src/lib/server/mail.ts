import 'server-only';
import nodemailer, { type Transporter } from 'nodemailer';

// SMTP iz okruženja (lokalno Mailpit). Mejl se šalje samo iz server koda; sadržaj mejla se nikad ne loguje.
let transporter: Transporter | undefined;

function getTransporter(): Transporter {
  transporter ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? 'localhost',
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: process.env.SMTP_SECURE === 'true',
    ...(process.env.SMTP_USER ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? '' } } : {}),
    connectionTimeout: 3000,
    greetingTimeout: 3000,
    socketTimeout: 5000,
  });
  return transporter;
}

export async function sendMail(to: string, subject: string, text: string): Promise<void> {
  await getTransporter().sendMail({
    from: process.env.MAIL_FROM ?? 'Aleksić Capital <no-reply@localhost>',
    ...(process.env.MAIL_REPLY_TO ? { replyTo: process.env.MAIL_REPLY_TO } : {}),
    to,
    subject,
    text,
  });
}

/** Provjera dostupnosti SMTP-a prije putanja koje šalju mejl (plan §5). */
export async function smtpAvailable(): Promise<boolean> {
  try {
    await getTransporter().verify();
    return true;
  } catch {
    return false;
  }
}
