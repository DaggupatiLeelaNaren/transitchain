import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';

import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import transportRoutes from './routes/transportRoutes.js';
import journeyRoutes from './routes/journeyRoutes.js';
import bookingRoutes from './routes/bookingRoutes.js';
import trackingRoutes from './routes/trackingRoutes.js';
import serviceRoutes from './routes/serviceRoutes.js';
import adminRoutes from './routes/adminRoutes.js';

import { errorHandler } from './middleware/errorHandler.js';
import { sendSuccess } from './utils/response.js';
import { config } from './config/env.js';

const app = express();
const allowedOrigins = config.corsOrigin.split(',').map((origin) => origin.trim()).filter(Boolean);

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Origin is not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(morgan(config.nodeEnv === 'production' ? 'combined' : 'dev'));

app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false
}));

app.get('/api/health', (req, res) => sendSuccess(res, {
  status: 'healthy',
  service: 'TransitChain Node.js Primary Backend',
  version: '1.0.0',
  uptime: process.uptime(),
  timestamp: new Date()
}));

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api', transportRoutes);
app.use('/api/journeys', journeyRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/tracking', trackingRoutes);
app.use('/api', serviceRoutes);
app.use('/api/admin', adminRoutes);

app.use(errorHandler);

export default app;
