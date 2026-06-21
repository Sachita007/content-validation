import { extname } from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import {
  MAX_UPLOAD_BYTES,
  type AllowedImageMimeType,
  isAllowedImageMimeType
} from '@media/shared';
import { AppError } from '../errors/appError.js';

export type UploadCandidate = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

export type ValidatedUpload = {
  originalFilename: string;
  mimeType: AllowedImageMimeType;
  extension: 'jpg' | 'png' | 'webp';
  sizeBytes: number;
  buffer: Buffer;
};

const MIME_BY_EXTENSION: Record<string, AllowedImageMimeType> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp'
};

const STORAGE_EXTENSION_BY_MIME: Record<AllowedImageMimeType, ValidatedUpload['extension']> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};

export async function validateImageUpload(file: UploadCandidate | undefined): Promise<ValidatedUpload> {
  if (!file) {
    throw new AppError(400, 'missing_file', 'Image file is required');
  }

  if (file.size <= 0) {
    throw new AppError(400, 'empty_file', 'Image file is empty');
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    throw new AppError(413, 'file_too_large', 'Image file must be 5MB or smaller');
  }

  if (!isAllowedImageMimeType(file.mimetype)) {
    throw new AppError(400, 'unsupported_file_type', 'Only JPG, PNG, and WEBP images are supported');
  }

  const extension = extname(file.originalname).slice(1).toLowerCase();
  const expectedMimeType = MIME_BY_EXTENSION[extension];

  if (!expectedMimeType) {
    throw new AppError(400, 'unsupported_file_extension', 'Only JPG, PNG, and WEBP extensions are supported');
  }

  if (expectedMimeType !== file.mimetype) {
    throw new AppError(400, 'file_type_mismatch', 'File extension does not match the declared MIME type');
  }

  const detectedType = await fileTypeFromBuffer(file.buffer);

  if (!detectedType || !isAllowedImageMimeType(detectedType.mime)) {
    throw new AppError(400, 'invalid_image_signature', 'File content is not a supported image');
  }

  if (detectedType.mime !== file.mimetype) {
    throw new AppError(400, 'file_signature_mismatch', 'File content does not match the declared MIME type');
  }

  return {
    originalFilename: file.originalname,
    mimeType: detectedType.mime,
    extension: STORAGE_EXTENSION_BY_MIME[detectedType.mime],
    sizeBytes: file.size,
    buffer: file.buffer
  };
}
