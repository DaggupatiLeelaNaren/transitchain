import mongoose from 'mongoose';
import app from '../app.js';
import { connectDB } from '../config/db.js';

let connectionPromise;

async function ensureDatabaseConnection() {
  if (mongoose.connection.readyState === 1) {
    return;
  }

  if (!connectionPromise) {
    connectionPromise = connectDB().catch((error) => {
      connectionPromise = null;
      throw error;
    });
  }

  await connectionPromise;
}

/**
 * Vercel serverless entry point.
 *
 * The Express API is served as a function. Persistent Socket.IO connections
 * and the MAPE-K setInterval scheduler are intentionally not started here:
 * Vercel functions are request-driven and may be frozen between requests.
 */
export default async function handler(req, res) {
  try {
    await ensureDatabaseConnection();
    return app(req, res);
  } catch (error) {
    console.error('[TransitChain API] Database connection failed:', error.message);

    return res.status(503).json({
      success: false,
      message: 'TransitChain API is temporarily unavailable because the database connection could not be established.'
    });
  }
}
