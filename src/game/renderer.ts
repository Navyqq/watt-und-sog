import { FloatingPopup, GameState, GRID_SIZE, LootType, StructureType, Tile } from './types';

// Elevation palette (-4 deep silt pit -> 0 wet flat -> +4 dry sand bank)
const HEIGHT_COLORS: Record<number, string> = {
  [-4]: '#354D52',
  [-3]: '#475D5C',
  [-2]: '#5E6D61',
  [-1]: '#7D8067',
  [0]: '#A4926E',
  [1]: '#BAA47C',
  [2]: '#CCB58B',
  [3]: '#DAC69F',
  [4]: '#E6D6B4',
};

export interface RenderOptions {
  hoverCell: { row: number; col: number } | null;
  focusCell: { row: number; col: number } | null;
  popups: FloatingPopup[];
  reducedMotion: boolean;
  timeSec: number;
}

export class BoardRenderer {
  private cellSize = 48;
  private pad = 8;
  private gap = 4;

  public resize(canvas: HTMLCanvasElement, cssWidth: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = Math.max(280, Math.floor(cssWidth));
    canvas.width = Math.floor(size * dpr);
    canvas.height = Math.floor(size * dpr);
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    this.pad = 10;
    this.gap = Math.max(3, Math.round(size * 0.008));
    this.cellSize = (size - this.pad * 2 - this.gap * (GRID_SIZE - 1)) / GRID_SIZE;
  }

  public hitTest(x: number, y: number): { row: number; col: number } | null {
    const step = this.cellSize + this.gap;
    const col = Math.floor((x - this.pad) / step);
    const row = Math.floor((y - this.pad) / step);
    if (row < 0 || row >= GRID_SIZE || col < 0 || col >= GRID_SIZE) return null;

    const localX = x - (this.pad + col * step);
    const localY = y - (this.pad + row * step);
    if (localX > this.cellSize || localY > this.cellSize) return null;
    return { row, col };
  }

  public render(canvas: HTMLCanvasElement, state: GameState, opts: RenderOptions): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = parseFloat(canvas.style.width) || canvas.width;
    ctx.clearRect(0, 0, size, size);

    // Subtle sea border cue at the bottom (South edge)
    ctx.fillStyle = '#E5DEC9';
    this.roundRect(ctx, 0, 0, size, size, 14);
    ctx.fill();

