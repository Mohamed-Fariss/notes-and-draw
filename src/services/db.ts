import type { Note, Folder, CanvasPage } from '../types';

const DB_NAME = 'NotesAndDrawAppDB';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function getDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      console.warn('IndexedDB not supported, falling back to memory/local storage');
      reject(new Error('IndexedDB not supported'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains('notes')) {
        const notesStore = db.createObjectStore('notes', { keyPath: 'id' });
        notesStore.createIndex('updatedAt', 'updatedAt', { unique: false });
        notesStore.createIndex('folderId', 'folderId', { unique: false });
      }
      if (!db.objectStoreNames.contains('folders')) {
        db.createObjectStore('folders', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      console.error('IndexedDB error:', request.error);
      reject(request.error);
    };
  });

  return dbPromise;
}

export function createDefaultPage(background: 'plain' | 'lined' | 'graph' | 'dotted' = 'lined'): CanvasPage {
  return {
    id: 'page_' + Math.random().toString(36).substring(2, 9),
    background,
    strokes: [],
  };
}

export function createDefaultNote(folderId = 'general'): Note {
  const now = Date.now();
  return {
    id: 'note_' + Math.random().toString(36).substring(2, 9),
    title: 'Untitled Note',
    folderId,
    pinned: false,
    content: '',
    viewMode: 'hybrid',
    pages: [createDefaultPage('lined')],
    activePageIndex: 0,
    createdAt: now,
    updatedAt: now,
  };
}

// Folders every new user starts with
function getStarterFolders(): Folder[] {
  const now = Date.now();
  return [
    { id: 'math', name: 'Math & Physics', color: '#2563eb', createdAt: now - 3600000 * 24 },
    { id: 'biology', name: 'Biology 101', color: '#16a34a', createdAt: now - 3600000 * 12 },
    { id: 'general', name: 'General & Ideas', color: '#7c3aed', createdAt: now - 3600000 * 6 },
  ];
}

// Earlier versions saved two sample notes on every device. These are their
// fingerprints, used to remove them only where nobody wrote or drew in them.
const OLD_SAMPLE_NOTES: Record<string, number> = {
  note_math_intro: 817039686,
  note_bio_intro: 627638654,
};

function isUntouchedSampleNote(note: Note): boolean {
  if (!(note.id in OLD_SAMPLE_NOTES)) return false;
  const text = JSON.stringify([
    note.title,
    note.content,
    note.pages.flatMap((page) => page.strokes.map((stroke) => stroke.id)),
  ]);
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
  }
  return hash === OLD_SAMPLE_NOTES[note.id];
}

// Storage operations
export const storage = {
  async getAllNotes(): Promise<Note[]> {
    try {
      const db = await getDB();
      return new Promise((resolve) => {
        const tx = db.transaction('notes', 'readonly');
        const store = tx.objectStore('notes');
        const request = store.getAll();

        request.onsuccess = () => {
          const savedNotes: Note[] = request.result || [];
          const notes = savedNotes.filter((n) => !isUntouchedSampleNote(n));
          if (notes.length < savedNotes.length) {
            const noteStore = db.transaction('notes', 'readwrite').objectStore('notes');
            savedNotes.filter(isUntouchedSampleNote).forEach((n) => noteStore.delete(n.id));
          }
          if (savedNotes.length === 0) {
            // First time initialization
            const folderStore = db.transaction('folders', 'readwrite').objectStore('folders');
            getStarterFolders().forEach((f) => folderStore.put(f));
          }
          // Sort by pinned first, then updatedAt descending
          notes.sort((a, b) => {
            if (a.pinned && !b.pinned) return -1;
            if (!a.pinned && b.pinned) return 1;
            return b.updatedAt - a.updatedAt;
          });
          resolve(notes);
        };

        request.onerror = () => {
          resolve([]);
        };
      });
    } catch {
      return [];
    }
  },

  async saveNote(note: Note): Promise<void> {
    try {
      const db = await getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('notes', 'readwrite');
        const store = tx.objectStore('notes');
        const request = store.put(note);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    } catch (e) {
      console.warn('Could not save note to IndexedDB:', e);
    }
  },

  async deleteNote(id: string): Promise<void> {
    try {
      const db = await getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('notes', 'readwrite');
        const store = tx.objectStore('notes');
        const request = store.delete(id);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    } catch (e) {
      console.warn('Could not delete note from IndexedDB:', e);
    }
  },

  async getAllFolders(): Promise<Folder[]> {
    try {
      const db = await getDB();
      return new Promise((resolve) => {
        const tx = db.transaction('folders', 'readonly');
        const store = tx.objectStore('folders');
        const request = store.getAll();

        request.onsuccess = () => {
          const folders: Folder[] = request.result || [];
          if (folders.length === 0) {
            resolve(getStarterFolders());
          } else {
            resolve(folders);
          }
        };

        request.onerror = () => {
          resolve(getStarterFolders());
        };
      });
    } catch {
      return getStarterFolders();
    }
  },

  async saveFolder(folder: Folder): Promise<void> {
    try {
      const db = await getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('folders', 'readwrite');
        const store = tx.objectStore('folders');
        const request = store.put(folder);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    } catch (e) {
      console.warn('Could not save folder to IndexedDB:', e);
    }
  },

  async deleteFolder(id: string): Promise<void> {
    try {
      const db = await getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('folders', 'readwrite');
        const store = tx.objectStore('folders');
        const request = store.delete(id);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    } catch (e) {
      console.warn('Could not delete folder from IndexedDB:', e);
    }
  },
};
