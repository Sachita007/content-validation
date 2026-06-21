import { createLogger } from '@media/logger';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';

const config = loadConfig();
const logger = createLogger('api', config.LOG_LEVEL);
const app = createApp(config, logger);

app.listen(config.API_PORT, () => {
  logger.info('api.started', { port: config.API_PORT });
});
