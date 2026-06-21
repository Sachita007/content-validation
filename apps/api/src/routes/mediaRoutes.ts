import { Router } from 'express';
import multer from 'multer';
import { MAX_UPLOAD_BYTES } from '@media/shared';
import type { Logger } from '@media/logger';
import type { ApiConfig } from '../config/env.js';
import { AppError } from '../errors/appError.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { createAuthenticateMiddleware } from '../middleware/authenticate.js';
import type { MediaService } from '../services/mediaService.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1
  }
});

export function createMediaRouter(mediaService: MediaService, config: ApiConfig, logger: Logger): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(config);

  router.post(
    '/upload',
    authenticate,
    upload.single('file'),
    asyncHandler(async (request, response) => {
      if (!request.user) {
        throw new AppError(401, 'unauthenticated', 'Authentication is required');
      }

      const uploadResult = await mediaService.uploadMedia(request.user.id, request.file);

      logger.info('media.upload.accepted', {
        userId: request.user.id,
        mediaFileId: uploadResult.mediaFile.mediaFileId,
        jobId: uploadResult.jobId
      });

      response.status(202).json(uploadResult);
    })
  );

  return router;
}
