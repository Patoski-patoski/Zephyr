// backend/src/index.ts

import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import morgan from 'morgan';

import { prisma } from './database/client';
import AuthRoutes from './routes/auth';

// install that dev dependency used to log endpoints to the console
// 

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

// API routes
app.get('/api/v1', (req, res) => {
  res.json({ 
    message: 'Zephyr API v1',
    version: '1.0.0'
  });
});

// auth routes
app.use('/api/auth', AuthRoutes);

// database & health check
app.get('/health', async (req, res) => {
    try {
        // test db connection
        await prisma.$queryRaw`SELECt 1`;
        res.json({
            status: 'ok',
            database: 'connected',
            timeStamp: new Date().toISOString()
        });
    } catch (error) {
        res.status(500).json({
            status: 'error',
            database: 'disconnected',
            error: (error as Error).message
        });
    }
});



// Error handling
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error(err.stack);
  res.status(500).json({ 
    error: 'Internal server error',
    message: err.message 
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Zephyr backend running on port ${PORT}`);
  console.log(`📡 Health check: http://localhost:${PORT}/health`);
  console.log(`🔐 Auth: http://localhost:${PORT}/api/auth`);
});