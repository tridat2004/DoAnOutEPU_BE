import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateUserSkillDto } from './dto/create-user-skill.dto';
import { UpdateUserSkillDto } from './dto/update-user-skill.dto';
import { TalentService } from '../talent/talent.service';
import { successResponse } from '../../common/response';
@Controller('users/:userId/skills')
export class AiAssignmentController {
  constructor(private readonly talent: TalentService) {}
  @Get() async get(
    @Param('userId', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return successResponse({
      message: 'Skills loaded',
      data: await this.talent.readableSkills(id, user),
    });
  }
  @Post() async create(
    @Param('userId', ParseUUIDPipe) id: string,
    @Body() dto: CreateUserSkillDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return successResponse({
      message: 'Skill added',
      data: await this.talent.legacyWrite(id, user, 'create', dto),
    });
  }
  @Patch(':skillId') async update(
    @Param('userId', ParseUUIDPipe) id: string,
    @Param('skillId', ParseUUIDPipe) skillId: string,
    @Body() dto: UpdateUserSkillDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return successResponse({
      message: 'Skill updated',
      data: await this.talent.legacyWrite(id, user, 'update', dto, skillId),
    });
  }
  @Delete(':skillId') async remove(
    @Param('userId', ParseUUIDPipe) id: string,
    @Param('skillId', ParseUUIDPipe) skillId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return successResponse({
      message: 'Skill removed',
      data: await this.talent.legacyWrite(id, user, 'delete', {}, skillId),
    });
  }
}
