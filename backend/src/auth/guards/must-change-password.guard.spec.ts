import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { MustChangePasswordGuard } from './must-change-password.guard';

describe('MustChangePasswordGuard', () => {
  let guard: MustChangePasswordGuard;
  let reflector: { getAllAndOverride: jest.Mock };

  const makeContext = (user?: { mustChangePassword: boolean }): ExecutionContext =>
    ({
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    guard = new MustChangePasswordGuard(reflector as unknown as Reflector);
  });

  it('allows @Public() routes even when user has mustChangePassword=true', () => {
    reflector.getAllAndOverride.mockReturnValueOnce(true);
    expect(guard.canActivate(makeContext({ mustChangePassword: true }))).toBe(
      true,
    );
  });

  it('allows @AllowPendingPasswordChange() routes when mustChangePassword=true', () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    expect(guard.canActivate(makeContext({ mustChangePassword: true }))).toBe(
      true,
    );
  });

  it('throws 403 PASSWORD_CHANGE_REQUIRED on protected routes when mustChangePassword=true', () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false);
    const ctx = makeContext({
      mustChangePassword: true,
      role: UserRole.EMPLOYEE,
    } as never);
    try {
      guard.canActivate(ctx);
      fail('Expected ForbiddenException');
    } catch (err) {
      expect(err).toBeInstanceOf(ForbiddenException);
      expect((err as ForbiddenException).getResponse()).toMatchObject({
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
    }
  });

  it('allows protected routes when mustChangePassword=false', () => {
    reflector.getAllAndOverride
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false);
    expect(guard.canActivate(makeContext({ mustChangePassword: false }))).toBe(
      true,
    );
  });
});
