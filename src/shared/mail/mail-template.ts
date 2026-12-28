export type MailContent = {
  heading: string;
  /** Paragraphs above the button. */
  body: string[];
  details?: { label: string; value: string }[];
  button?: { label: string; url: string };
  /** Small print, e.g. when the link expires. */
  note: string;
  footerLink?: { label: string; url: string };
};

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );

export function renderMailText({ body, details, button, note, footerLink }: MailContent) {
  return [
    ...body,
    details?.map((d) => `${d.label}: ${d.value}`).join('\n'),
    button && `${button.label}:\n${button.url}`,
    note,
    footerLink && `${footerLink.label}: ${footerLink.url}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Content id of the logo, which travels with the email so that it shows even when remote images are blocked. */
export const MAIL_LOGO_CID = 'taskpilot-logo';

/** Tables and inline styles only: Gmail and Outlook ignore most other CSS. */
export function renderMailHtml(content: MailContent) {
  const { body, details = [], button, footerLink } = content;
  const heading = escapeHtml(content.heading);
  const table = 'table role="presentation" cellpadding="0" cellspacing="0"';
  const paragraphs = body
    .map(
      (p) =>
        `<p style="margin:0 0 12px;font-size:16px;line-height:26px;color:#52616b;">${escapeHtml(p)}</p>`,
    )
    .join('');
  const rows = details
    .map(({ label, value }, index) => {
      const cell = `padding:14px 0;font-size:14px;line-height:20px;${index ? 'border-top:1px solid #e8edef;' : ''}`;
      return (
        `<tr><td align="left" style="${cell}color:#6b7a83;white-space:nowrap;">${escapeHtml(label)}</td>` +
        `<td align="right" style="${cell}padding-left:16px;font-weight:600;color:#142b31;word-break:break-word;">${escapeHtml(value)}</td></tr>`
      );
    })
    .join('');
  const detailRows = rows
    ? `<${table} width="100%" style="margin:16px 0 0;border-top:1px solid #e8edef;border-bottom:1px solid #e8edef;">${rows}</table>`
    : '';
  const url = button && escapeHtml(button.url);
  const action = button
    ? `<${table} align="center" style="margin:28px auto 0;"><tr><td align="center" bgcolor="#147d6c" style="border-radius:10px;"><a href="${url}" style="display:inline-block;padding:14px 36px;font-size:16px;line-height:22px;font-weight:600;color:#ffffff;text-decoration:none;">${escapeHtml(button.label)}</a></td></tr></table>` +
      `<p style="margin:16px 0 0;font-size:13px;line-height:20px;color:#6b7a83;">Button not working? <a href="${url}" style="color:#147d6c;">Use this link</a></p>`
    : '';
  const footer = footerLink
    ? `<br><a href="${escapeHtml(footerLink.url)}" style="color:#6b7a83;">${escapeHtml(footerLink.label)}</a>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${heading}</title></head>
<body style="margin:0;padding:0;background:#f5f7f8;">
<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(body[0] ?? '')}</div>
<${table} width="100%" bgcolor="#f5f7f8"><tr><td align="center" style="padding:40px 16px;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<${table} align="center" style="margin:0 auto 24px;"><tr>
<td><img src="cid:${MAIL_LOGO_CID}" width="36" height="36" alt="" style="display:block;border:0;"></td>
<td style="padding-left:10px;font-size:20px;line-height:36px;font-weight:700;color:#142b31;">TaskPilot</td>
</tr></table>
<${table} width="100%" style="max-width:520px;background:#ffffff;border:1px solid #e3e9eb;border-radius:16px;"><tr><td align="center" style="padding:40px 36px;">
<h1 style="margin:0 0 12px;font-size:26px;line-height:34px;font-weight:700;color:#142b31;">${heading}</h1>
${paragraphs}${detailRows}${action}
</td></tr></table>
<${table} width="100%" style="max-width:460px;"><tr><td align="center" style="padding:24px 8px 0;font-size:12px;line-height:19px;color:#6b7a83;">${escapeHtml(content.note)}${footer}</td></tr></table>
</td></tr></table>
</body>
</html>`;
}
