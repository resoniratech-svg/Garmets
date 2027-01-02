import { SettingsService } from './settings.service';

describe('SettingsService (Unit)', () => {
  it('accepts canonical "steam" section key and preserves unrelated AppSettings when updating styleFields', async () => {
    const store = {
      id: 1,
      customSections: ['custom:button-hole'],
      sectionLabels: { steam: 'Steam Press' },
      hiddenSections: ['khaja'],
      styleFields: [] as string[],
      updatedAt: new Date(),
    };

    const mockPrisma = {
      appSettings: {
        upsert: jest.fn().mockImplementation(async () => ({ ...store })),
        update: jest.fn().mockImplementation(async ({ data }: any) => {
          Object.assign(store, data, { updatedAt: new Date() });
          return { ...store };
        }),
      },
      $transaction: jest.fn().mockImplementation(async (cb: any) => cb(mockPrisma)),
    } as any;

    const service = new SettingsService(mockPrisma);

    const renamed = await service.renameSection('steam', 'Steam Finishing');
    expect(renamed.id).toBe('steam');
    expect(renamed.settings.sectionLabels.steam).toBe('Steam Finishing');

    const cfg = await service.updateStyleFields([
      'Collar',
      '  Cuff ',
      'collar',
      'Pocket',
      '',
    ]);
    expect(cfg.styleFields).toEqual(['Collar', 'Cuff', 'Pocket']);

    const sections = await service.getSections();
    expect(sections.customSections).toEqual(['custom:button-hole']);
    expect(sections.sectionLabels).toEqual({ steam: 'Steam Finishing' });
    expect(sections.hiddenSections).toEqual(['khaja']);
  });
});
