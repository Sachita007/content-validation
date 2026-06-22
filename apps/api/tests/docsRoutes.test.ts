import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { openApiDocument } from '../src/openapi';
import { createDocsRouter, renderApiDocsHtml } from '../src/routes/docsRoutes';

let server: Server | undefined;

afterEach(async () => {
  if (!server) {
    return;
  }

  const activeServer = server;
  server = undefined;
  await new Promise<void>((resolve, reject) => {
    activeServer.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
});

describe('API documentation routes', () => {
  it('serves the OpenAPI document as JSON', async () => {
    const baseUrl = await startDocsServer();

    const response = await fetch(`${baseUrl}/api/openapi.json`);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(body).toMatchObject({
      openapi: '3.0.3',
      info: { title: 'AI Media Processing API' }
    });
  });

  it('serves Swagger UI pointed at the API OpenAPI document', async () => {
    const baseUrl = await startDocsServer();

    const response = await fetch(`${baseUrl}/api/docs`);
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(html).toContain('SwaggerUIBundle');
    expect(html).toContain('/api/openapi.json');
  });
});

describe('OpenAPI document', () => {
  it('documents all implemented API routes', () => {
    expect(Object.keys(openApiDocument.paths)).toEqual([
      '/health',
      '/auth/signup',
      '/auth/login',
      '/auth/refresh',
      '/auth/logout',
      '/auth/me',
      '/media/upload',
      '/jobs',
      '/jobs/{jobId}',
      '/jobs/{jobId}/result',
      '/jobs/{jobId}/file',
      '/jobs/{jobId}/retry',
      '/jobs/{jobId}/events'
    ]);
  });

  it('documents protected endpoints with bearer auth', () => {
    const documentJson = JSON.stringify(openApiDocument);

    expect(documentJson).toContain('bearerAuth');
    expect(documentJson).toContain('uploadMedia');
    expect(documentJson).toContain('streamJobUpdates');
  });

  it('renders docs HTML without embedding secrets or runtime config', () => {
    const html = renderApiDocsHtml();

    expect(html).toContain('https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js');
    expect(html).not.toContain('HUGGINGFACE_API_TOKEN');
    expect(html).not.toContain('GOOGLE_VISION_API_KEY');
  });

  it('escapes custom OpenAPI URLs before embedding them in script content', () => {
    const html = renderApiDocsHtml('/api/openapi.json?name="quoted"');

    expect(html).toContain('url: "/api/openapi.json?name=\\"quoted\\""');
  });
});

async function startDocsServer(): Promise<string> {
  const app = express();
  app.use('/api', createDocsRouter());

  server = app.listen(0);
  await once(server, 'listening');

  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Docs test server did not bind to a TCP port');
  }

  return `http://127.0.0.1:${(address as AddressInfo).port}`;
}
