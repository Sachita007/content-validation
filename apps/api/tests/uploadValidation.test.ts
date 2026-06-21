import { describe, expect, it } from 'vitest';
import { MAX_UPLOAD_BYTES } from '@media/shared';
import { AppError } from '../src/errors/appError';
import { validateImageUpload, type UploadCandidate } from '../src/services/uploadValidation';

const onePixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
  'base64'
);

function createPngUpload(overrides: Partial<UploadCandidate> = {}): UploadCandidate {
  return {
    originalname: 'image.png',
    mimetype: 'image/png',
    size: onePixelPng.byteLength,
    buffer: onePixelPng,
    ...overrides
  };
}

describe('validateImageUpload', () => {
  it('accepts a valid PNG upload', async () => {
    await expect(validateImageUpload(createPngUpload())).resolves.toMatchObject({
      originalFilename: 'image.png',
      mimeType: 'image/png',
      extension: 'png',
      sizeBytes: onePixelPng.byteLength
    });
  });

  it('rejects unsupported file extensions', async () => {
    await expect(validateImageUpload(createPngUpload({ originalname: 'image.gif' }))).rejects.toMatchObject({
      code: 'unsupported_file_extension'
    } satisfies Partial<AppError>);
  });

  it('rejects declared MIME type mismatches', async () => {
    await expect(validateImageUpload(createPngUpload({ mimetype: 'image/jpeg' }))).rejects.toMatchObject({
      code: 'file_type_mismatch'
    } satisfies Partial<AppError>);
  });

  it('rejects files larger than the upload limit', async () => {
    await expect(
      validateImageUpload(
        createPngUpload({
          size: MAX_UPLOAD_BYTES + 1,
          buffer: Buffer.alloc(MAX_UPLOAD_BYTES + 1)
        })
      )
    ).rejects.toMatchObject({
      code: 'file_too_large'
    } satisfies Partial<AppError>);
  });

  it('rejects invalid image signatures', async () => {
    await expect(
      validateImageUpload(
        createPngUpload({
          size: 12,
          buffer: Buffer.from('not an image')
        })
      )
    ).rejects.toMatchObject({
      code: 'invalid_image_signature'
    } satisfies Partial<AppError>);
  });
});
