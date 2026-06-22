const uuidSchema = { type: 'string', format: 'uuid' } as const;
const dateTimeSchema = { type: 'string', format: 'date-time' } as const;

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'AI Media Processing API',
    version: '0.1.0',
    description:
      'Authenticated image upload and asynchronous AI media-processing API. The API stores uploads privately, queues processing jobs, returns normalized caption/label/safety results, and streams durable job updates.'
  },
  servers: [
    {
      url: '/api',
      description: 'API base path'
    }
  ],
  tags: [
    { name: 'System', description: 'Operational endpoints' },
    { name: 'Auth', description: 'Signup, login, refresh-token rotation, logout, and current-user access' },
    { name: 'Media', description: 'Authenticated image uploads' },
    { name: 'Jobs', description: 'Job tracking, results, source file links, retries, and update streams' }
  ],
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        operationId: 'getHealth',
        summary: 'Check API health',
        responses: {
          '200': {
            description: 'API is responding',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/HealthResponse' }
              }
            }
          }
        }
      }
    },
    '/auth/signup': {
      post: {
        tags: ['Auth'],
        operationId: 'signup',
        summary: 'Create a user account',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/SignupRequest' }
            }
          }
        },
        responses: {
          '201': {
            description: 'Account created and session issued',
            headers: {
              'Set-Cookie': {
                description: 'HttpOnly refresh-token cookie',
                schema: { type: 'string' }
              }
            },
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AuthSession' }
              }
            }
          },
          '400': { $ref: '#/components/responses/ValidationError' },
          '409': { $ref: '#/components/responses/ConflictError' }
        }
      }
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        operationId: 'login',
        summary: 'Log in with email and password',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/LoginRequest' }
            }
          }
        },
        responses: {
          '200': {
            description: 'Session issued',
            headers: {
              'Set-Cookie': {
                description: 'HttpOnly refresh-token cookie',
                schema: { type: 'string' }
              }
            },
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AuthSession' }
              }
            }
          },
          '400': { $ref: '#/components/responses/ValidationError' },
          '401': { $ref: '#/components/responses/UnauthorizedError' }
        }
      }
    },
    '/auth/refresh': {
      post: {
        tags: ['Auth'],
        operationId: 'refreshSession',
        summary: 'Rotate the refresh token and issue a new access token',
        description: 'Requires the HttpOnly refresh-token cookie set by signup or login.',
        responses: {
          '200': {
            description: 'New session issued',
            headers: {
              'Set-Cookie': {
                description: 'Replacement HttpOnly refresh-token cookie',
                schema: { type: 'string' }
              }
            },
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AuthSession' }
              }
            }
          },
          '401': { $ref: '#/components/responses/UnauthorizedError' }
        }
      }
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        operationId: 'logout',
        summary: 'Revoke the current refresh token cookie when present',
        responses: {
          '204': {
            description: 'Logged out or no refresh token was present'
          }
        }
      }
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        operationId: 'getCurrentUser',
        summary: 'Return the authenticated user',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Current user',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CurrentUserResponse' }
              }
            }
          },
          '401': { $ref: '#/components/responses/UnauthorizedError' },
          '404': { $ref: '#/components/responses/NotFoundError' }
        }
      }
    },
    '/media/upload': {
      post: {
        tags: ['Media'],
        operationId: 'uploadMedia',
        summary: 'Upload an image and enqueue processing',
        description: 'Accepts JPG/JPEG, PNG, and WEBP images up to 5MB. The API validates declared MIME type, extension, and file signature before storing bytes.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['file'],
                properties: {
                  file: {
                    type: 'string',
                    format: 'binary',
                    description: 'Image file to process'
                  }
                }
              }
            }
          }
        },
        responses: {
          '202': {
            description: 'Upload stored and job queued',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/MediaUploadResponse' }
              }
            }
          },
          '400': { $ref: '#/components/responses/ValidationError' },
          '401': { $ref: '#/components/responses/UnauthorizedError' },
          '413': { $ref: '#/components/responses/FileTooLargeError' },
          '503': { $ref: '#/components/responses/QueueUnavailableError' }
        }
      }
    },
    '/jobs': {
      get: {
        tags: ['Jobs'],
        operationId: 'listJobs',
        summary: 'List jobs owned by the authenticated user',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'limit',
            in: 'query',
            required: false,
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 }
          }
        ],
        responses: {
          '200': {
            description: 'Owned jobs',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/JobListResponse' }
              }
            }
          },
          '400': { $ref: '#/components/responses/ValidationError' },
          '401': { $ref: '#/components/responses/UnauthorizedError' }
        }
      }
    },
    '/jobs/{jobId}': {
      get: {
        tags: ['Jobs'],
        operationId: 'getJobDetail',
        summary: 'Get one owned job with result when available',
        security: [{ bearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/JobId' }],
        responses: {
          '200': {
            description: 'Job detail',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/JobDetailResponse' }
              }
            }
          },
          '400': { $ref: '#/components/responses/ValidationError' },
          '401': { $ref: '#/components/responses/UnauthorizedError' },
          '404': { $ref: '#/components/responses/NotFoundError' }
        }
      }
    },
    '/jobs/{jobId}/result': {
      get: {
        tags: ['Jobs'],
        operationId: 'getJobResult',
        summary: 'Get the normalized processing result for one owned job',
        security: [{ bearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/JobId' }],
        responses: {
          '200': {
            description: 'Job result',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/JobResultResponse' }
              }
            }
          },
          '400': { $ref: '#/components/responses/ValidationError' },
          '401': { $ref: '#/components/responses/UnauthorizedError' },
          '404': { $ref: '#/components/responses/NotFoundError' }
        }
      }
    },
    '/jobs/{jobId}/file': {
      get: {
        tags: ['Jobs'],
        operationId: 'getJobFile',
        summary: 'Get a short-lived signed source-image URL for one owned job',
        security: [{ bearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/JobId' }],
        responses: {
          '200': {
            description: 'Signed source file URL',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/JobFileResponse' }
              }
            }
          },
          '400': { $ref: '#/components/responses/ValidationError' },
          '401': { $ref: '#/components/responses/UnauthorizedError' },
          '404': { $ref: '#/components/responses/NotFoundError' }
        }
      }
    },
    '/jobs/{jobId}/retry': {
      post: {
        tags: ['Jobs'],
        operationId: 'retryJob',
        summary: 'Retry a failed owned job',
        description: 'Only failed jobs can be retried. A successful retry resets the job and enqueues a fresh BullMQ processing job.',
        security: [{ bearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/JobId' }],
        responses: {
          '202': {
            description: 'Retry queued',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/RetryJobResponse' }
              }
            }
          },
          '400': { $ref: '#/components/responses/ValidationError' },
          '401': { $ref: '#/components/responses/UnauthorizedError' },
          '404': { $ref: '#/components/responses/NotFoundError' },
          '409': { $ref: '#/components/responses/ConflictError' },
          '503': { $ref: '#/components/responses/QueueUnavailableError' }
        }
      }
    },
    '/jobs/{jobId}/events': {
      get: {
        tags: ['Jobs'],
        operationId: 'streamJobUpdates',
        summary: 'Stream durable updates for one owned job',
        description: 'Server-Sent Events stream. The stream emits a `retry` prelude and initial `job.updated` event, suppresses duplicate snapshots, sends `: keep-alive` comments, and closes when the job reaches `completed` or `failed`.',
        security: [{ bearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/JobId' }],
        responses: {
          '200': {
            description: 'SSE stream of job.updated and job.error events',
            content: {
              'text/event-stream': {
                schema: { type: 'string' },
                examples: {
                  updated: {
                    summary: 'Job update event',
                    value: 'event: job.updated\ndata: {"job":{"id":"22222222-2222-4222-8222-222222222222","status":"processing"}}\n\n'
                  },
                  heartbeat: {
                    summary: 'Heartbeat comment',
                    value: ': keep-alive\n\n'
                  }
                }
              }
            }
          },
          '400': { $ref: '#/components/responses/ValidationError' },
          '401': { $ref: '#/components/responses/UnauthorizedError' },
          '404': { $ref: '#/components/responses/NotFoundError' }
        }
      }
    }
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT'
      }
    },
    parameters: {
      JobId: {
        name: 'jobId',
        in: 'path',
        required: true,
        schema: uuidSchema
      }
    },
    responses: {
      ValidationError: {
        description: 'Request validation failed',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' }
          }
        }
      },
      UnauthorizedError: {
        description: 'Authentication failed or is required',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' }
          }
        }
      },
      NotFoundError: {
        description: 'Requested resource was not found or is not owned by the authenticated user',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' }
          }
        }
      },
      ConflictError: {
        description: 'Request conflicts with current resource state',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' }
          }
        }
      },
      FileTooLargeError: {
        description: 'Upload exceeds the 5MB image limit',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' }
          }
        }
      },
      QueueUnavailableError: {
        description: 'Processing queue could not accept the job',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' }
          }
        }
      }
    },
    schemas: {
      HealthResponse: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['ok'] }
        }
      },
      SignupRequest: {
        type: 'object',
        required: ['name', 'email', 'password'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 120 },
          email: { type: 'string', format: 'email', maxLength: 255 },
          password: { type: 'string', minLength: 8, maxLength: 256, format: 'password' }
        }
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', maxLength: 255 },
          password: { type: 'string', minLength: 1, maxLength: 256, format: 'password' }
        }
      },
      AuthSession: {
        type: 'object',
        required: ['accessToken', 'user'],
        properties: {
          accessToken: { type: 'string', description: 'Short-lived JWT access token' },
          user: { $ref: '#/components/schemas/User' }
        }
      },
      CurrentUserResponse: {
        type: 'object',
        required: ['user'],
        properties: {
          user: { $ref: '#/components/schemas/User' }
        }
      },
      User: {
        type: 'object',
        required: ['id', 'name', 'email'],
        properties: {
          id: uuidSchema,
          name: { type: 'string' },
          email: { type: 'string', format: 'email' }
        }
      },
      MediaUploadResponse: {
        type: 'object',
        required: ['jobId', 'status', 'mediaFile'],
        properties: {
          jobId: uuidSchema,
          status: { $ref: '#/components/schemas/JobStatus' },
          mediaFile: { $ref: '#/components/schemas/UploadedMedia' }
        }
      },
      UploadedMedia: {
        type: 'object',
        required: ['mediaFileId', 'originalFilename', 'mimeType', 'sizeBytes', 'checksum', 'createdAt'],
        properties: {
          mediaFileId: uuidSchema,
          originalFilename: { type: 'string' },
          mimeType: { $ref: '#/components/schemas/AllowedImageMimeType' },
          sizeBytes: { type: 'integer', minimum: 1, maximum: 5242880 },
          checksum: { type: 'string', description: 'SHA-256 checksum of uploaded bytes' },
          createdAt: dateTimeSchema
        }
      },
      StoredMediaFile: {
        type: 'object',
        required: ['mediaFileId', 'originalFilename', 'mimeType', 'sizeBytes', 'checksum', 'createdAt'],
        properties: {
          mediaFileId: uuidSchema,
          originalFilename: { type: 'string' },
          mimeType: { $ref: '#/components/schemas/AllowedImageMimeType' },
          sizeBytes: { type: 'integer', minimum: 1, maximum: 5242880 },
          checksum: { type: 'string', nullable: true, description: 'SHA-256 checksum when available' },
          createdAt: dateTimeSchema
        }
      },
      JobListResponse: {
        type: 'object',
        required: ['jobs'],
        properties: {
          jobs: {
            type: 'array',
            items: { $ref: '#/components/schemas/JobSummary' }
          }
        }
      },
      JobDetailResponse: {
        type: 'object',
        required: ['job'],
        properties: {
          job: { $ref: '#/components/schemas/JobDetail' }
        }
      },
      JobResultResponse: {
        type: 'object',
        required: ['result'],
        properties: {
          result: { $ref: '#/components/schemas/JobResult' }
        }
      },
      JobFileResponse: {
        type: 'object',
        required: ['file'],
        properties: {
          file: { $ref: '#/components/schemas/JobFile' }
        }
      },
      JobFile: {
        type: 'object',
        required: ['url', 'mediaFile'],
        properties: {
          url: { type: 'string', format: 'uri', description: 'Short-lived signed source-image URL' },
          mediaFile: { $ref: '#/components/schemas/StoredMediaFile' }
        }
      },
      RetryJobResponse: {
        type: 'object',
        required: ['jobId', 'status'],
        properties: {
          jobId: uuidSchema,
          status: { $ref: '#/components/schemas/JobStatus' }
        }
      },
      JobSummary: {
        type: 'object',
        required: ['id', 'status', 'originalFilename', 'mimeType', 'sizeBytes', 'flagged', 'createdAt', 'updatedAt'],
        properties: {
          id: uuidSchema,
          status: { $ref: '#/components/schemas/JobStatus' },
          originalFilename: { type: 'string' },
          mimeType: { $ref: '#/components/schemas/AllowedImageMimeType' },
          sizeBytes: { type: 'integer', minimum: 1 },
          flagged: { type: 'boolean' },
          createdAt: dateTimeSchema,
          updatedAt: dateTimeSchema
        }
      },
      JobDetail: {
        allOf: [
          { $ref: '#/components/schemas/JobSummary' },
          {
            type: 'object',
            required: ['result', 'lastErrorCode', 'lastErrorMessage', 'attemptCount'],
            properties: {
              result: { nullable: true, allOf: [{ $ref: '#/components/schemas/JobResult' }] },
              lastErrorCode: { type: 'string', nullable: true },
              lastErrorMessage: { type: 'string', nullable: true },
              attemptCount: { type: 'integer', minimum: 0 }
            }
          }
        ]
      },
      JobResult: {
        type: 'object',
        required: ['jobId', 'caption', 'labels', 'safety', 'flagged', 'flaggedCategories'],
        properties: {
          jobId: uuidSchema,
          caption: { type: 'string', nullable: true },
          labels: {
            type: 'array',
            items: { $ref: '#/components/schemas/LabelResult' }
          },
          safety: { nullable: true, allOf: [{ $ref: '#/components/schemas/SafetyResult' }] },
          flagged: { type: 'boolean' },
          flaggedCategories: {
            type: 'array',
            items: { $ref: '#/components/schemas/SafetyCategory' }
          }
        }
      },
      LabelResult: {
        type: 'object',
        required: ['name', 'score'],
        properties: {
          name: { type: 'string' },
          score: { type: 'number', nullable: true, minimum: 0, maximum: 1 }
        }
      },
      SafetyResult: {
        type: 'object',
        required: ['adult', 'spoof', 'medical', 'violence', 'racy'],
        properties: {
          adult: { $ref: '#/components/schemas/SafetyLikelihood' },
          spoof: { $ref: '#/components/schemas/SafetyLikelihood' },
          medical: { $ref: '#/components/schemas/SafetyLikelihood' },
          violence: { $ref: '#/components/schemas/SafetyLikelihood' },
          racy: { $ref: '#/components/schemas/SafetyLikelihood' }
        }
      },
      JobStatus: {
        type: 'string',
        enum: ['pending', 'queued', 'processing', 'completed', 'failed']
      },
      AllowedImageMimeType: {
        type: 'string',
        enum: ['image/jpeg', 'image/png', 'image/webp']
      },
      SafetyLikelihood: {
        type: 'string',
        enum: ['UNKNOWN', 'VERY_UNLIKELY', 'UNLIKELY', 'POSSIBLE', 'LIKELY', 'VERY_LIKELY']
      },
      SafetyCategory: {
        type: 'string',
        enum: ['adult', 'spoof', 'medical', 'violence', 'racy']
      },
      ErrorResponse: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
              details: {
                type: 'array',
                items: { type: 'object', additionalProperties: true }
              }
            }
          }
        }
      }
    }
  }
} as const;
