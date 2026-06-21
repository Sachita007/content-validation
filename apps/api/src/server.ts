import express from 'express';

const app = express();
const port = Number(process.env.API_PORT ?? 4000);

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok' });
});

app.listen(port, () => {
  console.log(`API service listening on port ${port}`);
});
