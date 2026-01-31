import axios from 'axios';
import { env } from './env.config';

export const mpApi = axios.create({
  baseURL: 'https://api.mercadopago.com',
  timeout: 10000,
  headers: { Authorization: `Bearer ${env.MP_ACCESS_TOKEN}` }
});
