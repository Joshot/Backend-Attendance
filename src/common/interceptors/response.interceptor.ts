import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  meta?: Record<string, any>;
}

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, ApiResponse<T>> {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<T>> {
    return next.handle().pipe(
      map((res: any) => {
        if (res && typeof res === 'object' && 'success' in res && 'data' in res) {
          return res;
        }
        if (res && typeof res === 'object' && 'items' in res && 'meta' in res) {
          return {
            success: true,
            message: res.message || 'OK',
            data: res.items,
            meta: res.meta,
          };
        }
        return {
          success: true,
          message: 'OK',
          data: res ?? null,
        };
      }),
    );
  }
}
