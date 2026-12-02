import {Body,Controller,Get,Param,ParseUUIDPipe,Post} from '@nestjs/common';
import {CurrentUser} from '../auth/decorators/current-user.decorator';
import {AuthenticatedUser} from '../auth/interfaces/authenticated-user.interface';
import {successResponse} from '../../common/response';
import {CapacityService} from './capacity.service';
import {CapacityPreviewDto} from './capacity.dto';
@Controller('projects/:projectId')
export class CapacityController {
 constructor(private readonly service:CapacityService){}
 @Get('member-suggestions') async suggestions(@Param('projectId',ParseUUIDPipe)p:string,@CurrentUser()u:AuthenticatedUser){
  return successResponse({message:'Suggested members',data:await this.service.memberSuggestions(p,u.id)});
 }
 @Get('capacity-summary') async summary(@Param('projectId',ParseUUIDPipe)p:string,@CurrentUser()u:AuthenticatedUser){
  return successResponse({message:'Capacity summary',data:await this.service.summary(p,u.id)});
 }
 @Post('tasks/:taskId/capacity-preview') async preview(@Param('projectId',ParseUUIDPipe)p:string,@Param('taskId',ParseUUIDPipe)t:string,@CurrentUser()u:AuthenticatedUser,@Body()dto:CapacityPreviewDto){
  return successResponse({message:'Capacity estimate',data:await this.service.preview(p,t,u.id,dto)});
 }
}
