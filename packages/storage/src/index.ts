import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export type ObjectStorageConfig = {
  endpoint?: string | undefined;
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

export type ObjectStorage = {
  uploadObject(input: UploadObjectInput): Promise<void>;
  deleteObject(key: string): Promise<void>;
  getSignedReadUrl(key: string): Promise<string>;
};

export function createS3ObjectStorage(config: ObjectStorageConfig): ObjectStorage {
  const clientConfig: S3ClientConfig = {
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey
    }
  };

  if (config.endpoint) {
    clientConfig.endpoint = config.endpoint;
  }

  const client = new S3Client(clientConfig);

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

    getSignedReadUrl(key) {
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: config.bucket,
          Key: key
        }),
        { expiresIn: config.signedUrlTtlSeconds }
      );
    }
  };
}
