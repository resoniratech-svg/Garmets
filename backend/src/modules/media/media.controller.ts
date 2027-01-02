import {
  ArgumentsHost,
  Body,
  Catch,
  Controller,
  Delete,
  ExceptionFilter,
  Get,
  Param,
  PayloadTooLargeException,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import {
  MAX_UPLOAD_BYTES,
  MediaService,
  UploadedFileInput,
} from './media.service';

@Catch(PayloadTooLargeException)
class MediaFileTooLargeFilter implements ExceptionFilter {
  catch(exception: PayloadTooLargeException, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const body = exception.getResponse();
    if (
      typeof body === 'object' &&
      body !== null &&
      'code' in body &&
      body.code === 'FILE_TOO_LARGE'
    ) {
      res.status(413).json({ statusCode: 413, ...body });
      return;
    }
    res.status(413).json({
      statusCode: 413,
      message: 'Image size exceeds the 5 MB maximum limit',
      code: 'FILE_TOO_LARGE',
    });
  }
}

export function sanitizeContentDispositionFilename(name: string): string {
  const cleaned = name
    .replace(/[\r\n\x00-\x1f\x7f"\\]/g, '')
    .trim();
  return cleaned || 'image';
}

@ApiTags('Media Uploads')
@ApiBearerAuth()
@Controller('uploads')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.EMPLOYEE)
  @UseFilters(MediaFileTooLargeFilter)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_BYTES },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        entityType: { type: 'string' },
        entityId: { type: 'string' },
      },
      required: ['file'],
    },
  })
  @ApiOperation({ summary: 'Upload a JPEG, PNG, or WebP image (max 5 MB)' })
  upload(
    @UploadedFile() file: UploadedFileInput | undefined,
    @CurrentUser() user: AuthenticatedUser,
    @Body('entityType') entityType?: string,
    @Body('entityId') entityId?: string,
  ) {
    return this.mediaService.upload(file, user.id, entityType, entityId);
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.EMPLOYEE)
  @ApiOperation({ summary: 'Retrieve an uploaded media image (authenticated)' })
  async getFile(
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, mimeType, originalName } =
      await this.mediaService.getFile(id);
    const safeFilename = sanitizeContentDispositionFilename(originalName);
    res.set({
      'Content-Type': mimeType,
      'Content-Disposition': `inline; filename="${safeFilename}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=86400',
    });
    return new StreamableFile(stream);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @ApiOperation({ summary: 'Delete an unreferenced media asset' })
  remove(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.mediaService.remove(id, user);
  }
}
