import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const BUILTIN_SECTION_LABELS: Record<string, string> = {
  cutting: 'Cutting',
  stitching: 'Stitching',
  printing: 'Printing',
  embroidery: 'Embroidery',
  washing: 'Washing',
  checking: 'Checking',
  steam: 'Steam Iron',
  packing: 'Packing',
  dispatch: 'Dispatch',
  khaja: 'Khaja',
};

const BUILTIN_IDS = new Set<string>([
  ...Object.keys(BUILTIN_SECTION_LABELS),
  'CUTTING',
  'STITCHING',
  'PRINTING',
  'EMBROIDERY',
  'WASHING',
  'CHECKING',
  'STEAM_IRON',
  'PACKING',
  'DISPATCH',
]);

const isCustomSection = (id: string) => id.startsWith('custom:');

function makeCustomSectionId(label: string): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `custom:${slug || 'section'}`;
}

function customSectionLabel(id: string): string {
  if (!isCustomSection(id)) return BUILTIN_SECTION_LABELS[id] ?? id;
  return id
    .slice('custom:'.length)
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSections() {
    const row = await this.ensureRow(this.prisma);
    return this.serialize(row);
  }

  async getProductConfig() {
    const row = await this.ensureRow(this.prisma);
    return {
      styleFields: this.asStringArray(row.styleFields),
      updatedAt: row.updatedAt,
    };
  }

  async updateStyleFields(rawFields: string[]) {
    const seen = new Set<string>();
    const cleaned: string[] = [];
    for (const raw of rawFields) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        cleaned.push(trimmed);
      }
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.ensureRow(tx);
      return tx.appSettings.update({
        where: { id: 1 },
        data: { styleFields: cleaned },
      });
    });
    return {
      styleFields: this.asStringArray(updated.styleFields),
      updatedAt: updated.updatedAt,
    };
  }

  async addCustomSection(rawLabel: string) {
    const label = rawLabel.trim().replace(/\s+/g, ' ');
    if (!label) {
      throw new BadRequestException({
        message: 'Section label is required',
        code: 'SECTION_LABEL_REQUIRED',
      });
    }
    const lower = label.toLowerCase();

    return this.prisma.$transaction(async (tx) => {
      const row = await this.ensureRow(tx);
      const customSections = this.asStringArray(row.customSections);
      const sectionLabels = this.asRecord(row.sectionLabels);
      const hiddenSections = this.asStringArray(row.hiddenSections);

      // Check if hidden built-in matches
      const hiddenMatch = hiddenSections.find(
        (id) => (BUILTIN_SECTION_LABELS[id] ?? id).toLowerCase() === lower,
      );
      if (hiddenMatch) {
        const nextHidden = hiddenSections.filter((x) => x !== hiddenMatch);
        const updated = await tx.appSettings.update({
          where: { id: 1 },
          data: { hiddenSections: nextHidden },
        });
        return { id: hiddenMatch, created: true, settings: this.serialize(updated) };
      }

      // Check built-in match
      for (const [id, defaultLabel] of Object.entries(BUILTIN_SECTION_LABELS)) {
        const effective = (sectionLabels[id] ?? defaultLabel).toLowerCase();
        if (effective === lower && !hiddenSections.includes(id)) {
          return { id, created: false, settings: this.serialize(row) };
        }
      }

      // Check existing custom match
      const existingCustom = customSections.find((id) => {
        const effective = (sectionLabels[id] ?? customSectionLabel(id)).toLowerCase();
        return effective === lower;
      });
      if (existingCustom) {
        return { id: existingCustom, created: false, settings: this.serialize(row) };
      }

      const newId = makeCustomSectionId(label);
      const nextCustom = customSections.includes(newId)
        ? customSections
        : [...customSections, newId];
      const nextLabels = { ...sectionLabels, [newId]: label };

      const updated = await tx.appSettings.update({
        where: { id: 1 },
        data: {
          customSections: nextCustom,
          sectionLabels: nextLabels,
        },
      });
      return { id: newId, created: true, settings: this.serialize(updated) };
    });
  }

  async renameSection(oldId: string, rawLabel: string) {
    const label = rawLabel.trim().replace(/\s+/g, ' ');
    if (!label) {
      throw new BadRequestException({
        message: 'Section label is required',
        code: 'SECTION_LABEL_REQUIRED',
      });
    }
    const lower = label.toLowerCase();

    return this.prisma.$transaction(async (tx) => {
      const row = await this.ensureRow(tx);
      const customSections = this.asStringArray(row.customSections);
      const sectionLabels = this.asRecord(row.sectionLabels);
      const hiddenSections = this.asStringArray(row.hiddenSections);

      const isKnownBuiltin = BUILTIN_IDS.has(oldId);
      const isKnownCustom = isCustomSection(oldId) && customSections.includes(oldId);
      if (!isKnownBuiltin && !isKnownCustom) {
        throw new NotFoundException({
          message: `Section "${oldId}" was not found`,
          code: 'SECTION_NOT_FOUND',
        });
      }

      // Check clash with any other visible built-in or custom section
      for (const [id, defaultLabel] of Object.entries(BUILTIN_SECTION_LABELS)) {
        if (id === oldId || hiddenSections.includes(id)) continue;
        if ((sectionLabels[id] ?? defaultLabel).toLowerCase() === lower) {
          throw new ConflictException({
            message: `Section "${label}" already exists`,
            code: 'DUPLICATE_SECTION',
          });
        }
      }
      for (const id of customSections) {
        if (id === oldId) continue;
        if ((sectionLabels[id] ?? customSectionLabel(id)).toLowerCase() === lower) {
          throw new ConflictException({
            message: `Section "${label}" already exists`,
            code: 'DUPLICATE_SECTION',
          });
        }
      }

      if (isKnownBuiltin) {
        const nextLabels = { ...sectionLabels, [oldId]: label };
        const updated = await tx.appSettings.update({
          where: { id: 1 },
          data: { sectionLabels: nextLabels },
        });
        return { id: oldId, settings: this.serialize(updated) };
      }

      const newId = makeCustomSectionId(label);
      const nextCustom = Array.from(
        new Set(customSections.map((x) => (x === oldId ? newId : x))),
      );
      const nextLabels = { ...sectionLabels };
      delete nextLabels[oldId];
      nextLabels[newId] = label;

      const updated = await tx.appSettings.update({
        where: { id: 1 },
        data: {
          customSections: nextCustom,
          sectionLabels: nextLabels,
        },
      });
      return { id: newId, settings: this.serialize(updated) };
    });
  }

  async deleteSection(id: string) {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.ensureRow(tx);
      const customSections = this.asStringArray(row.customSections);
      const sectionLabels = this.asRecord(row.sectionLabels);
      const hiddenSections = this.asStringArray(row.hiddenSections);

      if (isCustomSection(id)) {
        if (!customSections.includes(id)) {
          throw new NotFoundException({
            message: `Custom section "${id}" was not found`,
            code: 'SECTION_NOT_FOUND',
          });
        }
        const nextCustom = customSections.filter((x) => x !== id);
        const nextLabels = { ...sectionLabels };
        delete nextLabels[id];
        const updated = await tx.appSettings.update({
          where: { id: 1 },
          data: {
            customSections: nextCustom,
            sectionLabels: nextLabels,
          },
        });
        return this.serialize(updated);
      }

      if (!BUILTIN_IDS.has(id)) {
        throw new NotFoundException({
          message: `Section "${id}" was not found`,
          code: 'SECTION_NOT_FOUND',
        });
      }

      const nextHidden = hiddenSections.includes(id)
        ? hiddenSections
        : [...hiddenSections, id];
      const updated = await tx.appSettings.update({
        where: { id: 1 },
        data: { hiddenSections: nextHidden },
      });
      return this.serialize(updated);
    });
  }

  private async ensureRow(db: Prisma.TransactionClient | PrismaService) {
    return db.appSettings.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        customSections: [],
        sectionLabels: {},
        hiddenSections: [],
        styleFields: [],
      },
      update: {},
    });
  }

  private asStringArray(value: Prisma.JsonValue): string[] {
    return Array.isArray(value)
      ? value.filter((x): x is string => typeof x === 'string')
      : [];
  }

  private asRecord(value: Prisma.JsonValue): Record<string, string> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  }

  private serialize(row: {
    customSections: Prisma.JsonValue;
    sectionLabels: Prisma.JsonValue;
    hiddenSections: Prisma.JsonValue;
    updatedAt: Date;
  }) {
    return {
      customSections: this.asStringArray(row.customSections),
      sectionLabels: this.asRecord(row.sectionLabels),
      hiddenSections: this.asStringArray(row.hiddenSections),
      updatedAt: row.updatedAt,
    };
  }
}
