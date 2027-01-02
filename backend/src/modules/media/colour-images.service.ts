import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { UpsertColourImageDto } from './dto/colour-images.dto';

const norm = (s: string) => s.trim().toLowerCase();

@Injectable()
export class ColourImagesService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const items = await this.prisma.colourImage.findMany({
      orderBy: [{ colourNormalized: 'asc' }],
    });
    const map: Record<
      string,
      { id: string; colour: string; imageUrl: string; mediaAssetId: string }
    > = {};
    for (const item of items) {
      map[item.colourNormalized] = {
        id: item.id,
        colour: item.colour,
        imageUrl: item.imageUrl,
        mediaAssetId: item.mediaAssetId,
      };
    }
    return { items, map };
  }

  async upsert(dto: UpsertColourImageDto) {
    const colour = dto.colour.trim();
    const colourNormalized = norm(colour);

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${dto.mediaAssetId} FOR UPDATE`;
      const asset = await tx.mediaAsset.findUnique({
        where: { id: dto.mediaAssetId },
        select: { id: true, url: true },
      });
      if (!asset) {
        throw new BadRequestException({
          message: `Media asset "${dto.mediaAssetId}" does not exist`,
          code: 'INVALID_MEDIA_ASSET',
        });
      }

      return tx.colourImage.upsert({
        where: { colourNormalized },
        create: {
          colour,
          colourNormalized,
          mediaAssetId: asset.id,
          imageUrl: asset.url,
        },
        update: {
          colour,
          mediaAssetId: asset.id,
          imageUrl: asset.url,
        },
      });
    });
  }

  async remove(colour: string) {
    const colourNormalized = norm(colour);
    const existing = await this.prisma.colourImage.findUnique({
      where: { colourNormalized },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException({
        message: `Colour image for "${colour}" was not found`,
        code: 'COLOUR_IMAGE_NOT_FOUND',
      });
    }
    await this.prisma.colourImage.delete({ where: { id: existing.id } });
    return { deleted: true, colourNormalized };
  }
}
