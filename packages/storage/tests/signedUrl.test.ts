import { describe, expect, it } from 'vitest';
import { createS3ObjectStorage } from '../src/index';

describe('S3 signed read URLs', () => {
  it('uses the browser-reachable endpoint when one is configured', async () => {
    const storage = createS3ObjectStorage({
      endpoint: 'http://minio:9000',
      publicEndpoint: 'http://localhost:9000',
      region: 'us-east-1',
      bucket: 'media-uploads',
      accessKeyId: 'minioadmin',
      secretAccessKey: 'minioadmin',
      forcePathStyle: true,
      signedUrlTtlSeconds: 300
    });

    const signedUrl = await storage.getSignedReadUrl('media/user/image.png');
    const url = new URL(signedUrl);

    expect(url.origin).toBe('http://localhost:9000');
    expect(url.pathname).toBe('/media-uploads/media/user/image.png');
    expect(url.searchParams.get('X-Amz-Signature')).toBeTruthy();
  });
});
