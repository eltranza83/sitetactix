import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  cleanProjectId,
  normalizeProjectRecord,
  resolveUserActiveProject,
  FirestoreProjectAdapter
} from '../src/services/projectService.js';
import { APP_STORAGE_KEYS } from '../src/services/appStorage.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    }
  };
}

function createFakeFirestore() {
  const docs = new Map();
  const setCalls = [];
  const deleteCalls = [];

  const db = { docs, setCalls, deleteCalls };
  const ops = {
    collection(_db, name) {
      return { name };
    },
    doc(_db, colName, id) {
      return { colName, id };
    },
    where(field, op, value) {
      return { field, op, value };
    },
    query(colRef, clause) {
      return { colRef, clause };
    },
    async getDocs(q) {
      const results = [];
      for (const [id, data] of docs.entries()) {
        const { field, op, value } = q.clause;
        const matched = op === 'array-contains'
          ? Array.isArray(data[field]) && data[field].includes(value)
          : data[field] === value;
        if (matched) {
          results.push({ id, data: () => ({ ...data }) });
        }
      }
      return {
        forEach(cb) {
          results.forEach(cb);
        }
      };
    },
    async setDoc(docRef, data, options) {
      setCalls.push({ id: docRef.id, data, options });
      const prev = options?.merge ? (docs.get(docRef.id) || {}) : {};
      docs.set(docRef.id, { ...prev, ...data });
    },
    async deleteDoc(docRef) {
      deleteCalls.push(docRef.id);
      docs.delete(docRef.id);
    }
  };

  return { db, ops };
}

