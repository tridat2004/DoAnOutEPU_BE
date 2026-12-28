import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { assertMailConfigured, sendMail, webLink } from '../../shared/mail/mail';

@Injectable()
export class InvitationMailService {
  assertConfigured() {
    assertMailConfigured('Email invitations');
  }

  async send(
    email: string,
    projectName: string,
    token: string,
    { inviter, role }: { inviter?: string; role?: string } = {},
  ) {
    this.assertConfigured();
    try {
      await sendMail(email, `Invitation to ${projectName.replace(/[\r\n]/g, ' ')}`, {
        heading: `Join ${projectName}`,
        body: [
          'You have been invited to a project on TaskPilot. Set up your account to get started.',
        ],
        details: [
          ...(inviter ? [{ label: 'Invited by', value: inviter }] : []),
          ...(role ? [{ label: 'Your role', value: role }] : []),
        ],
        button: { label: 'Accept invitation', url: webLink('/invite', token) },
        note: 'This invitation expires in 7 days. If you did not expect it, ignore this email.',
      });
    } catch {
      throw new ServiceUnavailableException(
        'The invitation email could not be sent. Check SMTP settings and try again.',
      );
    }
  }
}
