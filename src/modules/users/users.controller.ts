import { Controller, Get, Query } from '@nestjs/common';
import { UsersService } from './users.service';
import { ListUsersDto } from './dto/list-users.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { SystemRole } from '../auth/constants/system-role.constant';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  findAll(@Query() query: ListUsersDto, @CurrentUser() user: AuthenticatedUser) {
    return this.usersService.findAll(query, user.systemRole === SystemRole.ADMIN);
  }
}
