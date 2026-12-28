import { SkillImportService } from './skill-import.service';
import { CapacityModule } from '../capacity/capacity.module';
import { AiHttpModule } from '../ai-assignment/ai-http.module';
import { SkillImportController } from './skill-import.controller';
import { SkillCatalogService } from './skill-catalog.service';
import { AdminSkillsController, SkillCatalogController } from './skill-catalog.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { TalentService } from './talent.service';
import { TalentController } from './talent.controller';
import { InvitationMailService } from './invitation-mail.service';
import { InvitationsService } from './invitations.service';
@Module({
  imports: [CapacityModule, AiHttpModule, NotificationsModule],
  controllers: [
    TalentController,
    SkillImportController,
    SkillCatalogController,
    AdminSkillsController,
  ],
  providers: [
    SkillCatalogService,
    TalentService,
    SkillImportService,
    InvitationMailService,
    InvitationsService,
  ],
  exports: [TalentService],
})
export class TalentModule {}
