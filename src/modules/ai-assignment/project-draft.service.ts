import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  GatewayTimeoutException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { isAxiosError } from 'axios';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { successResponse } from '../../common/response';
import { ProjectDraftDto } from './project-draft.dto';

export interface ProjectDraft {
  objective: string;
  scope: string;
  tasks: { title: string; category: string }[];
}
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max;
export function validateProjectDraft(value: unknown): ProjectDraft {
  if (
    !record(value) ||
    !text(value.objective, 2000) ||
    !text(value.scope, 4000) ||
    !Array.isArray(value.tasks) ||
    value.tasks.length < 1 ||
    value.tasks.length > 20 ||
    !value.tasks.every((task) => record(task) && text(task.title, 255) && text(task.category, 100))
  ) {
    throw new BadGatewayException('The AI service returned an invalid project draft');
  }
  return {
    objective: value.objective.trim(),
    scope: value.scope.trim(),
    tasks: (value.tasks as ProjectDraft['tasks']).map((task) => ({
      title: task.title.trim(),
      category: task.category.trim(),
    })),
  };
}
@Injectable()
export class ProjectDraftService {
  private readonly pending = new Set<string>();
  constructor(private readonly http: HttpService) {}
  async generate(dto: ProjectDraftDto, user: AuthenticatedUser) {
    if (!user?.id || !user.isActive) throw new ForbiddenException('An active account is required');
    if (dto.startDate && dto.endDate && dto.endDate < dto.startDate)
      throw new BadRequestException('End date must not be before start date');
    const base = process.env.AI_AGENT_BASE_URL;
    if (!base) throw new ServiceUnavailableException('The AI service is not configured');
    if (this.pending.has(user.id))
      throw new HttpException('A draft is already being generated. Please wait.', 429);
    this.pending.add(user.id);
    try {
      const response = await firstValueFrom(
        this.http.post(`${base.replace(/\/$/, '')}/api/v1/project-draft`, dto, {
          timeout: 75000,
          maxContentLength: 100000,
        }),
      );
      return successResponse({
        message: 'Project draft generated. Review before creating.',
        data: validateProjectDraft(response.data),
      });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (isAxiosError(error)) {
        if (
          ['ECONNABORTED', 'ETIMEDOUT'].includes(error.code ?? '') ||
          error.response?.status === 504
        )
          throw new GatewayTimeoutException('AI drafting timed out. Please try again.');
        if (error.response?.status === 429)
          throw new HttpException('AI drafting is busy. Please try again later.', 429);
        if (error.response?.status === 503)
          throw new ServiceUnavailableException(
            'AI drafting is unavailable. Please try again later.',
          );
      }
      throw new BadGatewayException('Unable to generate a project draft');
    } finally {
      this.pending.delete(user.id);
    }
  }
}
