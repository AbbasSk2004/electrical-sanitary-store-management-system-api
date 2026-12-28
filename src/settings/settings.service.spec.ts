import { SettingsService } from './settings.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { ImageStorageService } from '../uploads/image-storage.service';

it('falls back to a customized shop name when only the base key exists', async () => {
  const prisma = {
    setting: {
      findMany: jest.fn().mockResolvedValue([{ key: 'store.name', value: 'Original shop' }]),
    },
  };
  const settings = new SettingsService(
    prisma as unknown as PrismaService,
    {} as ImageStorageService,
  );
  const result = await settings.getAdminSettings();
  expect(result.storeName).toBe('Original shop');
  expect(result.storeNameAr).toBe('');
});
