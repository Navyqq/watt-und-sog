import './style.css';
import { sound } from './game/audio';
import {
  applyTileAction,
  buyUpgrade,
  createInitialState,
  deserializeState,
  getProsperityMultiplier,
  getUpgradeCost,
  SAVE_STORAGE_KEY,
  serializeState,
  startFlood,
  stepSimulation,
  STRUCTURE_LABELS,
  TIDE_EVENTS,
  UPGRADE_DEFS,
} from './game/engine';
import { BoardRenderer } from './game/renderer';
import { FloatingPopup, GRID_SIZE, ToolId } from './game/types';

const TOOL_ORDER: ToolId[] = ['dig', 'fill', 'trap', 'wall', 'anchor', 'siphon', 'demolish'];

function initApp(): void {
  const savedRaw = localStorage.getItem(SAVE_STORAGE_KEY);
  let state = (savedRaw ? deserializeState(savedRaw) : null) ?? createInitialState();
  sound.muted = state.muted;

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const canvasShell = document.getElementById('canvas-shell') as HTMLElement;
  const renderer = new BoardRenderer();

  // DOM refs
  const tideBadge = document.getElementById('tide-badge')!;
  const resShells = document.getElementById('res-shells')!;
  const resSilt = document.getElementById('res-silt')!;
  const resPearls = document.getElementById('res-pearls')!;
  const resBonus = document.getElementById('res-bonus')!;
  const phasePill = document.getElementById('phase-pill')!;
  const eventName = document.getElementById('event-name')!;
  const eventDesc = document.getElementById('event-desc')!;
  const phaseTimer = document.getElementById('phase-timer')!;
  const phaseProgress = document.getElementById('phase-progress')!;
  const callFloodBtn = document.getElementById('btn-call-flood') as HTMLButtonElement;
  const tileInspector = document.getElementById('tile-inspector')!;
  const statusBanner = document.getElementById('status-banner')!;
  const nextEventChip = document.getElementById('next-event-chip')!;
  const directiveLabel = document.getElementById('directive-label')!;
  const directiveBar = document.getElementById('directive-bar')!;
  const directiveCount = document.getElementById('directive-count')!;
  const directiveReward = document.getElementById('directive-reward')!;
  const upgradeList = document.getElementById('upgrade-list')!;
  const muteBtn = document.getElementById('btn-mute') as HTMLButtonElement;
  const helpBtn = document.getElementById('btn-help') as HTMLButtonElement;
  const resetBtn = document.getElementById('btn-reset') as HTMLButtonElement;
  const helpDialog = document.getElementById('help-dialog') as HTMLDialogElement;
  const resetDialog = document.getElementById('reset-dialog') as HTMLDialogElement;
  const toolButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.tool-btn'));

  let hoverCell: { row: number; col: number } | null = null;
  let focusCell: { row: number; col: number } | null = null;
  let isPointerPainting = false;
  let lastPaintedKey = '';
  let popupId = 1;
  const popups: FloatingPopup[] = [];

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = motionQuery.matches;
  motionQuery.addEventListener('change', (e) => {
    reducedMotion = e.matches;
  });

  function spawnPopup(row: number, col: number, text: string, tone: FloatingPopup['tone']): void {
    popups.push({ id: popupId++, row, col, text, tone, age: 0 });
    if (popups.length > 40) popups.shift();
  }

  function saveGame(): void {
    try {
      localStorage.setItem(SAVE_STORAGE_KEY, serializeState(state));
    } catch {
      // Ignore quota errors
    }
  }

  function resizeBoard(): void {
    const avail = Math.min(540, Math.max(280, canvasShell.clientWidth - 4));
    renderer.resize(canvas, avail);
  }

  const resizeObserver = new ResizeObserver(() => resizeBoard());
  resizeObserver.observe(canvasShell);
  resizeBoard();

  function selectTool(tool: ToolId): void {
    state.selectedTool = tool;
    for (const btn of toolButtons) {
      btn.classList.toggle('is-active', btn.dataset.tool === tool);
    }
  }

  for (const btn of toolButtons) {
    btn.addEventListener('click', () => {
      const tool = btn.dataset.tool as ToolId | undefined;
      if (tool) selectTool(tool);
    });
  }

  function updateInspector(): void {
    const cell = hoverCell ?? focusCell;
    if (!cell) {
      tileInspector.textContent = 'Fahre über ein Feld für Details · Küste (Süden) liegt unten';
      return;
    }
    const t = state.grid[cell.row][cell.col];
    const hStr = t.height > 0 ? `+${t.height}` : `${t.height}`;
    const structStr = t.structure === 'none' ? 'Frei' : STRUCTURE_LABELS[t.structure];
    const riskStr = t.atRisk ? 'GEFÄHRDET!' : t.structure !== 'none' ? `Stabil (${t.stability.toFixed(1)})` : '';
    tileInspector.textContent = `Feld (${cell.row + 1},${cell.col + 1}) · Höhe ${hStr} · Sog ${t.predictedFlow.toFixed(1)} · ${structStr}${riskStr ? ` · ${riskStr}` : ''}`;
  }

  function renderUI(): void {
    const ev = TIDE_EVENTS[state.currentEvent];
    const nextEv = TIDE_EVENTS[state.nextEvent];
    const bonusPct = Math.round((getProsperityMultiplier(state.tideNumber) - 1) * 100);

    tideBadge.textContent = `Tide #${state.tideNumber}`;
    resShells.textContent = String(state.shells);
    resSilt.textContent = String(state.silt);
    resPearls.textContent = String(state.pearls);
    resBonus.textContent = `+${bonusPct}%`;

    const isFlood = state.phase === 'flood';
    phasePill.textContent = isFlood ? 'FLUT' : 'EBBE';
    phasePill.classList.toggle('is-flood', isFlood);
    phaseProgress.classList.toggle('is-flood', isFlood);

    eventName.textContent = ev.name;
    eventDesc.textContent = ev.shortDesc;
    phaseTimer.textContent = `${state.phaseTimer.toFixed(1)}s`;
    const ratio = Math.max(0, Math.min(1, state.phaseTimer / Math.max(0.1, state.phaseDuration)));
    phaseProgress.style.transform = `scaleX(${isFlood ? 1 - ratio : ratio})`;
    callFloodBtn.disabled = isFlood;

    nextEventChip.textContent = `Nächste: ${nextEv.name}`;
    directiveLabel.textContent = state.directive.label;
    const dirPct = Math.min(100, Math.round((state.directive.progress / state.directive.target) * 100));
    directiveBar.style.inlineSize = `${dirPct}%`;
    directiveCount.textContent = `${state.directive.progress} / ${state.directive.target}`;
    directiveReward.textContent = `+${state.directive.rewardPearls}P +${state.directive.rewardShells}M`;

    statusBanner.textContent = state.lastSummary;
    muteBtn.textContent = state.muted ? 'Ton: Aus' : 'Ton: An';
    muteBtn.setAttribute('aria-pressed', String(state.muted));

    renderUpgrades();
    updateInspector();
  }

  function renderUpgrades(): void {
    upgradeList.textContent = '';
    for (const def of UPGRADE_DEFS) {
      const level = state.upgrades[def.id];
      const maxed = level >= def.maxLevel;
      const cost = getUpgradeCost(def, level);

      const li = document.createElement('li');
      li.className = 'upgrade-item';

      const info = document.createElement('div');
      info.className = 'upgrade-info';

      const title = document.createElement('div');
      title.className = 'upgrade-title';
      title.textContent = `${def.name} (${level}/${def.maxLevel})`;

      const desc = document.createElement('div');
      desc.className = 'upgrade-desc';
      desc.textContent = def.desc;

      info.append(title, desc);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-primary upgrade-buy';
      btn.textContent = maxed ? 'MAX' : `${cost} P`;
      btn.disabled = maxed || state.pearls < cost;
      btn.setAttribute('aria-label', `${def.name} verbessern für ${cost} Perlen`);
      btn.addEventListener('click', () => {
        if (buyUpgrade(state, def.id)) {
          sound.play('upgrade');
          state.lastSummary = `${def.name} auf Stufe ${state.upgrades[def.id]} verbessert!`;
          saveGame();
          renderUI();
        }
      });

      li.append(info, btn);
      upgradeList.append(li);
    }
  }

  function handleTileInteraction(row: number, col: number, toolOverride?: ToolId): void {
    const res = applyTileAction(state, row, col, toolOverride);
    if (res.sound) sound.play(res.sound);
    if (res.directiveCompleted) sound.play('directive');
    if (res.popupText && res.popupTone) {
      spawnPopup(row, col, res.popupText, res.popupTone);
    }
    if (res.message) {
      state.lastSummary = res.message;
    }
    if (res.changed) {
      saveGame();
    }
    renderUI();
  }

  function cellFromPointer(e: PointerEvent): { row: number; col: number } | null {
    const rect = canvas.getBoundingClientRect();
    return renderer.hitTest(e.clientX - rect.left, e.clientY - rect.top);
  }

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    const cell = cellFromPointer(e);
    if (!cell) return;
    canvas.setPointerCapture(e.pointerId);
    isPointerPainting = true;
    hoverCell = cell;
    lastPaintedKey = `${cell.row},${cell.col}`;
    const override: ToolId | undefined = e.button === 2 ? 'demolish' : undefined;
    handleTileInteraction(cell.row, cell.col, override);
  });

  canvas.addEventListener('pointermove', (e) => {
    const cell = cellFromPointer(e);
    hoverCell = cell;
    updateInspector();
    if (!isPointerPainting || !cell) return;
    const key = `${cell.row},${cell.col}`;
    if (key !== lastPaintedKey) {
      lastPaintedKey = key;
      // Allow smooth drag-painting for dig, fill, and structures
      handleTileInteraction(cell.row, cell.col);
    }
  });

  const endPaint = (): void => {
    isPointerPainting = false;
    lastPaintedKey = '';
  };
  canvas.addEventListener('pointerup', endPaint);
  canvas.addEventListener('pointercancel', endPaint);
  canvas.addEventListener('pointerleave', () => {
    hoverCell = null;
    updateInspector();
  });

  // Keyboard grid navigation on canvas
  canvas.addEventListener('focus', () => {
    if (!focusCell) focusCell = { row: 5, col: 4 };
    updateInspector();
  });
  canvas.addEventListener('blur', () => {
    focusCell = null;
    updateInspector();
  });
  canvas.addEventListener('keydown', (e) => {
    if (!focusCell) focusCell = { row: 5, col: 4 };
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusCell = { row: Math.max(0, focusCell.row - 1), col: focusCell.col };
      updateInspector();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusCell = { row: Math.min(GRID_SIZE - 1, focusCell.row + 1), col: focusCell.col };
      updateInspector();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusCell = { row: focusCell.row, col: Math.max(0, focusCell.col - 1) };
      updateInspector();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusCell = { row: focusCell.row, col: Math.min(GRID_SIZE - 1, focusCell.col + 1) };
      updateInspector();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleTileInteraction(focusCell.row, focusCell.col);
    }
  });

  // Global tool shortcuts 1-7 and F to call flood
  window.addEventListener('keydown', (e) => {
    if (helpDialog.open || resetDialog.open) return;
    if (e.key >= '1' && e.key <= '7') {
      const idx = Number(e.key) - 1;
      if (TOOL_ORDER[idx]) selectTool(TOOL_ORDER[idx]);
    } else if (e.key.toLowerCase() === 'f' && state.phase === 'ebb') {
      startFlood(state, true);
      sound.play('flood');
      renderUI();
    }
  });

  callFloodBtn.addEventListener('click', () => {
    if (state.phase === 'ebb') {
      startFlood(state, true);
      sound.play('flood');
      renderUI();
    }
  });

  muteBtn.addEventListener('click', () => {
    state.muted = !state.muted;
    sound.muted = state.muted;
    saveGame();
    renderUI();
  });

  helpBtn.addEventListener('click', () => helpDialog.showModal());
  resetBtn.addEventListener('click', () => resetDialog.showModal());

  resetDialog.addEventListener('close', () => {
    const choice = resetDialog.returnValue;
    resetDialog.returnValue = '';
    if (choice === 'confirm') {
      localStorage.removeItem(SAVE_STORAGE_KEY);
      state = createInitialState();
      state.muted = sound.muted;
      popups.length = 0;
      selectTool('dig');
      saveGame();
      renderUI();
    }
  });

  // Progressive enhancement fallback for browsers lacking <dialog closedby="any">
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (ev: PointerEvent, dlg: HTMLDialogElement): boolean => {
      const r = dlg.getBoundingClientRect();
      return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
    };
    for (const dlg of [helpDialog, resetDialog]) {
      let pressedOutside = false;
      dlg.addEventListener('pointerdown', (ev) => {
        pressedOutside = outside(ev, dlg);
      });
      dlg.addEventListener('pointerup', (ev) => {
        if (pressedOutside && outside(ev, dlg)) dlg.close();
      });
    }
  }

  // Animation loop with offscreen/hidden pausing per Modern Web Guidance
  let rafId = 0;
  let lastTime = performance.now();
  let isOffscreen = false;
  let uiAccum = 0;

  function frame(now: number): void {
    rafId = 0;
    if (document.hidden || isOffscreen) return;

    const dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;

    const prevPhase = state.phase;
    const stepRes = stepSimulation(state, dt);

    if (prevPhase === 'ebb' && state.phase === 'flood') {
      sound.play('flood');
      renderUI();
    }

    for (const o of stepRes.resolvedTiles) {
      if (o.washedAway) {
        spawnPopup(o.row, o.col, 'WEGGESPÜLT!', 'warn');
        sound.play('washout');
      } else if (o.pearlsGained > 0) {
        spawnPopup(o.row, o.col, `+${o.shellsGained}M +${o.pearlsGained}P`, 'pearl');
      } else if (o.shellsGained > 0) {
        spawnPopup(o.row, o.col, `+${o.shellsGained}M`, 'good');
      } else if (o.eroded) {
        spawnPopup(o.row, o.col, 'Erosion -1', 'warn');
      } else if (o.deposited) {
        spawnPopup(o.row, o.col, '+1 Schlick', 'silt');
      }
    }

    if (stepRes.directiveCompleted) {
      sound.play('directive');
    }

    if (stepRes.completedFlood) {
      saveGame();
      renderUI();
    }

    // Update popups
    for (let i = popups.length - 1; i >= 0; i--) {
      popups[i].age += dt * 1.15;
      if (popups[i].age >= 1) {
        popups.splice(i, 1);
      }
    }

    // Update timer display smoothly (~10 Hz)
    uiAccum += dt;
    if (uiAccum >= 0.1) {
      uiAccum = 0;
      phaseTimer.textContent = `${state.phaseTimer.toFixed(1)}s`;
      const ratio = Math.max(0, Math.min(1, state.phaseTimer / Math.max(0.1, state.phaseDuration)));
      phaseProgress.style.transform = `scaleX(${state.phase === 'flood' ? 1 - ratio : ratio})`;
      if (stepRes.resolvedTiles.length > 0) {
        resShells.textContent = String(state.shells);
        resSilt.textContent = String(state.silt);
        resPearls.textContent = String(state.pearls);
      }
    }

    renderer.render(canvas, state, {
      hoverCell,
      focusCell,
      popups,
      reducedMotion,
      timeSec: now / 1000,
    });

    rafId = requestAnimationFrame(frame);
  }

  function startLoop(): void {
    if (!rafId && !document.hidden && !isOffscreen) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(frame);
    }
  }

  function stopLoop(): void {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      saveGame();
      stopLoop();
    } else {
      startLoop();
    }
  });

  canvasShell.addEventListener('contentvisibilityautostatechange', (e: Event) => {
    const ev = e as Event & { skipped?: boolean };
    isOffscreen = Boolean(ev.skipped);
    if (isOffscreen) stopLoop();
    else startLoop();
  });

  renderUI();
  startLoop();
}

initApp();
