import { useState, useEffect, useRef, useCallback } from 'react';
import type { Note, Folder } from './types';
import { storage, createDefaultNote } from './services/db';
import { Sidebar } from './components/Sidebar';
import { NoteEditor } from './components/NoteEditor';
import { FolderModal } from './components/FolderModal';
import { InstallModal } from './components/InstallModal';
import { usePWA } from './hooks/usePWA';
import { useTheme } from './hooks/useTheme';
import { Plus, BookOpen } from 'lucide-react';

const UNDO_DELETE_MS = 10000;

// Pinned first, then updated recently
function compareNotes(a: Note, b: Note): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  return b.updatedAt - a.updatedAt;
}

interface DeletedNote {
  note: Note;
  // Empty note created because the last one was deleted
  replacementId?: string;
}

export function App() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [activeFolderId, setActiveFolderId] = useState<string>('all');
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);
  const [isFolderModalOpen, setIsFolderModalOpen] = useState<boolean>(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Mobile responsiveness state
  const [isMobileScreen, setIsMobileScreen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [mobileView, setMobileView] = useState<'list' | 'editor'>('list');

  // On phones the editor gets its own history entry, so the system back button
  // returns to the list instead of leaving the app
  const openEditor = () => {
    if (isMobileScreen && window.history.state?.view !== 'editor') {
      window.history.pushState({ view: 'editor' }, '');
    }
    setMobileView('editor');
  };

  const closeEditor = () => {
    if (window.history.state?.view === 'editor') {
      window.history.back();
    } else {
      setMobileView('list');
    }
  };

  useEffect(() => {
    // After a reload the app starts on the list
    window.history.replaceState(null, '');
    const handlePopState = (e: PopStateEvent) => {
      setMobileView(e.state?.view === 'editor' ? 'editor' : 'list');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const { canInstall, isStandalone, isOnline, triggerInstall } = usePWA();

  const { theme, toggleTheme } = useTheme();
  const [lastDeleted, setLastDeleted] = useState<DeletedNote | null>(null);

  // The offer to undo a deletion goes away by itself
  useEffect(() => {
    if (!lastDeleted) return;
    const timer = setTimeout(() => setLastDeleted(null), UNDO_DELETE_MS);
    return () => clearTimeout(timer);
  }, [lastDeleted]);

  const saveTimerRef = useRef<number | null>(null);
  // Latest unsaved version of each note, keyed by id, so that editing a second
  // note before the timer fires never drops the first one's changes.
  const pendingSavesRef = useRef<Map<string, Note>>(new Map());

  // Screen size detection
  useEffect(() => {
    const handleResize = () => {
      const isMobile = window.innerWidth < 768;
      setIsMobileScreen(isMobile);
      if (!isMobile) {
        setIsSidebarOpen(true);
      }
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  // Load notes and folders from IndexedDB on startup
  useEffect(() => {
    async function initData() {
      try {
        const { notes: loadedNotes, folders: loadedFolders } = await storage.loadNotebook();

        setNotes(loadedNotes);
        setFolders(loadedFolders);

        if (loadedNotes.length > 0) {
          setActiveNoteId(loadedNotes[0].id);
        }
      } catch (err) {
        console.error('Failed to load initial data:', err);
      } finally {
        setIsLoading(false);
      }
    }

    initData();
  }, []);

  // Active note instance
  const activeNote = notes.find((n) => n.id === activeNoteId) || null;

  // Write every pending note to storage right away
  const flushPendingSaves = useCallback(async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const notesToSave = [...pendingSavesRef.current.values()];
    pendingSavesRef.current.clear();
    if (notesToSave.length === 0) return;

    const results = await Promise.allSettled(
      notesToSave.map((note) => storage.saveNote(note))
    );
    for (const result of results) {
      if (result.status === 'rejected') {
        console.error('Failed to persist note:', result.reason);
      }
    }

    // Newer edits may have been queued while these were being written
    if (pendingSavesRef.current.size === 0) {
      setIsSaving(false);
    }
  }, []);

  // Debounced auto-save function
  const triggerAutoSave = useCallback((noteToSave: Note) => {
    setIsSaving(true);
    pendingSavesRef.current.set(noteToSave.id, noteToSave);
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(flushPendingSaves, 350);
  }, [flushPendingSaves]);

  // Don't wait for the timer when the app is hidden or closed
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushPendingSaves();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', flushPendingSaves);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', flushPendingSaves);
    };
  }, [flushPendingSaves]);

  // Update Note handler
  const handleUpdateNote = (updatedNote: Note) => {
    setNotes((prevNotes) => {
      const updatedList = prevNotes.map((n) =>
        n.id === updatedNote.id ? updatedNote : n
      );
      return updatedList.sort(compareNotes);
    });

    triggerAutoSave(updatedNote);
  };

  // Create New Note
  const handleCreateNote = async () => {
    const targetFolder =
      activeFolderId !== 'all' && activeFolderId !== 'pinned' && activeFolderId !== 'unfiled'
        ? activeFolderId
        : 'general';

    const newNote = createDefaultNote(targetFolder);

    setNotes((prev) => [newNote, ...prev]);
    setActiveNoteId(newNote.id);
    await storage.saveNote(newNote);

    // Switch view to editor on mobile
    openEditor();
  };

  // Delete Note
  const handleDeleteNote = async (noteId: string) => {
    const deletedNote = notes.find((n) => n.id === noteId);
    if (!deletedNote) return;
    let replacementId: string | undefined;

    // A queued save must not bring the deleted note back
    pendingSavesRef.current.delete(noteId);
    await storage.deleteNote(noteId);
    const updatedNotes = notes.filter((n) => n.id !== noteId);
    setNotes(updatedNotes);

    if (activeNoteId === noteId) {
      if (updatedNotes.length > 0) {
        setActiveNoteId(updatedNotes[0].id);
      } else {
        // If all notes are deleted, create a fresh one
        const freshNote = createDefaultNote();
        replacementId = freshNote.id;
        setNotes([freshNote]);
        setActiveNoteId(freshNote.id);
        await storage.saveNote(freshNote);
      }
      if (isMobileScreen) {
        closeEditor();
      }
    }

    setLastDeleted({ note: deletedNote, replacementId });
  };

  // Bring back the note that was just deleted
  const handleUndoDelete = async () => {
    if (!lastDeleted) return;
    const { note, replacementId } = lastDeleted;
    setLastDeleted(null);

    // The empty replacement goes away again, unless it was used meanwhile
    const unusedReplacement = notes.find(
      (n) => n.id === replacementId && n.updatedAt === n.createdAt
    );
    setNotes((prev) =>
      [note, ...prev.filter((n) => n.id !== unusedReplacement?.id)].sort(compareNotes)
    );
    setActiveNoteId(note.id);

    await storage.saveNote(note);
    if (unusedReplacement) await storage.deleteNote(unusedReplacement.id);
  };

  // Toggle Note Pin
  const handleTogglePin = (noteId: string) => {
    const targetNote = notes.find((n) => n.id === noteId);
    if (!targetNote) return;

    const updatedNote: Note = {
      ...targetNote,
      pinned: !targetNote.pinned,
      updatedAt: Date.now(),
    };

    handleUpdateNote(updatedNote);
  };

  // Create Folder
  const handleCreateFolder = async (name: string, color: string) => {
    const newFolder: Folder = {
      id: 'f_' + Math.random().toString(36).substring(2, 9),
      name,
      color,
      createdAt: Date.now(),
    };

    const updatedFolders = [...folders, newFolder];
    setFolders(updatedFolders);
    await storage.saveFolder(newFolder);
    setActiveFolderId(newFolder.id);
  };

  if (isLoading) {
    return (
      <div
        style={{
          width: '100vw',
          height: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-app)',
          color: 'var(--text-muted)',
          fontSize: '1rem',
          fontWeight: 500,
          gap: 12,
        }}
      >
        <div
          style={{
            width: 24,
            height: 24,
            border: '2.5px solid var(--primary)',
            borderTopColor: 'transparent',
            borderRadius: '50%',
            animation: 'spin 0.8s linear infinite',
          }}
        />
        <span>Loading Notebook...</span>
      </div>
    );
  }

  // Determine whether sidebar and editor should be visible
  const showSidebar = !isMobileScreen ? isSidebarOpen : mobileView === 'list';
  const showEditor = !isMobileScreen ? true : mobileView === 'editor';

  return (
    <div className={`app-container ${isMobileScreen ? 'mobile-mode' : 'desktop-mode'}`}>
      {/* Sidebar / Notes List */}
      {showSidebar && (
        <Sidebar
          isOpen={true}
          onClose={() => setIsSidebarOpen(false)}
          notes={notes}
          activeNoteId={activeNoteId}
          onSelectNote={(id) => {
            setActiveNoteId(id);
            openEditor();
          }}
          onCreateNote={handleCreateNote}
          onDeleteNote={handleDeleteNote}
          onTogglePin={handleTogglePin}
          folders={folders}
          activeFolderId={activeFolderId}
          onSelectFolder={setActiveFolderId}
          onOpenFolderModal={() => setIsFolderModalOpen(true)}
          isOnline={isOnline}
          isStandalone={isStandalone}
          canInstallPrompt={canInstall}
          onOpenInstallModal={() => setIsInstallModalOpen(true)}
          isMobileScreen={isMobileScreen}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      )}

      {/* Main Workspace / Note Editor */}
      {showEditor && (
        activeNote ? (
          <NoteEditor
            note={activeNote}
            folders={folders}
            isSidebarOpen={isSidebarOpen}
            onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
            onUpdateNote={handleUpdateNote}
            onDeleteNote={() => handleDeleteNote(activeNote.id)}
            onBackToList={closeEditor}
            isSaving={isSaving}
            isOnline={isOnline}
            isStandalone={isStandalone}
            canInstallPrompt={canInstall}
            onOpenInstallModal={() => setIsInstallModalOpen(true)}
            isMobileScreen={isMobileScreen}
          />
        ) : (
          <main className="main-workspace empty-workspace">
            <BookOpen size={48} color="var(--border-medium)" />
            <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--text-main)' }}>
              No Note Selected
            </h2>
            <button className="btn-primary" onClick={handleCreateNote}>
              <Plus size={18} style={{ marginRight: 6 }} />
              Create Note
            </button>
          </main>
        )
      )}

      {/* Undo message, in a region screen readers announce */}
      <div className="toast-region" role="status">
        {lastDeleted && (
          <div className="toast" key={lastDeleted.note.id}>
            <span className="toast-text">
              Deleted “<bdi>{lastDeleted.note.title || 'Untitled'}</bdi>”
            </span>
            <button className="toast-undo" onClick={handleUndoDelete}>
              Undo
            </button>
          </div>
        )}
      </div>

      {/* New Folder Modal */}
      <FolderModal
        isOpen={isFolderModalOpen}
        onClose={() => setIsFolderModalOpen(false)}
        onCreateFolder={handleCreateFolder}
      />

      {/* PWA Install Modal */}
      <InstallModal
        isOpen={isInstallModalOpen}
        onClose={() => setIsInstallModalOpen(false)}
        canInstallPrompt={canInstall}
        isStandalone={isStandalone}
        onTriggerInstall={triggerInstall}
      />
    </div>
  );
}

export default App;
