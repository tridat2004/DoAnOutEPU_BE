import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { successPaginationResponse, successResponse } from '../../common/response';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SystemRoles } from '../auth/decorators/system-roles.decorator';
import { SystemRole } from '../auth/constants/system-role.constant';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { SkillCatalogService } from './skill-catalog.service';
import { AdminSkillQueryDto, MergeSkillDto, PendingSkillsDto, UpdateSkillDto } from './talent.dto';

const ok = <T>(message: string, data: T) => successResponse({ message, data });

/** Any signed-in user can confirm skills found in their CV; new ones wait for admin review. */
@Controller('skills')
export class SkillCatalogController {
  constructor(private readonly catalog: SkillCatalogService) {}

  @Post('from-import')
  async fromImport(@CurrentUser() user: AuthenticatedUser, @Body() dto: PendingSkillsDto) {
    return ok('Skills ready', {
      skills: await this.catalog.resolveOrCreatePending(user, dto.skills),
    });
  }
}

@Controller('admin/skills')
@SystemRoles(SystemRole.ADMIN)
export class AdminSkillsController {
  constructor(private readonly catalog: SkillCatalogService) {}

  @Get()
  async list(@Query() query: AdminSkillQueryDto) {
    const { page = 1, limit = 20 } = query;
    const { items, total } = await this.catalog.adminList({
      status: query.status ?? 'pending',
      keyword: query.keyword,
      page,
      limit,
    });
    return successPaginationResponse({
      message: 'Skills retrieved',
      data: items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  }

  @Patch(':id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSkillDto) {
    return ok('Skill updated', await this.catalog.update(id, dto));
  }

  @Post(':id/merge')
  async merge(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MergeSkillDto) {
    return ok('Skills merged', await this.catalog.merge(id, dto.targetId));
  }

  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return ok('Skill deleted', await this.catalog.remove(id));
  }
}
