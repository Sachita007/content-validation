import { Router } from 'express';
import { openApiDocument } from '../openapi.js';

export function createDocsRouter(): Router {
  const router = Router();

  router.get('/openapi.json', (_request, response) => {
    response.json(openApiDocument);
  });

  router.get('/docs', (_request, response) => {
    response.type('html').send(renderApiDocsHtml());
  });

  return router;
}

export function renderApiDocsHtml(openApiUrl = '/api/openapi.json'): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>AI Media Processing API Docs</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
    <style>
      body { margin: 0; background: #f6f2ea; }
      .swagger-ui .topbar { display: none; }
    </style>
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js" crossorigin></script>
    <script>
      window.addEventListener('load', () => {
        SwaggerUIBundle({
          url: ${JSON.stringify(openApiUrl)},
          dom_id: '#swagger-ui',
          deepLinking: true,
          displayRequestDuration: true,
          presets: [SwaggerUIBundle.presets.apis],
          layout: 'BaseLayout'
        });
      });
    </script>
  </body>
</html>`;
}
