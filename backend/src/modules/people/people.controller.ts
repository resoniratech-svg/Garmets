import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { RequireAnyModule, Roles } from '../../auth/decorators/roles.decorator';
import {
  CreatePersonDto,
  PeopleListQueryDto,
  UpdatePersonDto,
} from './dto/people.dto';
import { PeopleService } from './people.service';

@ApiTags('People')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
@Controller('people')
export class PeopleController {
  constructor(private readonly peopleService: PeopleService) {}

  @Get()
  @RequireAnyModule('JOB_WORKERS', 'PRODUCTION')
  @ApiOperation({ summary: 'List production people with search, section, type, and active filters' })
  listPeople(@Query() query: PeopleListQueryDto) {
    return this.peopleService.listPeople(query);
  }

  @Get(':id')
  @RequireAnyModule('JOB_WORKERS', 'PRODUCTION')
  @ApiOperation({ summary: 'Get a single production person by ID' })
  getPerson(@Param('id') id: string) {
    return this.peopleService.getPerson(id);
  }

  @Post()
  @RequireAnyModule('JOB_WORKERS', 'PRODUCTION')
  @ApiOperation({ summary: 'Create a production person (inhouse or outside)' })
  createPerson(@Body() dto: CreatePersonDto) {
    return this.peopleService.createPerson(dto);
  }

  @Patch(':id')
  @RequireAnyModule('JOB_WORKERS', 'PRODUCTION')
  @ApiOperation({ summary: 'Update a production person' })
  updatePerson(@Param('id') id: string, @Body() dto: UpdatePersonDto) {
    return this.peopleService.updatePerson(id, dto);
  }

  @Delete(':id')
  @RequireAnyModule('JOB_WORKERS', 'PRODUCTION')
  @ApiOperation({ summary: 'Soft-deactivate a production person (active = false)' })
  deletePerson(@Param('id') id: string) {
    return this.peopleService.deletePerson(id);
  }
}
