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
import { RequireModules, Roles } from '../auth/decorators/roles.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ApiErrorResponseDto } from '../common/dto/api-response.dto';
import {
  CreateEmployeeDto,
  EmployeeQueryDto,
  ResetPasswordDto,
  SetEmployeeStagesDto,
  UpdateEmployeeDto,
} from './dto/users.dto';
import { EmployeesService } from './employees.service';

@ApiTags('Employees')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
@RequireModules('EMPLOYEES')
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Post()
  @ApiOperation({
    summary: 'Create employee profile, login credentials, and stage assignments',
  })
  @ApiCreatedResponse({ description: 'Employee account created' })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateEmployeeDto,
  ) {
    return this.employeesService.create(actor, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List employees within caller authorization scope',
  })
  @ApiOkResponse({ description: 'Paginated employee list' })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  findAll(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: EmployeeQueryDto,
  ) {
    return this.employeesService.findAll(actor, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get employee details (Strict Subset enforced)' })
  @ApiOkResponse({ description: 'Employee detail' })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  findOne(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.employeesService.findOne(actor, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update employee profile or active status' })
  @ApiOkResponse({ description: 'Employee updated' })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEmployeeDto,
  ) {
    return this.employeesService.update(actor, id, dto);
  }

  @Put(':id/stages')
  @ApiOperation({
    summary: 'Replace employee stage assignments within AdminStageScope',
  })
  @ApiOkResponse({ description: 'Employee stages updated' })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  setStages(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetEmployeeStagesDto,
  ) {
    return this.employeesService.setStages(actor, id, dto);
  }

  @Post(':id/reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reset employee password (forces password change on next login)',
  })
  @ApiOkResponse({ description: 'Employee password reset' })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  resetPassword(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResetPasswordDto,
  ) {
    return this.employeesService.resetPassword(actor, id, dto);
  }
}
