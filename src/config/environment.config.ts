import { config } from 'dotenv';
import { EnumNodeEnv } from '../common/constants/enum-node-env.const';

export const env =
  (process.env.NODE_ENV as EnumNodeEnv) || EnumNodeEnv.Development;

export const isVercelDevelopment = env === EnumNodeEnv.VercelDevelopment;

export const isProduction = env === EnumNodeEnv.Production;

config({ path: `.env.${env}` });

export const {
  // App
  PORT = '3001',
  FRONTEND_URL = '',
  DEFAULT_TIMEZONE = 'UTC',

  DB_HOST = '',
  DB_USERNAME = '',
  DB_PASSWORD = '',
  DB_DATABASE = '',

  AWS_ACCESS_KEY_ID,
  AWS_SECRET_ACCESS_KEY,
  AWS_REGION = 'us-east-2',

  WEBHOOK_KEY = 'webhook_key',
} = process.env;
