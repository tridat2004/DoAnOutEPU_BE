import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { AppErrors } from '../../common/exceptions/exception';
import { successResponse } from '../../common/response';
import { assertMailConfigured, sendMail, webLink } from '../../shared/mail/mail';
import { RedisService } from '../../shared/redis/redis.service';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.services';
import { ResetPasswordDto } from './dto/password-reset.dto';

const LINK_MINUTES = 30;
const MAX_EMAILS = 3;
const EMAIL_WINDOW_SECONDS = 15 * 60;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const tokenKey = (tokenHash: string) => `auth:password-reset:${tokenHash}`;

/** Only a hash of the emailed token is stored, and each account has at most one working link. */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly users: UsersService,
    private readonly redis: RedisService,
    private readonly auth: AuthService,
  ) {}

  /** Answers the same way, at the same speed, whether or not the account exists. */
  request(email: string) {
    assertMailConfigured('Password reset emails');
    this.sendLink(email.trim().toLowerCase()).catch((error) =>
      this.logger.error(`Password reset email failed: ${String(error)}`),
    );
    return successResponse({
      message: 'If the email has an account, a password reset link has been sent',
      data: null,
    });
  }

  async sendLink(email: string) {
    const user = await this.users.findByEmail(email);
    if (!user?.isActive) return;
    const sent = await this.redis.incrementWithExpiry(
      `auth:password-reset-count:${user.id}`,
      EMAIL_WINDOW_SECONDS,
    );
    if (sent > MAX_EMAILS) return;

    const token = randomBytes(32).toString('hex');
    await this.auth.revokePasswordReset(user.id);
    await this.redis.set(tokenKey(sha256(token)), user.id, LINK_MINUTES * 60);
    await this.redis.set(
      this.auth.passwordResetKey(user.id),
      tokenKey(sha256(token)),
      LINK_MINUTES * 60,
    );
    await sendMail(user.email, 'Reset your password', {
      heading: 'Reset your password',
      body: [`Hi ${user.fullName}, someone asked to reset the password of your TaskPilot account.`],
      button: { label: 'Choose a new password', url: webLink('/reset-password', token) },
      note: `This link works once and expires in ${LINK_MINUTES} minutes. If you did not ask for it, ignore this email; your password stays the same.`,
    });
  }

  async reset({ token, newPassword }: ResetPasswordDto) {
    // Read and delete in one step, so two requests cannot use the same link.
    const userId = await this.redis.take(tokenKey(sha256(token)));
    const user = userId ? await this.users.findById(userId) : null;
    if (!user?.isActive) throw AppErrors.auth.passwordResetInvalid();
    return this.auth.resetManagedUserPassword(user.id, newPassword);
  }
}
