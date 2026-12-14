import { SkillImportService } from './skill-import.service';
import { CapacityModule } from '../capacity/capacity.module';
import { HttpModule } from '@nestjs/axios';
import { SkillImportController } from './skill-import.controller';
import { Module } from '@nestjs/common';
import { TalentService } from './talent.service';
import { TalentController } from './talent.controller';
import { InvitationMailService } from './invitation-mail.service';
import { InvitationsService } from './invitations.service';
@Module({imports:[CapacityModule,HttpModule],controllers:[TalentController,SkillImportController],providers:[TalentService,SkillImportService,InvitationMailService,InvitationsService],exports:[TalentService]})
export class TalentModule {}
