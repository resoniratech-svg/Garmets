import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import { Request } from 'express';

export const CSRF_COOKIE_NAME = 'garments_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

@Injectable()
export class CsrfOriginGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();

    const allowedOrigins = this.configService
      .get<string>('CORS_ORIGIN', 'http://localhost:5173')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);

    const requestOrigin = this.extractOrigin(request);
    if (!requestOrigin || !allowedOrigins.includes(requestOrigin)) {
      throw new ForbiddenException('Invalid or missing request origin');
    }

    const csrfEnabled = this.configService.get<boolean>('CSRF_ENABLED', true);
    if (csrfEnabled) {
      const cookieToken =
        typeof request.cookies?.[CSRF_COOKIE_NAME] === 'string'
          ? request.cookies[CSRF_COOKIE_NAME]
          : '';
      const rawHeader = request.headers[CSRF_HEADER_NAME];
      const headerToken = typeof rawHeader === 'string' ? rawHeader : '';

      if (
        !cookieToken ||
        !headerToken ||
        !this.safeEqual(cookieToken, headerToken)
      ) {
        throw new ForbiddenException('Invalid or missing CSRF token');
      }
    }

    return true;
  }

  private extractOrigin(request: Request): string | null {
    const originHeader = request.headers.origin;
    if (typeof originHeader === 'string' && originHeader.trim()) {
      return originHeader.trim();
    }
    const referer = request.headers.referer;
    if (typeof referer === 'string' && referer.trim()) {
      try {
        return new URL(referer).origin;
      } catch {
        return null;
      }
    }
    return null;
  }

  private safeEqual(a: string, b: string): boolean {
    const aBuf = Buffer.from(a, 'utf8');
    const bBuf = Buffer.from(b, 'utf8');
    if (aBuf.length !== bBuf.length) return false;
    return timingSafeEqual(aBuf, bBuf);
  }
}
