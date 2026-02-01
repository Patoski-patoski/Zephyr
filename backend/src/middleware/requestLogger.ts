// backend/src/middleware/requestLogger.ts

import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import logger from '../config/logger';

// Extend Express Request interface to include our custom properties
declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      startTime?: number;
    }
  }
}

export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const requestId = uuidv4();
  const startTime = Date.now();
  
  // Attach to request for use in downstream handlers
  req.requestId = requestId;
  req.startTime = startTime;
  
  // Log incoming request
  logger.http('Incoming request', {
    requestId,
    method: req.method,
    path: req.path,
    ip: req.ip,
  });

  // Log response when finished
  res.on('finish', () => {
    // The '!' non-null assertion tells TypeScript that we know startTime will be defined here.
    const duration = Date.now() - req.startTime!;
    logger.http('Request completed', {
      requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      duration,
    });
  });

  next();
}