import { ForbiddenException } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
export function assertSkillEditor(actor: AuthenticatedUser, targetId: string) {
  if (!actor?.isActive || (actor.id !== targetId && actor.systemRole !== 'ADMIN'))
    throw new ForbiddenException('You can only edit your own skill profile');
}
