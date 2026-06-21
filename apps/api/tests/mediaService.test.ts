import { describe, expect, it } from 'vitest';
import type { Logger } from '@media/logger';
import type { ObjectStorage } from '@media/storage';
import type { CreateMediaFileInput, MediaFileRecord } from '../src/repositories/mediaRepository';
import { MediaService, type MediaRepositoryPort } from '../src/services/mediaService';
import type { UploadCandidate } from '../src/services/uploadValidation';

const onePixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
  'base64'
);

function createUpload(): UploadCandidate {
  return {
    originalname: 'image.png',
    mimetype: 'image/png',
    size: onePixelPng.byteLength,
    buffer: onePixelPng
  };
}

function createSilentLogger(): Logger {
  const logger: Logger = {
    debug() {},
    info() {},
    warn() {},
    error() {},
    child() {
      return logger;
    }
  };

  return logger;
}

describe('MediaService', () => {
  it('uploads the object before storing media metadata', async () => {
    const uploadedKeys: string[] = [];
    const storage: ObjectStorage = {
      async uploadObject(input) {
        uploadedKeys.push(input.key);
      },
      async deleteObject() {},
      async getSignedReadUrl() {
        return 'https://storage.example/signed-url';
      }
    };
    const repository: MediaRepositoryPort = {
      createMediaFile(input) {
        return Promise.resolve(toMediaFileRecord(input));
      }
    };
    const service = new MediaService(repository, storage, createSilentLogger());

    const response = await service.uploadMedia('user-1', createUpload());

    expect(uploadedKeys).toHaveLength(1);
    expect(uploadedKeys[0]).toMatch(/^media\/user-1\/.+\.png$/);
    expect(response).toMatchObject({
      mediaFileId: 'media-file-1',
      originalFilename: 'image.png',
      mimeType: 'image/png',
      sizeBytes: onePixelPng.byteLength
    });
  });

  it('deletes the uploaded object when metadata persistence fails', async () => {
    const deletedKeys: string[] = [];
    const storage: ObjectStorage = {
      async uploadObject() {},
      async deleteObject(key) {
        deletedKeys.push(key);
      },
      async getSignedReadUrl() {
        return 'https://storage.example/signed-url';
      }
    };
    const repository: MediaRepositoryPort = {
      createMediaFile() {
        return Promise.reject(new Error('database unavailable'));
      }
    };
    const service = new MediaService(repository, storage, createSilentLogger());

    await expect(service.uploadMedia('user-1', createUpload())).rejects.toThrow('database unavailable');
    expect(deletedKeys).toHaveLength(1);
  });
});

function toMediaFileRecord(input: CreateMediaFileInput): MediaFileRecord {
  return {
    id: 'media-file-1',
    userId: input.userId,
    originalFilename: input.originalFilename,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    checksum: input.checksum,
    createdAt: new Date('2026-06-21T00:00:00.000Z')
  };
}