describe('Cloud-Native Project Discovery & Sync (projectService.js)', () => {
  let prevLocalStorage;
  let fake;
  let adapter;

  beforeEach(() => {
    prevLocalStorage = globalThis.localStorage;
    globalThis.localStorage = createMemoryStorage();
    fake = createFakeFirestore();
    adapter = new FirestoreProjectAdapter(fake.db, fake.ops);
  });

  afterEach(() => {
    if (prevLocalStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = prevLocalStorage;
    }
  });

  it('1. cleanProjectId and normalizeProjectRecord correctly format project metadata', () => {
    assert.equal(cleanProjectId('Lot 3'), 'lot_3');
    assert.equal(cleanProjectId('Lot #4 - West Phase'), 'lot__4_-_west_phase');
    assert.equal(cleanProjectId(''), 'default_project');

    const normalized = normalizeProjectRecord({
      name: 'Lot 3',
      folderId: 'folder_123',
      folderName: 'Lot 3 Folder',
      ownerEmail: 'acepeda83@gmail.com'
    });

    assert.equal(normalized.id, 'lot_3');
    assert.equal(normalized.canonicalId, 'lot_3');
    assert.equal(normalized.name, 'Lot 3');
    assert.equal(normalized.folderId, 'folder_123');
    assert.equal(normalized.ownerEmail, 'acepeda83@gmail.com');
    assert.deepEqual(normalized.members, ['acepeda83@gmail.com']);
    assert.ok(normalized.createdAt);
    assert.ok(normalized.updatedAt);
  });

  it('2. resolveUserActiveProject selects preferred active project if authorized', () => {
    const projects = [
      { id: 'lot_1', name: 'Lot 1', updatedAt: '2026-08-20T00:00:00Z' },
      { id: 'lot_2', name: 'Lot 2', updatedAt: '2026-08-25T00:00:00Z' },
      { id: 'lot_3', name: 'Lot 3', updatedAt: '2026-08-26T00:00:00Z' }
    ];

    assert.equal(resolveUserActiveProject(projects, 'lot_2').id, 'lot_2');
    assert.equal(resolveUserActiveProject(projects, null).id, 'lot_3');
    assert.equal(resolveUserActiveProject(projects, 'unauthorized_lot_99').id, 'lot_3');
    assert.equal(resolveUserActiveProject([], 'lot_3'), null);
  });

  it('3. FirestoreProjectAdapter.getProjects queries and deduplicates only owned or member projects', async () => {
    fake.db.docs.set('lot_3', {
      id: 'lot_3',
      name: 'Lot 3',
      ownerEmail: 'acepeda83@gmail.com',
      ownerUid: 'uid_a',
      memberUids: ['uid_a', 'uid_shared']
    });
    fake.db.docs.set('lot_shared', {
      id: 'lot_shared',
      name: 'Shared Lot',
      ownerEmail: 'partner@adepec.com',
      ownerUid: 'uid_partner',
      memberUids: ['uid_partner', 'uid_a']
    });
    fake.db.docs.set('lot_private_b', {
      id: 'lot_private_b',
      name: 'Private Lot B',
      ownerEmail: 'stranger@example.com',
      ownerUid: 'uid_b',
      memberUids: ['uid_b']
    });

    const userAProjects = await adapter.getProjects({ email: 'acepeda83@gmail.com', uid: 'uid_a' });
    assert.deepEqual(userAProjects.map(p => p.id).sort(), ['lot_3', 'shared_lot']);

    const userBProjects = await adapter.getProjects({ email: 'stranger@example.com', uid: 'uid_b' });
    assert.deepEqual(userBProjects.map(p => p.id), ['private_lot_b']);
  });

  it('4. FirestoreProjectAdapter.getProjects enforces zero-knowledge discovery for admins', async () => {
    fake.db.docs.set('lot_1', {
      id: 'lot_1',
      name: 'Lot 1',
      ownerUid: 'uid_builder_1',
      memberUids: ['uid_builder_1']
    });
    fake.db.docs.set('lot_2', {
      id: 'lot_2',
      name: 'Lot 2',
      ownerUid: 'uid_admin_000',
      memberUids: ['uid_admin_000']
    });

    const adminProjects = await adapter.getProjects({ email: 'adepecgroup@gmail.com', uid: 'uid_admin_000' });
    assert.deepEqual(adminProjects.map(p => p.id), ['lot_2']);
  });

  it('5. Fresh Device Scenario: Zero local storage discovers cloud projects and selects top project', () => {
    const cloudProjects = [
      { id: 'lot_3', name: 'Lot 3', updatedAt: '2026-08-26T12:00:00Z' },
      { id: 'lot_1', name: 'Lot 1', updatedAt: '2026-08-20T10:00:00Z' }
    ];

    const activeProject = resolveUserActiveProject(cloudProjects, null);
    assert.ok(activeProject);
    assert.equal(activeProject.id, 'lot_3');
    assert.equal(activeProject.name, 'Lot 3');
  });

  it('6. Stale / Corrupted Local Storage Scenario: Discards unpermitted ID and falls back cleanly', () => {
    const authorizedCloudProjects = [
      { id: 'lot_3', name: 'Lot 3', updatedAt: '2026-08-26T12:00:00Z' }
    ];

    const staleLocalId = 'deleted_or_unauthorized_lot_999';
    const activeProject = resolveUserActiveProject(authorizedCloudProjects, staleLocalId);
    assert.equal(activeProject.id, 'lot_3');
    assert.notEqual(activeProject.id, staleLocalId);
  });

  it('7. FirestoreProjectAdapter.saveProject persists with merge:true and updates localStorage without overwriting unrelated fields', async () => {
    fake.db.docs.set('lot_3', {
      id: 'lot_3',
      name: 'Lot 3',
      legacyNote: 'preserve-me'
    });

    const saved = await adapter.saveProject(
      { id: 'lot_3', name: 'Lot 3', folderId: 'folder_3', folderName: 'Lot 3' },
      { email: 'Acepeda83@Gmail.com', firebaseUid: 'uid_ace' }
    );

    assert.equal(saved.id, 'lot_3');
    assert.equal(saved.ownerEmail, 'acepeda83@gmail.com');
    assert.equal(saved.ownerUid, 'uid_ace');
    assert.deepEqual(saved.memberUids, ['uid_ace']);
    assert.equal(fake.db.setCalls.length, 1);
    assert.deepEqual(fake.db.setCalls[0].options, { merge: true });
    assert.equal(fake.db.docs.get('lot_3').legacyNote, 'preserve-me');

    const stored = JSON.parse(globalThis.localStorage.getItem(APP_STORAGE_KEYS.projects));
    assert.equal(stored.length, 1);
    assert.equal(stored[0].id, 'lot_3');
  });

  it('8. FirestoreProjectAdapter.deleteProject removes only the targeted project from Firestore and localStorage', async () => {
    await adapter.saveProject({ id: 'lot_1', name: 'Lot 1' }, { email: 'a@example.com', uid: 'uid_a' });
    await adapter.saveProject({ id: 'lot_2', name: 'Lot 2' }, { email: 'a@example.com', uid: 'uid_a' });

    await adapter.deleteProject('lot_1', { email: 'a@example.com', uid: 'uid_a' });

    assert.deepEqual(fake.db.deleteCalls, ['lot_1']);
    assert.equal(fake.db.docs.has('lot_1'), false);
    assert.equal(fake.db.docs.has('lot_2'), true);

    const stored = JSON.parse(globalThis.localStorage.getItem(APP_STORAGE_KEYS.projects));
    assert.deepEqual(stored.map(p => p.id), ['lot_2']);
  });

  it('9. Multi-Device Selection Independence: Device A and Device B maintain separate valid project focus', () => {
    const cloudProjects = [
      { id: 'lot_1', name: 'Lot 1', updatedAt: '2026-08-20T00:00:00Z' },
      { id: 'lot_3', name: 'Lot 3', updatedAt: '2026-08-26T00:00:00Z' }
    ];

    const deviceAActive = resolveUserActiveProject(cloudProjects, 'lot_1');
    const deviceBActive = resolveUserActiveProject(cloudProjects, 'lot_3');

    assert.equal(deviceAActive.id, 'lot_1');
    assert.equal(deviceBActive.id, 'lot_3');
  });
});
