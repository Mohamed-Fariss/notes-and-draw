# Notes & Draw

A lightweight notebook for typed notes and handwriting. It runs in the browser and can be installed on Android as a Progressive Web App.

## Features

- **Typed notes** with Markdown shortcuts: headings, bold, italic, lists, checklists, quotes and code
- **Handwriting** with pen, highlighter and eraser, several colors and thicknesses, and undo/redo
- **Several pages per note**, with plain, lined, graph or dotted paper
- **Folders**, pinned notes and search
- **Export** to PDF, PNG and Markdown, or print
- **Works offline** and saves automatically

## Your data

Notes are stored only in the browser, on the device you use (IndexedDB). There is no account and no sync: clearing the browser's site data deletes the notes. Export anything you want to keep.

## Development

Requires [Node.js](https://nodejs.org).

```bash
npm install
npm run dev
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Type-check and build into `dist/` |
| `npm run lint` | Run Oxlint |
| `npm run preview` | Serve the production build locally |

## Project structure

- `src/App.tsx`: app state and auto-save
- `src/components/`: sidebar, editor, drawing canvas and dialogs
- `src/services/db.ts`: IndexedDB storage
- `src/services/export.ts`: PDF, PNG and Markdown export
- `src/utils/`: canvas and text rendering

## Deployment

The app is built with Vite and React for the `/notes-and-draw/` path (see `repoName` in `vite.config.ts`). The built files live on the `gh-pages` branch.
