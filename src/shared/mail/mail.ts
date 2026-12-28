import { ServiceUnavailableException } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { MAIL_LOGO_PNG } from './mail-logo';
import { MAIL_LOGO_CID, MailContent, renderMailHtml, renderMailText } from './mail-template';

export const isMailConfigured = () =>
  Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM && process.env.APP_WEB_URL);

/** Fails before any work is done when emails cannot be sent. `purpose` starts the message, e.g. "Email invitations". */
export function assertMailConfigured(purpose: string) {
  if (!isMailConfigured())
    throw new ServiceUnavailableException(
      `${purpose} are not configured. Set SMTP_HOST, SMTP_FROM and APP_WEB_URL.`,
    );
  if (!['http:', 'https:'].includes(new URL(process.env.APP_WEB_URL ?? '').protocol))
    throw new ServiceUnavailableException('Invalid application URL');
}

/** The token goes in the URL fragment, so it never reaches server logs or Referer headers. */
export function webLink(path: string, token: string) {
  const link = new URL(path, process.env.APP_WEB_URL);
  link.hash = new URLSearchParams({ token }).toString();
  return link.toString();
}

export async function sendMail(to: string, subject: string, content: MailContent) {
  const from = process.env.SMTP_FROM ?? '';
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    ...(process.env.SMTP_USER
      ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } }
      : {}),
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
  try {
    const result = await transport.sendMail({
      // SMTP_FROM may carry its own name: Team <no-reply@example.com>
      from: from.includes('<') ? from : { name: 'TaskPilot', address: from },
      to,
      subject,
      text: renderMailText(content),
      html: renderMailHtml(content),
      attachments: [
        {
          filename: 'taskpilot.png',
          content: MAIL_LOGO_PNG,
          cid: MAIL_LOGO_CID,
          contentDisposition: 'inline',
        },
      ],
    });
    if (!result.accepted?.length) throw new Error('Recipient rejected');
  } finally {
    transport.close();
  }
}
