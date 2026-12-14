import {
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { successResponse } from '../../common/response';
import { RequireProjectPermissions } from '../auth/decorators/project-permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CapacityService } from '../capacity/capacity.service';
import {
  SKILL_IMPORT_MAX_FILE_BYTES,
  SkillImportService,
  SkillSuggestion,
} from './skill-import.service';
import { CvTextDto } from './talent.dto';

const cvFileInterceptor = FileInterceptor('file', {
  storage: memoryStorage(),
  limits: { fileSize: SKILL_IMPORT_MAX_FILE_BYTES, files: 1 },
});

const ok = (skills: SkillSuggestion[]) =>
  successResponse({ message: 'Review these suggestions before saving', data: { skills } });

@Controller()
export class SkillImportController {
  constructor(
    private readonly skillImport: SkillImportService,
    private readonly capacity: CapacityService,
  ) {}

  @Post('users/me/skills/import')
  async ownText(@Body() dto: CvTextDto) {
    return ok(await this.skillImport.fromText(dto.text));
  }

  @Post('users/me/skills/import-file')
  @UseInterceptors(cvFileInterceptor)
  async ownFile(@UploadedFile() file: Express.Multer.File) {
    return ok(await this.skillImport.fromFile(file));
  }

  @RequireProjectPermissions('project.manage_members')
  @Post('projects/:projectId/member-skills/import')
  async memberText(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CvTextDto,
  ) {
    await this.capacity.authorize(projectId, user.id, 'project.manage_members');
    return ok(await this.skillImport.fromText(dto.text));
  }

  @RequireProjectPermissions('project.manage_members')
  @Post('projects/:projectId/member-skills/import-file')
  @UseInterceptors(cvFileInterceptor)
  async memberFile(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    await this.capacity.authorize(projectId, user.id, 'project.manage_members');
    return ok(await this.skillImport.fromFile(file));
  }
}
