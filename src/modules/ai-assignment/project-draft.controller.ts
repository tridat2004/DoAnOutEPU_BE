import { AiLimited } from '../../common/guards/rate-limit.guard';
import { Body, Controller, Post } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ProjectDraftDto } from './project-draft.dto';
import { ProjectDraftService } from './project-draft.service';

// Global authentication guard applies; a new project has no project membership yet.
@Controller('projects/ai')
export class ProjectDraftController {
  constructor(private readonly drafts: ProjectDraftService) {}
  @AiLimited()
  @Post('draft')
  generate(@Body() dto: ProjectDraftDto, @CurrentUser() user: AuthenticatedUser) {
    return this.drafts.generate(dto, user);
  }
}
