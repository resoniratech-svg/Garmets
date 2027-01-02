import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CsrfOriginGuard } from './csrf-origin.guard';

describe('CsrfOriginGuard', () => {
  let guard: CsrfOriginGuard;

  const makeContext = (
    headers: Record<string, string>,
    cookies: Record<string, string>,
  ): ExecutionContext =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ headers, cookies }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    const configService = {
      get: jest.fn((key: string, fallback: unknown) => {
        if (key === 'CORS_ORIGIN') return 'http://localhost:5173';
        if (key === 'CSRF_ENABLED') return true;
        return fallback;
      }),
    } as unknown as ConfigService;

    guard = new CsrfOriginGuard(configService);
  });

  it('allows matching Origin and matching double-submit CSRF token', () => {
    const ctx = makeContext(
      { origin: 'http://localhost:5173', 'x-csrf-token': 'abc123token' },
      { garments_csrf: 'abc123token' },
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('rejects disallowed Origin', () => {
    const ctx = makeContext(
      { origin: 'https://evil.example', 'x-csrf-token': 'abc123token' },
      { garments_csrf: 'abc123token' },
    );
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('rejects missing or mismatched X-CSRF-Token', () => {
    const ctx = makeContext(
      { origin: 'http://localhost:5173', 'x-csrf-token': 'wrong' },
      { garments_csrf: 'abc123token' },
    );
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });
});
