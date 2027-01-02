import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Request, Response } from 'express';
import { ApiErrorResponseDto } from '../common/dto/api-response.dto';
import { AuthService } from './auth.service';
import { AllowPendingPasswordChange } from './decorators/allow-pending-password-change.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { Roles } from './decorators/roles.decorator';
import { ChangePasswordDto, LoginDto } from './dto/auth-request.dto';
import {
  AuthUserDto,
  ChangePasswordResponseDto,
  LoginResponseDto,
  LogoutResponseDto,
  PermissionsCatalogDto,
  RefreshResponseDto,
} from './dto/auth-response.dto';
import { CsrfOriginGuard } from './guards/csrf-origin.guard';
import { AuthenticatedUser } from './interfaces/authenticated-user.interface';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Sign in with username and password',
    description:
      'Returns a short-lived Bearer access token and sets HttpOnly refresh + CSRF cookies.',
  })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResponseDto> {
    return this.authService.login(dto, request, response);
  }

  @Public()
  @UseGuards(CsrfOriginGuard)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('garments_rt')
  @ApiOperation({
    summary: 'Rotate refresh token and issue a fresh access token',
    description:
      'Requires HttpOnly garments_rt cookie, allowed Origin/Referer, and X-CSRF-Token header.',
  })
  @ApiOkResponse({ type: RefreshResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<RefreshResponseDto> {
    return this.authService.refresh(request, response);
  }

  @Public()
  @UseGuards(CsrfOriginGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('garments_rt')
  @ApiOperation({
    summary: 'Log out and revoke refresh token family',
    description:
      'Works even if the Bearer access token is expired. Requires Origin/Referer and X-CSRF-Token verification.',
  })
  @ApiOkResponse({ type: LogoutResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LogoutResponseDto> {
    return this.authService.logout(request, response);
  }

  @AllowPendingPasswordChange()
  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get authenticated user profile and live permissions',
  })
  @ApiOkResponse({ type: AuthUserDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  me(@CurrentUser() user: AuthenticatedUser): AuthUserDto {
    return user;
  }

  @AllowPendingPasswordChange()
  @Patch('change-password')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Change current user password and clear mustChangePassword',
  })
  @ApiOkResponse({ type: ChangePasswordResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Req() request: Request,
  ): Promise<ChangePasswordResponseDto> {
    return this.authService.changePassword(user, dto, request);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @Get('permissions-catalog')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get active module and stage catalogs scoped to the caller',
  })
  @ApiOkResponse({ type: PermissionsCatalogDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  permissionsCatalog(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PermissionsCatalogDto> {
    return this.authService.getPermissionsCatalog(user);
  }
}
