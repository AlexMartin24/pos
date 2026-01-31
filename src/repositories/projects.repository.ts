import { getDb } from '../config/firebase';

export interface Project {
  id: string;
  name: string;
  callbackUrl: string;
  apiKey: string;
  active: boolean;
}

export const projectsRepository = {
  findByApiKey: async (apiKey: string): Promise<Project | null> => {
    const db = getDb();
    if (!db) return null;
    const snap = await db.collection('projects').where('apiKey', '==', apiKey).limit(1).get();
    if (snap.empty) return null;
    const data = snap.docs[0].data();
    return {
      id: data.id,
      name: data.name,
      callbackUrl: data.callbackUrl,
      apiKey: data.apiKey,
      active: !!data.active
    };
  },
  findById: async (id: string): Promise<Project | null> => {
    const db = getDb();
    if (!db) return null;
    const doc = await db.collection('projects').doc(id).get();
    if (!doc.exists) return null;
    const data = doc.data()!;
    return {
      id: data.id,
      name: data.name,
      callbackUrl: data.callbackUrl,
      apiKey: data.apiKey,
      active: !!data.active
    };
  },
  findByNameActive: async (name: string): Promise<Project | null> => {
    const db = getDb();
    if (!db) return null;
    const snap = await db.collection('projects').where('name', '==', name).where('active', '==', true).limit(1).get();
    if (snap.empty) return null;
    const data = snap.docs[0].data();
    return {
      id: data.id,
      name: data.name,
      callbackUrl: data.callbackUrl,
      apiKey: data.apiKey,
      active: !!data.active
    };
  },
  createProject: async (project: { id: string; name: string; callbackUrl: string; apiKey: string; active: boolean; createdAt: Date }): Promise<void> => {
    const db = getDb();
    if (!db) return;
    await db.collection('projects').doc(project.id).set({
      id: project.id,
      name: project.name,
      callbackUrl: project.callbackUrl,
      apiKey: project.apiKey,
      active: project.active,
      createdAt: (await import('firebase-admin')).default.firestore.Timestamp.fromDate(project.createdAt)
    });
  }
};
