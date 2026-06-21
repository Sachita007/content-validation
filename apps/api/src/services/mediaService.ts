import { createHash, randomUUID } from 'node:crypto';
import type { Logger } from '@media/logger';
import type { ObjectStorage } from '@media/storage';
import { AppError } from '../errors/appError.js';
import type { CreateMediaFileInput, MediaFileRecord } from '../repositories/mediaRepository.js';
import { validateImageUpload, type UploadCandidate } from './uploadValidation.js';

export type UploadedMediaResponse = {
  mediaFileId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
  createdAt: string;
};

export type MediaRepositoryPort = {
  createMediaFile(input: CreateMediaFileInput): Promise<MediaFileRecord>;
};

export class MediaService {
  constructor(
    private readonly repository: MediaRepositoryPort,
    private readonly storage: ObjectStorage,
    private readonly logger: Logger
  ) {}

  async uploadMedia(userId: string, file: UploadCandidate | undefined): Promise<UploadedMediaResponse> {
    const validated = await validateImageUpload(file);
    const checksum = createHash('sha256').update(validated.buffer).digest('hex');
    const storageKey = `media/${userId}/${randomUUID()}.${validated.extension}`;

    await this.storage.uploadObject({
      key: storageKey,
      body: validated.buffer,
      contentType: validated.mimeType,
      contentLength: validated.sizeBytes
    });

    try {
      const mediaFile = await this.repository.createMediaFile({
        userId,
        originalFilename: validated.originalFilename,
        storageKey,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
        checksum
      });

      this.logger.info('media.upload.succeeded', {
        userId,
        mediaFileId: mediaFile.id,
        mimeType: mediaFile.mimeType,
        sizeBytes: mediaFile.sizeBytes
      });

      return toUploadResponse(mediaFile, checksum);
    } catch (error) {
      await this.deleteStoredObject(storageKey, userId);
      throw error;
    }
  }

  private async deleteStoredObject(storageKey: string, userId: string): Promise<void> {
    try {
      await this.storage.deleteObject(storageKey);
    } catch (error) {
      this.logger.error('media.upload_orphan_cleanup_failed', {
        userId,
        storageKey,
        err: error
      });

      throw new AppError(500, 'media_metadata_failed', 'Upload metadata could not be saved');
    }
  }
}

function toUploadResponse(mediaFile: MediaFileRecord, checksum: string): UploadedMediaResponse {
  return {
    mediaFileId: mediaFile.id,
    originalFilename: mediaFile.originalFilename,
    mimeType: mediaFile.mimeType,
    sizeBytes: mediaFile.sizeBytes,
    checksum,
    createdAt: mediaFile.createdAt.toISOString()
  };
}
