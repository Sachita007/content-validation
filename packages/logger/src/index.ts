import pino from 'pino';
import type { Logger as PinoLogger } from 'pino';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type LogContext = Record<string, unknown>;

export type Logger = {
  debug(event: string, context?: LogContext): void;
  info(event: string, context?: LogContext): void;
  warn(event: string, context?: LogContext): void;
  error(event: string, context?: LogContext): void;
  child(context: LogContext): Logger;
};

export function createLogger(service: string, minimumLevel: LogLevel = 'info'): Logger {
  const logger = pino({
    base: { service },
    level: minimumLevel,
    messageKey: 'message',
    timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
    formatters: {
      level(label) {
        return { level: label };
      }
    },
    serializers: {
      err: pino.stdSerializers.err,
      error: pino.stdSerializers.err
    }
  });

  return wrapPinoLogger(logger);
}

function wrapPinoLogger(logger: PinoLogger): Logger {
  return {
    debug(event, context = {}) {
      logger.debug({ ...context, event }, event);
    },
    info(event, context = {}) {
      logger.info({ ...context, event }, event);
    },
    warn(event, context = {}) {
      logger.warn({ ...context, event }, event);
    },
    error(event, context = {}) {
      logger.error({ ...context, event }, event);
    },
    child(context) {
      return wrapPinoLogger(logger.child(context));
    }
  };
}
