import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Request } from 'express';
import { Observable, catchError, from, mergeMap, throwError } from 'rxjs';
import { removeFiles } from '../utils/uploaded-files.util';

/** Files are stored before the request is validated, so a refused request must delete them again. List it before the file interceptor. */
@Injectable()
export class DiscardUploadsOnErrorInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) => {
        const { files } = context.switchToHttp().getRequest<Request>();
        const paths = Array.isArray(files) ? files.map((file) => file.path) : [];
        return from(removeFiles(paths)).pipe(mergeMap(() => throwError(() => error)));
      }),
    );
  }
}
