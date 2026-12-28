import { DirectoryQueryDto } from './directory.dto';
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
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { SystemRoles } from '../auth/decorators/system-roles.decorator';
import { SystemRole } from '../auth/constants/system-role.constant';
import { RequireProjectPermissions } from '../auth/decorators/project-permissions.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { successPaginationResponse, successResponse } from '../../common/response';
import { TalentService } from './talent.service';
import { InvitationsService } from './invitations.service';
import {
  AcceptInviteDto,
  CandidateSearchDto,
  InviteDto,
  NewSkillDto,
  SaveProfileDto,
  TokenDto,
} from './talent.dto';
const ok = <T>(data: T) => successResponse({ message: 'Success', data });
@Controller()
export class TalentController {
  constructor(
    private readonly talent: TalentService,
    private readonly invites: InvitationsService,
  ) {}
  @Get('users/directory') async directory(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: DirectoryQueryDto,
  ) {
    const result = await this.talent.directory(user.id, query.keyword, query.page, query.limit);
    return {
      ...successPaginationResponse({
        message: 'People retrieved successfully',
        data: result.items,
        meta: {
          page: result.page,
          limit: query.limit,
          total: result.total,
          totalPages: result.totalPages,
        },
      }),
      scope: result.scope,
    };
  }
  @Get('users/me/profile') async profile(@CurrentUser() user: AuthenticatedUser) {
    return ok(await this.talent.profile(user.id));
  }
  @Patch('users/me/profile') async save(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SaveProfileDto,
  ) {
    return ok(await this.talent.save(user.id, dto, user));
  }
  @Get('skills') async catalog() {
    return ok(await this.talent.catalog());
  }
  // Only admins grow the shared skill catalog; users pick from it.
  @SystemRoles(SystemRole.ADMIN) @Post('skills') async newSkill(@Body() dto: NewSkillDto) {
    return ok(await this.talent.createSkill(dto));
  }
  @RequireProjectPermissions('project.manage_members')
  @Get('projects/:projectId/member-candidates')
  async candidates(
    @Param('projectId', ParseUUIDPipe) id: string,
    @Query() query: CandidateSearchDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return ok(await this.talent.candidates(id, query.keyword ?? '', user));
  }
  @RequireProjectPermissions('project.manage_members')
  @Post('projects/:projectId/invitations')
  async invite(
    @Param('projectId', ParseUUIDPipe) id: string,
    @Body() dto: InviteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return ok(await this.invites.create(id, dto, user));
  }
  @RequireProjectPermissions('project.manage_members')
  @Get('projects/:projectId/invitations')
  async pending(
    @Param('projectId', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return ok(await this.invites.list(id, user));
  }
  @RequireProjectPermissions('project.manage_members')
  @Delete('projects/:projectId/invitations/:invitationId')
  async revoke(
    @Param('projectId', ParseUUIDPipe) id: string,
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return ok(await this.invites.revoke(id, invitationId, user));
  }
  @Public() @Post('invitations/preview') async preview(@Body() dto: TokenDto) {
    return ok(await this.invites.preview(dto.token));
  }
  @Public() @Post('invitations/register') async register(@Body() dto: AcceptInviteDto) {
    return ok(await this.invites.acceptNew(dto));
  }
  @Post('invitations/accept') async accept(
    @Body() dto: TokenDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return ok(await this.invites.acceptExisting(dto.token, user));
  }
}
