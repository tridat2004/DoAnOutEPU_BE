import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { assertMailConfigured, sendMail, webLink } from '../../shared/mail/mail';

@Injectable()
export class InvitationMailService {
  assertConfigured() {
    assertMailConfigured('Email invitations');
  }

  async send(email: string, projectName: string, token: string) {
    this.assertConfigured();
    try {
      await sendMail(
        email,
        `Invitation to ${projectName.replace(/[\r\n]/g, ' ')}`,
        `You have been invited to join ${projectName}.\n\nReview your invitation and suggested skills:\n${webLink('/invite', token)}\n\nThis invitation expires in 7 days. If you did not expect it, ignore this email.`,
      );
    } catch {
      throw new ServiceUnavailableException(
        'The invitation email could not be sent. Check SMTP settings and try again.',
      );
    }
  }
}
