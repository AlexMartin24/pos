import 'dotenv/config';

export const env = {
  PORT: process.env.PORT ? Number(process.env.PORT) : 3000,
  MP_ACCESS_TOKEN: process.env.MP_ACCESS_TOKEN || '',
  MP_PUBLIC_KEY: process.env.MP_PUBLIC_KEY || '',
  DB_URL: process.env.DB_URL || '',
  MP_WEBHOOK_SECRET: process.env.MP_WEBHOOK_SECRET || '',
  PAYMENT_CALLBACK_SECRET: process.env.PAYMENT_CALLBACK_SECRET || '',
  FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID || '',
  FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL || '',
  FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY || ''
  ,
  ADMIN_SECRET_KEY: process.env.ADMIN_SECRET_KEY || ''
  ,
  PUBLIC_BASE_URL: process.env.PUBLIC_BASE_URL || '',
  MP_WEBHOOK_URL: process.env.MP_WEBHOOK_URL || '',
  MP_COLLECTOR_ID: process.env.MP_COLLECTOR_ID ? Number(process.env.MP_COLLECTOR_ID) : undefined
};
