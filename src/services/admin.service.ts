import crypto from 'crypto';

export const adminService = {
  slugify: (name: string): string => {
    return name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .replace(/_+/g, '_');
  },
  randomSuffix: (): string => {
    return crypto.randomBytes(2).toString('hex');
  },
  generateApiKey: (): string => {
    return 'PROJ_' + crypto.randomBytes(24).toString('hex');
  }
};
