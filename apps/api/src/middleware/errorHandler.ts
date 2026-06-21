import type { ErrorRequestHandler } from 'express';
import multer from 'multer';
import type { Logger } from '@media/logger';
import { ZodError } from 'zod';
import { isAppError } from '../errors/appError.js';

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error, request, response, _next) => {
    if (isAppError(error)) {
      const context = {
        method: request.method,
        path: request.path,
        statusCode: error.statusCode,
        errorCode: error.code
      };

      if (error.statusCode >= 500) {
        logger.error('request.failed', { ...context, err: error });
      } else {
        logger.warn('request.failed', context);
      }

      response.status(error.statusCode).json({
        error: {
          code: error.code,
          message: error.message
        }
      });
      return;
    }

    if (error instanceof ZodError) {
      logger.warn('request.validation_failed', {
        method: request.method,
        path: request.path,
        statusCode: 400,
        issueCount: error.issues.length
      });

      response.status(400).json({
        error: {
          code: 'validation_error',
          message: 'Request validation failed',
          details: error.issues
        }
      });
      return;
    }


    if (error instanceof multer.MulterError) {
      const statusCode = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      const errorCode = error.code === 'LIMIT_FILE_SIZE' ? 'file_too_large' : 'multipart_upload_error';

      logger.warn('request.upload_failed', {
        method: request.method,
        path: request.path,
        statusCode,
        errorCode,
        multerCode: error.code
      });

      response.status(statusCode).json({
        error: {
          code: errorCode,
          message: error.code === 'LIMIT_FILE_SIZE' ? 'Image file must be 5MB or smaller' : 'Upload failed'
        }
      });
      return;
    }
    logger.error('request.failed', {
      method: request.method,
      path: request.path,
      statusCode: 500,
      errorCode: 'internal_error',
      err: error
    });

    response.status(500).json({
      error: {
        code: 'internal_error',
        message: 'Unexpected server error'
      }
    });
  };
}
