import { ForbiddenException } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { SystemRole } from '../auth/constants/system-role.constant';
export function assertSkillEditor(actor: AuthenticatedUser, targetId: string) {
  if (!actor?.isActive || (actor.id !== targetId && actor.systemRole !== SystemRole.ADMIN))
    throw new ForbiddenException('You can only edit your own skill profile');
}
