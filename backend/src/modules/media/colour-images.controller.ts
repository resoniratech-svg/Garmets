import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { RequireAnyModule, Roles } from '../../auth/decorators/roles.decorator';
import { ColourImagesService } from './colour-images.service';
import { UpsertColourImageDto } from './dto/colour-images.dto';

@ApiTags('Colour Images')
@ApiBearerAuth()
@Controller('colour-images')
export class ColourImagesController {
  constructor(private readonly colourImages: ColourImagesService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.EMPLOYEE)
  @ApiOperation({ summary: 'List all saved colour swatch images' })
  list() {
    return this.colourImages.list();
  }

  @Put()
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @RequireAnyModule('INWARD', 'FABRIC_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Associate or update a colour swatch image with a MediaAsset' })
  upsert(@Body() dto: UpsertColourImageDto) {
    return this.colourImages.upsert(dto);
  }

  @Delete(':colour')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @RequireAnyModule('INWARD', 'FABRIC_MASTER', 'PRODUCTION')
  @ApiOperation({ summary: 'Remove a colour swatch image mapping' })
  remove(@Param('colour') colour: string) {
    return this.colourImages.remove(colour);
  }
}
