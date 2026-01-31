import { Request, Response } from 'express';
import { projectsRepository } from '../repositories/projects.repository';
import { adminService } from '../services/admin.service';
import admin from 'firebase-admin';

export const createProject = async (req: Request, res: Response) => {
  const { name, callbackUrl } = req.body || {};
  if (!name || typeof name !== 'string' || name.trim().length < 3) {
    res.status(400).json({ success: false, message: 'Invalid name' });
    return;
  }
  if (!callbackUrl || !String(callbackUrl).startsWith('https://')) {
    res.status(400).json({ success: false, message: 'callbackUrl must be HTTPS' });
    return;
  }
  try {
    // simple URL format validation
    new URL(String(callbackUrl));
  } catch {
    res.status(400).json({ success: false, message: 'callbackUrl must be a valid URL' });
    return;
  }
  const existing = await projectsRepository.findByNameActive(name.trim());
  if (existing) {
    res.status(400).json({ success: false, message: 'Project name already exists' });
    return;
  }
  let baseId = adminService.slugify(name.trim());
  if (!baseId) baseId = 'proj';
  let projectId = baseId;
  const byId = await projectsRepository.findById(projectId);
  if (byId) {
    projectId = `${baseId}_${adminService.randomSuffix()}`;
  }
  const apiKey = adminService.generateApiKey();
  const createdAt = new Date();
  await projectsRepository.createProject({
    id: projectId,
    name: name.trim(),
    callbackUrl: String(callbackUrl),
    apiKey,
    active: true,
    createdAt
  });
  res.status(201).json({
    success: true,
    projectId,
    apiKey
  });
};
