import { useState } from 'react';
import type { FC, FormEvent } from 'react';
import { Folder, X } from 'lucide-react';
import { Modal } from './Modal';

interface FolderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateFolder: (name: string, color: string) => void;
}

const PRESET_COLORS = [
  { name: 'Blue', value: '#2563eb' },
  { name: 'Green', value: '#16a34a' },
  { name: 'Purple', value: '#7c3aed' },
  { name: 'Orange', value: '#ea580c' },
  { name: 'Rose', value: '#e11d48' },
  { name: 'Cyan', value: '#0891b2' },
  { name: 'Slate', value: '#475569' },
];

export const FolderModal: FC<FolderModalProps> = ({ isOpen, onClose, onCreateFolder }) => {
  const [folderName, setFolderName] = useState('');
  const [selectedColor, setSelectedColor] = useState(PRESET_COLORS[0].value);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!folderName.trim()) return;
    onCreateFolder(folderName.trim(), selectedColor);
    setFolderName('');
    onClose();
  };

  return (
    <Modal label="New Folder" onClose={onClose}>
      <div className="modal-card">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Folder size={20} color={selectedColor} />
            <h3 className="modal-title">New Folder</h3>
          </div>
          <button className="modal-close-btn" onClick={onClose} title="Close">
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <label
                htmlFor="folder-name"
                style={{
                  display: 'block',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                  marginBottom: 6,
                }}
              >
                Folder Name
              </label>
              <input
                id="folder-name"
                className="folder-name-input"
                type="text"
                dir="auto"
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="e.g. Physics 201, Chemistry Lab, Ideas"
                data-autofocus
              />
            </div>
            <div>
              <div
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                  marginBottom: 8,
                }}
              >
                Folder Color Tag
              </div>
              <div className="folder-color-options">
                {PRESET_COLORS.map(({ name, value: color }) => (
                  <button
                    key={color}
                    type="button"
                    className="folder-color-option"
                    title={name}
                    aria-pressed={selectedColor === color}
                    onClick={() => setSelectedColor(color)}
                    style={{ color }}
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={!folderName.trim()}>
              Create Folder
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
};
