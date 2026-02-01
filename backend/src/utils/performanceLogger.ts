// backend/src/utils/performanceLogger.ts

import logger from '../config/logger';

export async function logPerformance<T>(
  operation: string, 
  fn: () => Promise<T>
): Promise<T> {
  const start = Date.now();
  
  return fn()
    .then(result => {
      const duration = Date.now() - start;
      logger.debug(`${operation} completed: ${ duration }ms`);
      return result;
    })
    .catch(error => {
      const duration = Date.now() - start;
      logger.error(`${operation} failed`, { duration, error });
      throw error;
    });
}