    // Draw grid tiles
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const tile = state.grid[r][c];
        this.drawTile(ctx, tile, state, opts);
      }
    }

    // Draw flood surge overlay from bottom (row 9) upward to top (row 0)
    if (state.phase === 'flood') {
      this.drawFloodOverlay(ctx, size, state, opts);
    }

    // Draw anchor protection halo when hovering/focusing an anchor or holding anchor tool
    const activeCell = opts.hoverCell ?? opts.focusCell;
    if (activeCell && state.phase === 'ebb') {
      const t = state.grid[activeCell.row][activeCell.col];
      if (state.selectedTool === 'anchor' || t.structure === 'anchor') {
        this.drawAnchorReach(ctx, activeCell.row, activeCell.col);
      }
    }

    // Draw floating feedback popups
    this.drawPopups(ctx, opts.popups, opts.reducedMotion);
  }

  private tileRect(row: number, col: number): { x: number; y: number; s: number } {
    const step = this.cellSize + this.gap;
    return {
      x: this.pad + col * step,
      y: this.pad + row * step,
      s: this.cellSize,
    };
  }

  private drawTile(ctx: CanvasRenderingContext2D, tile: Tile, state: GameState, opts: RenderOptions): void {
    const { x, y, s } = this.tileRect(tile.row, tile.col);
    const radius = Math.max(4, s * 0.14);

    // Base height fill
    ctx.fillStyle = HEIGHT_COLORS[tile.height] ?? '#A4926E';
    this.roundRect(ctx, x, y, s, s, radius);
    ctx.fill();

    // Subtle top highlight for raised banks or inner shadow for deep pits
    if (tile.height > 0) {
      ctx.strokeStyle = 'rgba(255, 252, 242, 0.45)';
      ctx.lineWidth = 1.5;
      this.roundRect(ctx, x + 1, y + 1, s - 2, s - 2, radius - 1);
      ctx.stroke();
    } else if (tile.height < 0) {
      ctx.strokeStyle = 'rgba(18, 32, 36, 0.36)';
      ctx.lineWidth = 1.5;
      this.roundRect(ctx, x + 1, y + 1, s - 2, s - 2, radius - 1);
      ctx.stroke();
    }

    // Flow arrow preview for strong channels (non-color-only: chevron direction + thickness)
    if (tile.predictedFlow >= 1.75) {
      this.drawFlowArrow(ctx, x, y, s, tile.predictedFlow, opts.timeSec, opts.reducedMotion);
    }

    // Structure
    if (tile.structure !== 'none') {
      this.drawStructure(ctx, x, y, s, tile.structure, tile.atRisk, opts.timeSec, opts.reducedMotion);
    }

    // Loot
    if (tile.loot !== 'none') {
      this.drawLoot(ctx, x, y, s, tile.loot, opts.timeSec, opts.reducedMotion);
    }

    // Height number label (always readable regardless of color)
    const fontSize = Math.max(9, Math.round(s * 0.22));
    ctx.font = `600 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = tile.height <= -2 ? 'rgba(244, 240, 232, 0.82)' : 'rgba(24, 35, 41, 0.62)';
    const hLabel = tile.height > 0 ? `+${tile.height}` : `${tile.height}`;
    ctx.fillText(hLabel, x + s * 0.1, y + s * 0.08);

    // At-risk badge (pulsing dashed frame + !)
    if (tile.atRisk) {
      const pulse = opts.reducedMotion ? 0.9 : 0.6 + 0.4 * Math.sin(opts.timeSec * 6);
      ctx.save();
      ctx.strokeStyle = `rgba(217, 78, 52, ${pulse})`;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 3]);
      this.roundRect(ctx, x + 1.5, y + 1.5, s - 3, s - 3, radius);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#D94E34';
      ctx.beginPath();
      ctx.arc(x + s - s * 0.18, y + s * 0.18, s * 0.13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFDF9';
      ctx.font = `700 ${Math.max(9, Math.round(s * 0.2))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', x + s - s * 0.18, y + s * 0.19);
    }

    // Hover / keyboard focus outline
    const isHover = opts.hoverCell?.row === tile.row && opts.hoverCell?.col === tile.col;
    const isFocus = opts.focusCell?.row === tile.row && opts.focusCell?.col === tile.col;
    if ((isHover || isFocus) && state.phase === 'ebb') {
      ctx.strokeStyle = isFocus ? '#182329' : 'rgba(24, 35, 41, 0.72)';
      ctx.lineWidth = isFocus ? 2.5 : 2;
      this.roundRect(ctx, x + 1, y + 1, s - 2, s - 2, radius);
      ctx.stroke();
    }
  }

  private drawFlowArrow(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    s: number,
    flow: number,
    timeSec: number,
    reducedMotion: boolean,
  ): void {
    const offset = reducedMotion ? 0 : ((timeSec * 14) % (s * 0.18)) - s * 0.09;
    const cx = x + s * 0.8;
    const cy = y + s * 0.78 - offset;
    ctx.save();
    ctx.strokeStyle = flow >= 2.7 ? 'rgba(217, 78, 52, 0.82)' : 'rgba(184, 122, 20, 0.68)';
    ctx.lineWidth = flow >= 2.7 ? 2.2 : 1.7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.1, cy + s * 0.07);
    ctx.lineTo(cx, cy - s * 0.05);
    ctx.lineTo(cx + s * 0.1, cy + s * 0.07);
    ctx.stroke();
    ctx.restore();
  }

  private drawStructure(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    s: number,
    structure: Exclude<StructureType, 'none'>,
    atRisk: boolean,
    timeSec: number,
    reducedMotion: boolean,
  ): void {
    const cx = x + s * 0.5;
    const cy = y + s * 0.54;
    ctx.save();

    switch (structure) {
      case 'trap': {
        // Simple woven diamond basket
        const r = s * 0.26;
        ctx.fillStyle = atRisk ? 'rgba(217, 78, 52, 0.2)' : 'rgba(24, 35, 41, 0.14)';
        ctx.strokeStyle = atRisk ? '#B9382C' : '#2E261E';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx + r, cy);
        ctx.lineTo(cx, cy + r);
        ctx.lineTo(cx - r, cy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Cross weave
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.55, cy - r * 0.55);
        ctx.lineTo(cx + r * 0.55, cy + r * 0.55);
        ctx.moveTo(cx + r * 0.55, cy - r * 0.55);
        ctx.lineTo(cx - r * 0.55, cy + r * 0.55);
        ctx.stroke();
        break;
      }

      case 'wall': {
        // Horizontal breakwater beam + 3 posts
        const w = s * 0.68;
        const h = s * 0.22;
        ctx.fillStyle = '#4B3E33';
        this.roundRect(ctx, cx - w / 2, cy - h / 2, w, h, 4);
        ctx.fill();
        ctx.fillStyle = '#736151';
        for (const dx of [-0.22, 0, 0.22]) {
          ctx.beginPath();
          ctx.arc(cx + s * dx, cy, s * 0.06, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'anchor': {
        // Crisp dark anchor cross-stake
        ctx.strokeStyle = '#182329';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx, cy - s * 0.24);
        ctx.lineTo(cx, cy + s * 0.22);
        ctx.moveTo(cx - s * 0.18, cy - s * 0.1);
        ctx.lineTo(cx + s * 0.18, cy - s * 0.1);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy + s * 0.08, s * 0.18, 0.2, Math.PI - 0.2);
        ctx.stroke();
        break;
      }

      case 'siphon': {
        // Brass/teal ring + rotating turbine blade
        ctx.fillStyle = '#1E5B69';
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.26, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#F2EDE4';
        ctx.lineWidth = 2;
        const angle = reducedMotion ? 0 : timeSec * 2.8;
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = angle + (i * Math.PI * 2) / 3;
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * s * 0.19, cy + Math.sin(a) * s * 0.19);
        }
        ctx.stroke();
        break;
      }
    }

    ctx.restore();
  }

  private drawLoot(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    s: number,
    loot: Exclude<LootType, 'none'>,
    timeSec: number,
    reducedMotion: boolean,
  ): void {
    const bob = reducedMotion ? 0 : Math.sin(timeSec * 3.5 + x * 0.1) * s * 0.03;
    const cx = x + s * 0.5;
    const cy = y + s * 0.56 + bob;
    ctx.save();

    switch (loot) {
      case 'clam':
        ctx.fillStyle = '#F7F1E3';
        ctx.strokeStyle = '#3B342B';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy + s * 0.04, s * 0.17, Math.PI, 0);
        ctx.lineTo(cx, cy + s * 0.14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;

      case 'scrap':
        ctx.translate(cx, cy);
        ctx.rotate(-0.35);
        ctx.fillStyle = '#8C5E3C';
        ctx.strokeStyle = '#2E2219';
        ctx.lineWidth = 1.5;
        this.roundRect(ctx, -s * 0.2, -s * 0.08, s * 0.4, s * 0.16, 3);
        ctx.fill();
        ctx.stroke();
        break;

      case 'amber':
        ctx.fillStyle = '#E09224';
        ctx.strokeStyle = '#5B3408';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx, cy - s * 0.19);
        ctx.lineTo(cx + s * 0.17, cy);
        ctx.lineTo(cx, cy + s * 0.19);
        ctx.lineTo(cx - s * 0.17, cy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;

      case 'relic':
        ctx.fillStyle = '#2A7B6F';
        ctx.strokeStyle = '#F7F1E3';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#F7F1E3';
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.07, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'glow':
        ctx.fillStyle = '#48C9D8';
        ctx.strokeStyle = '#123B45';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
    }

    ctx.restore();
  }

  private drawAnchorReach(ctx: CanvasRenderingContext2D, row: number, col: number): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(42, 123, 111, 0.78)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    for (const [dr, dc] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const nr = row + dr;
      const nc = col + dc;
      if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
        const { x, y, s } = this.tileRect(nr, nc);
        this.roundRect(ctx, x + 2, y + 2, s - 4, s - 4, 6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawFloodOverlay(
    ctx: CanvasRenderingContext2D,
    size: number,
    state: GameState,
    opts: RenderOptions,
  ): void {
    // Water surges up from bottom (p=0 -> y=size) to top (p=0.88 -> y=0) then recedes slightly
    const p = state.floodProgress;
    const surge = p < 0.85 ? p / 0.85 : 1 - (p - 0.85) / 0.15 * 0.18;
    const waterY = size * (1 - surge);

    ctx.save();
    this.roundRect(ctx, 0, 0, size, size, 14);
    ctx.clip();

    ctx.fillStyle = 'rgba(20, 72, 92, 0.58)';
    ctx.fillRect(0, waterY, size, size - waterY);

    // Foam crest line
    ctx.strokeStyle = 'rgba(242, 237, 228, 0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    const waveAmp = opts.reducedMotion ? 0 : 3.5;
    for (let x = 0; x <= size; x += 12) {
      const wy = waterY + Math.sin(x * 0.04 + opts.timeSec * 7) * waveAmp;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawPopups(ctx: CanvasRenderingContext2D, popups: FloatingPopup[], reducedMotion: boolean): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = Math.max(11, Math.round(this.cellSize * 0.27));
    ctx.font = `700 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;

    for (const p of popups) {
      const { x, y, s } = this.tileRect(p.row, p.col);
      const lift = reducedMotion ? 0 : p.age * s * 0.55;
      const alpha = Math.max(0, 1 - p.age);

      let color = '#182329';
      if (p.tone === 'good') color = '#175E54';
      else if (p.tone === 'pearl') color = '#0F6275';
      else if (p.tone === 'warn') color = '#B9382C';
      else if (p.tone === 'silt') color = '#594836';

      ctx.globalAlpha = alpha;
      const px = x + s * 0.5;
      const py = y + s * 0.35 - lift;

      ctx.strokeStyle = 'rgba(247, 243, 235, 0.94)';
      ctx.lineWidth = 3.5;
      ctx.strokeText(p.text, px, py);
      ctx.fillStyle = color;
      ctx.fillText(p.text, px, py);
    }
    ctx.restore();
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }
}
