import nodemailer from "nodemailer";

const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST ?? "localhost",
  port: Number(process.env.SMTP_PORT ?? 1026),
  secure: false,
});

export async function sendMail(to: string, subject: string, text: string) {
  await transport.sendMail({
    from: process.env.MAIL_FROM ?? "spike@example.test",
    to,
    subject,
    text,
  });
}
