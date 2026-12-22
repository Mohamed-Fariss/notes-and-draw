// Renders typed notes onto A4 canvases, for text jsPDF's built-in fonts can't draw.

export const CANVAS_FONT = "Inter, 'Segoe UI', Tahoma, Arial, sans-serif";

const PX_PER_MM = 8;
const PAGE_WIDTH = 210 * PX_PER_MM;
const PAGE_HEIGHT = 297 * PX_PER_MM;
const MARGIN = 20 * PX_PER_MM;
const LINE_HEIGHT = 6.5 * PX_PER_MM;
const HEADER_HEIGHT = 40 * PX_PER_MM;

// 1pt = 0.3528mm
const fontPx = (pt: number) => Math.round(pt * 0.3528 * PX_PER_MM);

// True when the text has characters outside what Helvetica in a PDF supports
export function needsCanvasText(text: string): boolean {
  return /[^\t\n\r\u0020-\u007e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]/.test(text);
}

// The first letter decides the direction, like dir="auto" in HTML
function isRightToLeft(text: string): boolean {
  const firstLetter = text.match(/\p{L}/u)?.[0];
  return Boolean(firstLetter && /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/.test(firstLetter));
}

function wrapLine(ctx: CanvasRenderingContext2D, line: string, maxWidth: number): string[] {
  const rows: string[] = [];
  let current = '';

  for (const token of line.split(/(\s+)/)) {
    if (ctx.measureText(current + token).width <= maxWidth) {
      current += token;
      continue;
    }
    if (current.trim()) rows.push(current.trimEnd());
    current = '';
    if (!token.trim()) continue;

    // Break words that are wider than the page
    for (const char of token) {
      if (current && ctx.measureText(current + char).width > maxWidth) {
        rows.push(current);
        current = '';
      }
      current += char;
    }
  }

  rows.push(current);
  return rows;
}

function drawRow(ctx: CanvasRenderingContext2D, text: string, y: number, rtl: boolean) {
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = rtl ? 'right' : 'left';
  ctx.fillText(text, rtl ? PAGE_WIDTH - MARGIN : MARGIN, y, PAGE_WIDTH - 2 * MARGIN);
}

export function renderTextToCanvases(
  title: string,
  subtitle: string,
  content: string
): HTMLCanvasElement[] {
  const canvases: HTMLCanvasElement[] = [];

  const newPage = (): CanvasRenderingContext2D => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_WIDTH;
    canvas.height = PAGE_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not supported');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
    ctx.font = `${fontPx(11)}px ${CANVAS_FONT}`;
    ctx.fillStyle = '#334155';
    canvases.push(canvas);
    return ctx;
  };

  let ctx = newPage();

  // Header
  const titleRtl = isRightToLeft(title);
  ctx.save();
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, PAGE_WIDTH, HEADER_HEIGHT);
  ctx.fillStyle = '#0f172a';
  ctx.font = `bold ${fontPx(22)}px ${CANVAS_FONT}`;
  drawRow(ctx, title, 24 * PX_PER_MM, titleRtl);
  ctx.fillStyle = '#64748b';
  ctx.font = `${fontPx(10)}px ${CANVAS_FONT}`;
  ctx.textAlign = titleRtl ? 'right' : 'left';
  ctx.direction = 'ltr';
  ctx.fillText(subtitle, titleRtl ? PAGE_WIDTH - MARGIN : MARGIN, 32 * PX_PER_MM);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(MARGIN, HEADER_HEIGHT, PAGE_WIDTH - 2 * MARGIN, 4);
  ctx.restore();

  // Body
  let y = 52 * PX_PER_MM;
  for (const line of content.split(/\r?\n/)) {
    const rtl = isRightToLeft(line);
    for (const row of wrapLine(ctx, line, PAGE_WIDTH - 2 * MARGIN)) {
      if (y > PAGE_HEIGHT - MARGIN) {
        ctx = newPage();
        y = 25 * PX_PER_MM;
      }
      drawRow(ctx, row, y, rtl);
      y += LINE_HEIGHT;
    }
  }

  return canvases;
}
