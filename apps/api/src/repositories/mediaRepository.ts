import type { PrismaClient } from '@media/database';
import type { AllowedImageMimeType } from '@media/shared';

export type CreateMediaFileInput = {
  userId: string;
  originalFilename: string;
  storageKey: string;
  mimeType: AllowedImageMimeType;
  sizeBytes: number;
  checksum: string;
};

export type MediaFileRecord = {
  id: string;
  userId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string | null;
  createdAt: Date;
};

export class MediaRepository {
  constructor(private readonly db: PrismaClient) {}

  createMediaFile(input: CreateMediaFileInput): Promise<MediaFileRecord> {
    return this.db.mediaFile.create({
      data: input,
      select: {
        id: true,
        userId: true,
        originalFilename: true,
        mimeType: true,
        sizeBytes: true,
        checksum: true,
        createdAt: true
      }
    });
  }
}
