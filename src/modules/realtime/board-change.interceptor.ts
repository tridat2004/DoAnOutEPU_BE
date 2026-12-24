import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Request } from 'express';
import { Observable, tap } from 'rxjs';
import { BoardGateway } from './board.gateway';

/** Put on routes under `projects/:projectId` whose writes change what a board shows. Reads and failed requests stay silent. */
@Injectable()
export class BoardChangeInterceptor implements NestInterceptor {
  constructor(private readonly boardGateway: BoardGateway) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request<{ projectId: string }>>();
    if (request.method === 'GET') return next.handle();
    return next
      .handle()
      .pipe(tap({ complete: () => this.boardGateway.boardChanged(request.params.projectId) }));
  }
}
