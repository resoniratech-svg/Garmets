import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CsrfOriginGuard } from './guards/csrf-origin.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { MustChangePasswordGuard } from './guards/must-change-password.guard';
import { RbacGuard } from './guards/rbac.guard';
import { PermissionPolicyService } from './services/permission-policy.service';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({}),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    PermissionPolicyService,
    JwtAuthGuard,
    MustChangePasswordGuard,
    RbacGuard,
    CsrfOriginGuard,
  ],
  exports: [
    AuthService,
    PermissionPolicyService,
    JwtAuthGuard,
    MustChangePasswordGuard,
    RbacGuard,
    CsrfOriginGuard,
  ],
})
export class AuthModule {}
