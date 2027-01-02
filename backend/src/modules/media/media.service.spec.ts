import {
  BadRequestException,
  ConflictException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { MAX_UPLOAD_BYTES, MediaService } from './media.service';
import { sanitizeContentDispositionFilename } from './media.controller';
import { MediaStorageProvider } from './storage/media-storage.provider';

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

describe('MediaService', () => {
  let service: MediaService;
  let storageMock: jest.Mocked<MediaStorageProvider>;
  let prismaMock: {
    $transaction: jest.Mock;
    $queryRaw: jest.Mock;
    mediaAsset: {
      create: jest.Mock;
      update: jest.Mock;
      findUnique: jest.Mock;
      delete: jest.Mock;
    };
  };

  beforeEach(() => {
    storageMock = {
      save: jest.fn().mockResolvedValue(undefined),
      getStream: jest.fn(),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    prismaMock = {
      $transaction: jest.fn((cb: (tx: typeof prismaMock) => Promise<unknown>) =>
        cb(prismaMock),
      ),
      $queryRaw: jest.fn().mockResolvedValue([]),
      mediaAsset: {
        create: jest.fn(),
        update: jest.fn(),
        findUnique: jest.fn(),
        delete: jest.fn(),
      },
    };
    service = new MediaService(
      prismaMock as unknown as PrismaService,
      storageMock,
    );
  });

  it('uploads a valid PNG image and returns metadata URL', async () => {
    prismaMock.mediaAsset.create.mockResolvedValue({ id: 'med-1' });
    prismaMock.mediaAsset.update.mockResolvedValue({
      id: 'med-1',
      url: '/api/v1/uploads/med-1',
      originalName: 'swatch.png',
      mimeType: 'image/png',
      sizeBytes: VALID_PNG.length,
      entityType: 'inwardFabric',
      entityId: null,
      createdAt: new Date('2026-12-28T00:00:00Z'),
    });

    const res = await service.upload(
      {
        originalname: 'swatch.png',
        mimetype: 'image/png',
        size: VALID_PNG.length,
        buffer: VALID_PNG,
      },
      'user-1',
      'inwardFabric',
    );

    expect(storageMock.save).toHaveBeenCalledTimes(1);
    expect(res.url).toBe('/api/v1/uploads/med-1');
  });

  it('rejects spoofed/unsupported file types with 400 UNSUPPORTED_FILE_TYPE', async () => {
    await expect(
      service.upload(
        {
          originalname: 'evil.png',
          mimetype: 'image/png',
          size: 16,
          buffer: Buffer.from('MZ-not-a-real-png-binary'),
        },
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(storageMock.save).not.toHaveBeenCalled();
  });

  it('rejects files larger than 5 MB with 413 FILE_TOO_LARGE', async () => {
    await expect(
      service.upload(
        {
          originalname: 'huge.png',
          mimetype: 'image/png',
          size: MAX_UPLOAD_BYTES + 1,
          buffer: VALID_PNG,
        },
        'user-1',
      ),
    ).rejects.toThrow(PayloadTooLargeException);
    expect(storageMock.save).not.toHaveBeenCalled();
  });

  it('blocks deletion when media asset is referenced by an active InwardFabric', async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: 'med-1',
      storageKey: 'abc.png',
      uploadedById: 'user-1',
      inwardFabrics: [{ id: 'fab-1' }],
      fabricMasters: [],
    });

    await expect(
      service.remove('med-1', {
        id: 'user-1',
        username: 'sa',
        fullName: 'SA',
        role: UserRole.SUPER_ADMIN,
        mustChangePassword: false,
        modules: [],
        stages: [],
      }),
    ).rejects.toThrow(ConflictException);
    expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prismaMock.mediaAsset.delete).not.toHaveBeenCalled();
  });

  it('blocks deletion when media asset is referenced by any FabricMaster (active or inactive)', async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: 'med-fm',
      storageKey: 'fm.png',
      uploadedById: 'user-1',
      inwardFabrics: [],
      fabricMasters: [{ id: 'fm-1' }],
    });

    await expect(
      service.remove('med-fm', {
        id: 'user-1',
        username: 'sa',
        fullName: 'SA',
        role: UserRole.SUPER_ADMIN,
        mustChangePassword: false,
        modules: [],
        stages: [],
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'MEDIA_IN_USE' }),
    });
    expect(prismaMock.mediaAsset.delete).not.toHaveBeenCalled();
  });

  it('sanitizes CR/LF, quotes, and control characters from Content-Disposition filenames', () => {
    expect(sanitizeContentDispositionFilename('swatch\r\nSet-Cookie: evil=1".png')).toBe(
      'swatchSet-Cookie: evil=1.png',
    );
    expect(sanitizeContentDispositionFilename('\r\n\t"\\')).toBe('image');
  });

  it('strips CR/LF control characters from originalName during upload', async () => {
    prismaMock.mediaAsset.create.mockResolvedValue({ id: 'med-2' });
    prismaMock.mediaAsset.update.mockImplementation(async ({ data }) => ({
      id: 'med-2',
      url: data.url,
      originalName: 'clean.png',
      mimeType: 'image/png',
      sizeBytes: VALID_PNG.length,
      entityType: null,
      entityId: null,
      createdAt: new Date('2026-12-28T00:00:00Z'),
    }));

    await service.upload(
      {
        originalname: 'clean\r\n.png',
        mimetype: 'image/png',
        size: VALID_PNG.length,
        buffer: VALID_PNG,
      },
      'user-1',
    );

    expect(prismaMock.mediaAsset.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          originalName: 'clean.png',
        }),
      }),
    );
  });
});
