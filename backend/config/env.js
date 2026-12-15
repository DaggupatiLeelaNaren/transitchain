import dotenv from 'dotenv';

dotenv.config();

const requiredInProduction = ['MONGO_URI', 'JWT_SECRET', 'JWT_REFRESH_SECRET', 'OTP_SECRET'];

if (process.env.NODE_ENV === 'production') {
  const missing = requiredInProduction.filter((key) => !process.env[key]);
  if (missing.length) {
    throw new Error(`Missing required production environment variables: ${missing.join(', ')}`);
  }

  for (const key of ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'OTP_SECRET']) {
    if (process.env[key].length < 32) {
      throw new Error(`${key} must contain at least 32 characters`);
    }
  }
}

export const config = {
  port: Number.parseInt(process.env.PORT || '5000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/transitchain',
  jwtSecret: process.env.JWT_SECRET || 'local-development-jwt-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || 'local-development-refresh-secret-change-me',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  otpSecret: process.env.OTP_SECRET || 'local-development-otp-secret-change-me',
  optimizationServiceUrl: (process.env.OPTIMIZATION_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, ''),
  smtp: {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.EMAIL_USER || '',
    pass: process.env.EMAIL_APP_PASSWORD || '',
    from: process.env.EMAIL_USER || ''
  },
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173'
};
