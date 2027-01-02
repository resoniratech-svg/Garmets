import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequireModules, Roles } from '../../auth/decorators/roles.decorator';
import { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { CuttingsService } from './cuttings.service';
import {
  CreateCuttingDto,
  CreateCuttingNoteDto,
  CuttingFormDto,
  SendBackCuttingDto,
  UpdateCuttingDto,
  UpdateCuttingNoteDto,
} from './dto/cutting.dto';
import { BalanceReturnDto } from './dto/e3.dto';

@ApiTags('Production Cuttings')
@ApiBearerAuth()
@Controller('productions/:id')
export class CuttingsController {
  constructor(private readonly cuttingsService: CuttingsService) {}

  @Get('cutting-summary')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @RequireModules('PRODUCTION')
  @ApiOperation({ summary: 'Get cutting summary totals for a Production V2 order' })
  getCuttingSummary(@Param('id') id: string) {
    return this.cuttingsService.getCuttingSummary(id);
  }

  @Post('end-bits-cutting')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @RequireModules('PRODUCTION')
  @ApiOperation({ summary: 'Create an end-bits cutting from leftover fabric (requires openCuttings === 0)' })
  createEndBitsCutting(@Param('id') id: string) {
    return this.cuttingsService.createEndBitsCutting(id);
  }

  @Post('balance-return')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @RequireModules('PRODUCTION')
  @ApiOperation({ summary: 'Return leftover end-bits fabric back to stock as Inward(balanceReturn) + StockMovement(PRODUCTION_RETURN)' })
  returnEndBitsToStock(
    @Param('id') id: string,
    @Body() dto: BalanceReturnDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cuttingsService.returnEndBitsToStock(id, dto, user.id);
  }

  @Get('cuttings')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.EMPLOYEE)
  @ApiOperation({ summary: 'List all cuttings (C1..Cn) of a Production V2 order' })
  listCuttings(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cuttingsService.listCuttings(id, user);
  }

  @Get('cuttings/:cuttingId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.EMPLOYEE)
  @ApiOperation({ summary: 'Get a single cutting with lay marking, form, and notes' })
  getCutting(
    @Param('id') id: string,
    @Param('cuttingId') cuttingId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cuttingsService.getCutting(id, cuttingId, user);
  }

  @Post('cuttings')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @RequireModules('PRODUCTION')
  @ApiOperation({ summary: 'Add a new cutting (C_n) to an open Production V2 order' })
  @ApiResponse({ status: 201, description: 'Cutting created' })
  addCutting(@Param('id') id: string, @Body() dto: CreateCuttingDto) {
    return this.cuttingsService.addCutting(id, dto);
  }

  @Patch('cuttings/:cuttingId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @RequireModules('PRODUCTION')
  @ApiOperation({ summary: 'Update cutting details/lay marking while notSent or sent' })
  updateCutting(
    @Param('id') id: string,
    @Param('cuttingId') cuttingId: string,
    @Body() dto: UpdateCuttingDto,
  ) {
    return this.cuttingsService.updateCutting(id, cuttingId, dto);
  }

  @Delete('cuttings/:cuttingId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @RequireModules('PRODUCTION')
  @ApiOperation({ summary: 'Delete a cutting while status is notSent' })
  deleteCutting(
    @Param('id') id: string,
    @Param('cuttingId') cuttingId: string,
  ) {
    return this.cuttingsService.deleteCutting(id, cuttingId);
  }

  @Post('cuttings/:cuttingId/send')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @RequireModules('PRODUCTION')
  @ApiOperation({ summary: 'Send cutting to cutting master (notSent -> sent)' })
  sendCutting(
    @Param('id') id: string,
    @Param('cuttingId') cuttingId: string,
  ) {
    return this.cuttingsService.sendCutting(id, cuttingId);
  }

  @Post('cuttings/:cuttingId/recall')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @RequireModules('PRODUCTION')
  @ApiOperation({ summary: 'Recall a sent cutting back to notSent before receipt' })
  recallCutting(
    @Param('id') id: string,
    @Param('cuttingId') cuttingId: string,
  ) {
    return this.cuttingsService.recallCutting(id, cuttingId);
  }

  @Post('cuttings/:cuttingId/receive')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.EMPLOYEE)
  @ApiOperation({ summary: 'Mark cutting as received by cutting master (sent -> received)' })
  receiveCutting(
    @Param('id') id: string,
    @Param('cuttingId') cuttingId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cuttingsService.receiveCutting(id, cuttingId, user);
  }

  @Patch('cuttings/:cuttingId/form')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.EMPLOYEE)
  @ApiOperation({ summary: 'Save cutting form draft while received or sentBack' })
  saveCuttingForm(
    @Param('id') id: string,
    @Param('cuttingId') cuttingId: string,
    @Body() dto: CuttingFormDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cuttingsService.saveCuttingForm(id, cuttingId, dto, user);
  }

  @Post('cuttings/:cuttingId/submit')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.EMPLOYEE)
  @ApiOperation({ summary: 'Validate and submit cutting form to owner (received|sentBack -> submitted)' })
  submitCutting(
    @Param('id') id: string,
    @Param('cuttingId') cuttingId: string,
    @Body() dto: CuttingFormDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cuttingsService.submitCutting(id, cuttingId, dto, user);
  }

  @Post('cuttings/:cuttingId/confirm')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @RequireModules('PRODUCTION')
  @ApiOperation({ summary: 'Confirm submitted cutting (submitted -> confirmed)' })
  confirmCutting(
    @Param('id') id: string,
    @Param('cuttingId') cuttingId: string,
  ) {
    return this.cuttingsService.confirmCutting(id, cuttingId);
  }

  @Post('cuttings/:cuttingId/send-back')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @RequireModules('PRODUCTION')
  @ApiOperation({ summary: 'Send submitted cutting back with note (submitted -> sentBack)' })
  sendBackCutting(
    @Param('id') id: string,
    @Param('cuttingId') cuttingId: string,
    @Body() dto: SendBackCuttingDto,
  ) {
    return this.cuttingsService.sendBackCutting(id, cuttingId, dto);
  }

  @Get('cuttings/:cuttingId/notes')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.EMPLOYEE)
  @ApiOperation({ summary: 'List cutting notes' })
  listNotes(
    @Param('id') id: string,
    @Param('cuttingId') cuttingId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cuttingsService.listNotes(id, cuttingId, user);
  }

  @Post('cuttings/:cuttingId/notes')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.EMPLOYEE)
  @ApiOperation({ summary: 'Create a cutting note' })
  addNote(
    @Param('id') id: string,
    @Param('cuttingId') cuttingId: string,
    @Body() dto: CreateCuttingNoteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cuttingsService.addNote(id, cuttingId, dto, user);
  }

  @Patch('cuttings/:cuttingId/notes/:noteId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.EMPLOYEE)
  @ApiOperation({ summary: 'Update an existing cutting note' })
  updateNote(
    @Param('id') id: string,
    @Param('cuttingId') cuttingId: string,
    @Param('noteId') noteId: string,
    @Body() dto: UpdateCuttingNoteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.cuttingsService.updateNote(id, cuttingId, noteId, dto, user);
  }
}
