import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CapacityService } from '../capacity/capacity.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
﻿import { BadGatewayException, BadRequestException, Body, Controller, GatewayTimeoutException, HttpException, Post, ServiceUnavailableException, Param, ParseUUIDPipe, UploadedFile, UseInterceptors } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { isAxiosError } from 'axios';
import { CvTextDto } from './talent.dto';
import { TalentService } from './talent.service';
import { successResponse } from '../../common/response';
@Controller()
export class SkillImportController {
  constructor(private readonly http:HttpService,private readonly talent:TalentService,private readonly capacity:CapacityService) {}
  @Post('users/me/skills/import') async extract(@Body() dto:CvTextDto) { return this.request({text:dto.text}); }
  @Post('projects/:projectId/member-skills/import') async memberText(@Param('projectId',ParseUUIDPipe) projectId:string,@CurrentUser() user:AuthenticatedUser,@Body() dto:CvTextDto) {
    await this.capacity.authorize(projectId,user.id,'project.manage_members'); return this.request({text:dto.text});
  }
  @Post('projects/:projectId/member-skills/import-file')
  @UseInterceptors(FileInterceptor('file',{storage:memoryStorage(),limits:{fileSize:5*1024*1024,files:1}}))
  async memberFile(@Param('projectId',ParseUUIDPipe) projectId:string,@CurrentUser() user:AuthenticatedUser,@UploadedFile() file:Express.Multer.File) {
    await this.capacity.authorize(projectId,user.id,'project.manage_members'); return this.file(file);
  }
  @Post('users/me/skills/import-file')
  @UseInterceptors(FileInterceptor('file',{storage:memoryStorage(),limits:{fileSize:5*1024*1024,files:1}}))
  async ownFile(@UploadedFile() file:Express.Multer.File) { return this.file(file); }
  private file(file:Express.Multer.File) {
    if(!file || !/\.(pdf|docx|txt)$/i.test(file.originalname))throw new BadRequestException('Choose a PDF, DOCX or TXT file up to 5 MB.');
    return this.request({filename:file.originalname,content:file.buffer.toString('base64')},true);
  }
  private async request(payload:{text:string}|{filename:string;content:string},file=false) {
    if(!process.env.AI_AGENT_BASE_URL) throw new ServiceUnavailableException('AI skill import is not configured');
    const catalog=await this.talent.catalog();
    try {
      const response=await firstValueFrom(this.http.post(`${process.env.AI_AGENT_BASE_URL.replace(/\/$/,'')}/api/v1/skills-extract${file?'-file':''}`,{...payload,catalog:catalog.slice(0,1000).map(({id,name,aliases})=>({id,name,aliases}))},{timeout:75000,maxContentLength:30000}));
      const skills=response.data?.skills;
      if(!Array.isArray(skills)||skills.length>30||!skills.every(s=>typeof s==='object'&&s!==null&&catalog.some(c=>c.id===s.skillId)&&Number.isInteger(s.level)&&s.level>=1&&s.level<=5)||new Set(skills.map(s=>s.skillId)).size!==skills.length) throw new BadGatewayException('Invalid skill suggestions');
      return successResponse({message:'Review these suggestions before saving your profile',data:{skills:skills.map(s=>({skillId:s.skillId,level:s.level}))}});
    } catch(error) {
      if(isAxiosError(error) && [413,422].includes(error.response?.status ?? 0)) throw new BadRequestException(typeof error.response?.data?.detail==='string'?error.response.data.detail:'Unable to read this CV. Paste the text instead.');
      if(error instanceof HttpException) throw error;
      if(isAxiosError(error) && (error.code==='ECONNABORTED'||error.response?.status===504)) throw new GatewayTimeoutException('Skill import timed out');
      if(isAxiosError(error) && error.response?.status===429) throw new HttpException('AI skill import is busy. Try again later.',429);
      throw new ServiceUnavailableException('AI skill import is unavailable. You can add skills manually.');
    }
  }
}

