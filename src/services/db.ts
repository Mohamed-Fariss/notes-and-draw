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

// What an empty notebook starts with
function createStarterFolder(): Folder {
  return { id: 'my-notes', name: 'My Notes', color: '#2563eb', createdAt: Date.now() };
}

function createStarterNote(folderId: string): Note {
  return { ...createDefaultNote(folderId), title: 'My first note' };
}

// Folders that earlier versions created on every device
const OLD_STARTER_FOLDERS: Record<string, string> = {
  math: 'Math & Physics',
  biology: 'Biology 101',
  general: 'General & Ideas',
};

// Notes in the 'general' folder count as unfiled, so it can always go. The
// others stay on devices where they hold notes.
function isUnusedOldFolder(folder: Folder, notes: Note[]): boolean {
  if (OLD_STARTER_FOLDERS[folder.id] !== folder.name) return false;
  return folder.id === 'general' || !notes.some((n) => n.folderId === folder.id);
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
  // Load the notebook, dropping unused content from earlier versions and
  // filling it when empty. One transaction, so parallel loads can't duplicate it.
  async loadNotebook(): Promise<{ notes: Note[]; folders: Folder[] }> {
    try {
      const db = await getDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(['notes', 'folders'], 'readwrite');
        const noteStore = tx.objectStore('notes');
        const folderStore = tx.objectStore('folders');
        const notesRequest = noteStore.getAll();
        const foldersRequest = folderStore.getAll();
        let notes: Note[] = [];
        let folders: Folder[] = [];

        // Requests finish in order, so the notes are ready here too
        foldersRequest.onsuccess = () => {
          const savedNotes: Note[] = notesRequest.result;
          const savedFolders: Folder[] = foldersRequest.result;

          notes = savedNotes.filter((n) => !isUntouchedSampleNote(n));
          folders = savedFolders.filter((f) => !isUnusedOldFolder(f, notes));
          savedNotes.filter((n) => !notes.includes(n)).forEach((n) => noteStore.delete(n.id));
          savedFolders.filter((f) => !folders.includes(f)).forEach((f) => folderStore.delete(f.id));

          if (folders.length === 0) {
            folders = [createStarterFolder()];
            folderStore.put(folders[0]);
          }
          if (notes.length === 0) {
            notes = [createStarterNote(folders[0].id)];
            noteStore.put(notes[0]);
          }

          // Sort by pinned first, then updatedAt descending
          notes.sort((a, b) => {
            if (a.pinned && !b.pinned) return -1;
            if (!a.pinned && b.pinned) return 1;
            return b.updatedAt - a.updatedAt;
          });
        };

        tx.oncomplete = () => resolve({ notes, folders });
        tx.onabort = () => reject(tx.error);
      });
    } catch (e) {
      console.warn('Could not load the notebook from IndexedDB:', e);
      const folder = createStarterFolder();
      return { notes: [createStarterNote(folder.id)], folders: [folder] };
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
