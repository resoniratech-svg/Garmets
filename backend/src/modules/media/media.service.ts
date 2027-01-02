import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { AuthenticatedUser } from '../../auth/interfaces/authenticated-user.interface';
import { PrismaService } from '../../prisma/prisma.service';
import {
  MEDIA_STORAGE_PROVIDER,
  MediaStorageProvider,
} from './storage/media-storage.provider';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export interface UploadedFileInput {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function matchesImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(MEDIA_STORAGE_PROVIDER)
    private readonly storage: MediaStorageProvider,
  ) {}

  async upload(
    file: UploadedFileInput | undefined,
    userId: string,
    entityType?: string,
    entityId?: string,
  ) {
    if (!file || !file.buffer) {
      throw new BadRequestException({
        message: 'Image file is required',
        code: 'FILE_REQUIRED',
      });
    }
    if (file.size > MAX_UPLOAD_BYTES || file.buffer.length > MAX_UPLOAD_BYTES) {
      throw new PayloadTooLargeException({
        message: 'Image size exceeds the 5 MB maximum limit',
        code: 'FILE_TOO_LARGE',
      });
    }
    const ext = MIME_TO_EXT[file.mimetype];
    if (!ext || !matchesImageMagicBytes(file.buffer, file.mimetype)) {
      throw new BadRequestException({
        message: 'Only JPEG, PNG, and WebP images are supported',
        code: 'UNSUPPORTED_FILE_TYPE',
      });
    }

    const storageKey = `${randomUUID()}.${ext}`;
    await this.storage.save(storageKey, file.buffer);

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const asset = await tx.mediaAsset.create({
          data: {
            storageKey,
            url: '',
            originalName: file.originalname
              .replace(/[\r\n\x00-\x1f\x7f]/g, '')
              .slice(0, 255) || 'image',
            mimeType: file.mimetype,
            sizeBytes: file.size,
            entityType: entityType?.trim() || null,
            entityId: entityId?.trim() || null,
            uploadedById: userId,
          },
        });
        return tx.mediaAsset.update({
          where: { id: asset.id },
          data: { url: `/api/v1/uploads/${asset.id}` },
        });
      });

      return {
        id: created.id,
        url: created.url,
        originalName: created.originalName,
        mimeType: created.mimeType,
        sizeBytes: created.sizeBytes,
        entityType: created.entityType,
        entityId: created.entityId,
        createdAt: created.createdAt,
      };
    } catch (error) {
      await this.storage.delete(storageKey).catch(() => undefined);
      throw error;
    }
  }

  async getFile(
    id: string,
  ): Promise<{ stream: Readable; mimeType: string; originalName: string }> {
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id } });
    if (!asset) {
      throw new NotFoundException({
        message: `Media asset "${id}" was not found`,
        code: 'MEDIA_NOT_FOUND',
      });
    }
    try {
      const stream = await this.storage.getStream(asset.storageKey);
      return {
        stream,
        mimeType: asset.mimeType,
        originalName: asset.originalName,
      };
    } catch {
      throw new NotFoundException({
        message: `Media file for "${id}" is unavailable`,
        code: 'MEDIA_NOT_FOUND',
      });
    }
  }

  async remove(id: string, actor: AuthenticatedUser) {
    const asset = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${id} FOR UPDATE`;

      const found = await tx.mediaAsset.findUnique({
        where: { id },
        include: {
          inwardFabrics: {
            where: { isActive: true, inward: { status: 'ACTIVE' } },
            select: { id: true },
            take: 1,
          },
          fabricMasters: {
            select: { id: true },
            take: 1,
          },
          colourImages: {
            select: { id: true },
            take: 1,
          },
          purchaseOrderItems: {
            select: { id: true },
            take: 1,
          },
        },
      });
      if (!found) {
        throw new NotFoundException({
          message: `Media asset "${id}" was not found`,
          code: 'MEDIA_NOT_FOUND',
        });
      }
      if (
        actor.role !== UserRole.SUPER_ADMIN &&
        found.uploadedById !== actor.id
      ) {
        throw new ForbiddenException({
          message: 'Only Super Admin or the uploader can delete this media asset',
          code: 'FORBIDDEN',
        });
      }
      if (
        found.inwardFabrics.length > 0 ||
        found.fabricMasters.length > 0 ||
        found.colourImages.length > 0 ||
        found.purchaseOrderItems.length > 0
      ) {
        throw new ConflictException({
          message:
            'Cannot delete media asset referenced by an inward, fabric master, colour image, or purchase order item',
          code: 'MEDIA_IN_USE',
        });
      }

      await tx.mediaAsset.delete({ where: { id: found.id } });
      return found;
    });

    await this.storage.delete(asset.storageKey);
    return { deleted: true, id: asset.id };
  }
}
