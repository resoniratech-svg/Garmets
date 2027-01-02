import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ApiErrorResponseDto } from '../common/dto/api-response.dto';
import { AdminsService } from './admins.service';
import {
  CreateAdminDto,
  PaginationQueryDto,
  ResetPasswordDto,
  SetAdminPermissionsDto,
  UpdateAdminDto,
} from './dto/users.dto';

@ApiTags('Super Admin – Admins')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN)
@Controller('super-admin/admins')
export class AdminsController {
  constructor(private readonly adminsService: AdminsService) {}

  @Post()
  @ApiOperation({
    summary: 'Create Admin account with explicit modules and AdminStageScope',
  })
  @ApiCreatedResponse({ description: 'Admin account created' })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  create(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateAdminDto) {
    return this.adminsService.create(actor, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List Admin accounts (paginated)' })
  @ApiOkResponse({ description: 'Paginated Admin list' })
  findAll(@Query() query: PaginationQueryDto) {
    return this.adminsService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get Admin account details' })
  @ApiOkResponse({ description: 'Admin account detail' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminsService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update Admin profile or active status' })
  @ApiOkResponse({ description: 'Admin account updated' })
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAdminDto,
  ) {
    return this.adminsService.update(actor, id, dto);
  }

  @Put(':id/permissions')
  @ApiOperation({
    summary: 'Replace Admin module permissions and AdminStageScope',
  })
  @ApiOkResponse({ description: 'Admin permissions updated' })
  setPermissions(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetAdminPermissionsDto,
  ) {
    return this.adminsService.setPermissions(actor, id, dto);
  }

  @Post(':id/reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reset Admin password (forces password change on next login)',
  })
  @ApiOkResponse({ description: 'Admin password reset' })
  resetPassword(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResetPasswordDto,
  ) {
    return this.adminsService.resetPassword(actor, id, dto);
  }
}
