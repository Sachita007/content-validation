import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
  type S3ClientConfig
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export type ObjectStorageConfig = {
  endpoint?: string | undefined;
  publicEndpoint?: string | undefined;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  signedUrlTtlSeconds: number;
};

export type UploadObjectInput = {
  key: string;
  body: Uint8Array;
  contentType: string;
  contentLength: number;
};

export type ObjectStorageErrorKind = 'permanent' | 'transient';

export type ObjectStorageErrorCode =
  | 'storage_access_denied'
  | 'storage_download_failed'
  | 'storage_empty_body'
  | 'storage_object_not_found'
  | 'storage_request_rejected'
  | 'storage_unsupported_body';

export class ObjectStorageError extends Error {
  constructor(
    message: string,
    readonly kind: ObjectStorageErrorKind,
    readonly code: ObjectStorageErrorCode,
    readonly cause?: unknown
  ) {
    super(message);
    this.name = 'ObjectStorageError';
  }
}

export class PermanentObjectStorageError extends ObjectStorageError {
  constructor(message: string, code: ObjectStorageErrorCode, cause?: unknown) {
    super(message, 'permanent', code, cause);
    this.name = 'PermanentObjectStorageError';
  }
}

export class TransientObjectStorageError extends ObjectStorageError {
  constructor(message: string, code: ObjectStorageErrorCode, cause?: unknown) {
    super(message, 'transient', code, cause);
    this.name = 'TransientObjectStorageError';
  }
}

export function isObjectStorageError(error: unknown): error is ObjectStorageError {
  return error instanceof ObjectStorageError;
}

export type ObjectStorage = {
  uploadObject(input: UploadObjectInput): Promise<void>;
  deleteObject(key: string): Promise<void>;
  getSignedReadUrl(key: string): Promise<string>;
  getObjectBytes(key: string): Promise<Uint8Array>;
};

export function createS3ObjectStorage(config: ObjectStorageConfig): ObjectStorage {
  const client = new S3Client(toS3ClientConfig(config, config.endpoint));
  const signingClient = config.publicEndpoint && config.publicEndpoint !== config.endpoint
    ? new S3Client(toS3ClientConfig(config, config.publicEndpoint))
    : client;
  return {
    async uploadObject(input) {
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: input.key,
          Body: input.body,
          ContentType: input.contentType,
          ContentLength: input.contentLength
        })
      );
    },

    async deleteObject(key) {
      await client.send(
        new DeleteObjectCommand({
          Bucket: config.bucket,
          Key: key
        })
      );
    },

    async getObjectBytes(key) {
      try {
        const response = await client.send(
          new GetObjectCommand({
            Bucket: config.bucket,
            Key: key
          })
        );

        if (!response.Body) {
          throw new PermanentObjectStorageError(
            `S3 object body was empty for key "${key}"`,
            'storage_empty_body',
            response
          );
        }

        return await readBodyBytes(response.Body);
      } catch (error) {
        throw toObjectStorageError(key, error);
      }
    },

    getSignedReadUrl(key) {
      return getSignedUrl(
        signingClient,
        new GetObjectCommand({
          Bucket: config.bucket,
          Key: key
        }),
        { expiresIn: config.signedUrlTtlSeconds }
      );
    }
  };
}

function toS3ClientConfig(config: ObjectStorageConfig, endpoint: string | undefined): S3ClientConfig {
  const clientConfig: S3ClientConfig = {
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey
    }
  };

  if (endpoint) {
    clientConfig.endpoint = endpoint;
  }

  return clientConfig;
}

type ByteChunk = Uint8Array | ArrayBuffer | ArrayBufferView;

type ByteStreamBody = {
  transformToByteArray?: () => Promise<Uint8Array>;
  arrayBuffer?: () => Promise<ArrayBuffer>;
  getReader?: () => ReadableStreamDefaultReader<Uint8Array>;
  [Symbol.asyncIterator]?: () => AsyncIterator<ByteChunk>;
};

async function readBodyBytes(body: ByteStreamBody): Promise<Uint8Array> {
  if (body.arrayBuffer) {
    return new Uint8Array(await body.arrayBuffer());
  }

  if (body.getReader) {
    return readWebStreamBytes(body.getReader());
  }

  const createIterator = body[Symbol.asyncIterator];
  if (createIterator) {
    return readAsyncIterableBytes({
      [Symbol.asyncIterator]: () => createIterator.call(body)
    });
  }

  if (body.transformToByteArray) {
    return body.transformToByteArray();
  }

  throw new PermanentObjectStorageError('Unsupported S3 object body type', 'storage_unsupported_body');
}

function toObjectStorageError(key: string, error: unknown): ObjectStorageError {
  if (isObjectStorageError(error)) {
    return error;
  }

  if (error instanceof S3ServiceException) {
    const statusCode = error.$metadata.httpStatusCode;
    if (statusCode === 404 || error.name === 'NoSuchKey' || error.name === 'NotFound') {
      return new PermanentObjectStorageError(
        `S3 object was not found for key "${key}"`,
        'storage_object_not_found',
        error
      );
    }

    if (statusCode === 401 || statusCode === 403) {
      return new PermanentObjectStorageError(
        `S3 access was denied for key "${key}"`,
        'storage_access_denied',
        error
      );
    }

    if (statusCode !== undefined && statusCode >= 400 && statusCode < 500 && !isRetryableHttpStatus(statusCode)) {
      return new PermanentObjectStorageError(
        `S3 request was rejected for key "${key}" with HTTP ${statusCode}`,
        'storage_request_rejected',
        error
      );
    }
  }

  return new TransientObjectStorageError(
    `S3 object download failed for key "${key}"`,
    'storage_download_failed',
    error
  );
}

function isRetryableHttpStatus(statusCode: number): boolean {
  return statusCode === 408 || statusCode === 409 || statusCode === 425 || statusCode === 429 || statusCode >= 500;
}

async function readWebStreamBytes(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let byteLength = 0;

  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) {
        break;
      }

      const chunk = result.value;
      chunks.push(chunk);
      byteLength += chunk.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  return concatenateChunks(chunks, byteLength);
}

async function readAsyncIterableBytes(body: AsyncIterable<ByteChunk>): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let byteLength = 0;

  for await (const chunk of body) {
    const bytes = toUint8Array(chunk);
    chunks.push(bytes);
    byteLength += bytes.byteLength;
  }

  return concatenateChunks(chunks, byteLength);
}

function toUint8Array(chunk: ByteChunk): Uint8Array {
  if (chunk instanceof Uint8Array) {
    return chunk;
  }

  if (chunk instanceof ArrayBuffer) {
    return new Uint8Array(chunk);
  }

  return new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
}

function concatenateChunks(chunks: Uint8Array[], byteLength: number): Uint8Array {
  if (chunks.length === 1) {
    return chunks[0] ?? new Uint8Array();
  }

  const bytes = new Uint8Array(byteLength);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return bytes;
}
