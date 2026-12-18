import { useCallback, useEffect, useRef, useState } from 'react';
import type { Side } from '../../core/types';
import { FORMATIONS } from '../../engine/formations';
import type { FormationSlot } from '../../engine/formations';
import type { ClubRef, LiveEvent, LiveMatchView, LivePlayerView, LiveTeamView } from '../../worker/views';
import { usePrefs } from '../app/prefs';

const PITCH_LENGTH = 105;
const PITCH_WIDTH = 68;
const MAX_WIDTH = 760;
const GOAL_DEPTH_M = 2.4;
const GOAL_WIDTH_M = 7.32;
const GOAL_BALL_OFFSET = ((GOAL_DEPTH_M * 0.5) / PITCH_LENGTH) * 100;
const CLASH_THRESHOLD = 90;

interface Point {
  x: number;
  y: number;
}

interface FieldRect {
  x: number;
  y: number;
  w: number;
  h: number;
  scale: number;
}

interface PitchTheme {
  raised: string;
  line: string;
  ink: string;
  fontFamily: string;
}

interface KitColors {
  fill: string;
  outline: string;
}

interface PlayerDot {
  player: LivePlayerView;
  side: Side;
  cx: number;
  cy: number;
  kit: KitColors;
}

interface BallAnim {
  from: Point;
  via?: Point;
  to: Point;
  startTime: number;
  duration: number;
}

interface AnimState {
  ball: Point;
  anim: BallAnim | null;
  rafId: number | null;
  lastEvent: LiveEvent | undefined;
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const easeInOut = (t: number): number => 0.5 * (1 - Math.cos(Math.PI * clamp(t, 0, 1)));

function lastName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts[parts.length - 1] ?? fullName;
}

function parseRgb(color: string): readonly [number, number, number] | null {
  const trimmed = color.trim();
  const raw = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  if (/^[0-9a-f]{3}$/i.test(raw)) {
    return [
      Number.parseInt(raw.charAt(0).repeat(2), 16),
      Number.parseInt(raw.charAt(1).repeat(2), 16),
      Number.parseInt(raw.charAt(2).repeat(2), 16),
    ];
  }
  if (/^[0-9a-f]{6}$/i.test(raw)) {
    return [
      Number.parseInt(raw.slice(0, 2), 16),
      Number.parseInt(raw.slice(2, 4), 16),
      Number.parseInt(raw.slice(4, 6), 16),
    ];
  }
  const rgb = /^rgb\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(trimmed);
  if (rgb && rgb[1] && rgb[2] && rgb[3]) {
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  }
  return null;
}

function colorsAreClose(a: string, b: string): boolean {
  const rgbA = parseRgb(a);
  const rgbB = parseRgb(b);
  if (!rgbA || !rgbB) return false;
  return Math.hypot(rgbA[0] - rgbB[0], rgbA[1] - rgbB[1], rgbA[2] - rgbB[2]) < CLASH_THRESHOLD;
}

function resolveTeamKits(home: ClubRef, away: ClubRef): { home: KitColors; away: KitColors } {
  const clash = colorsAreClose(home.colors.primary, away.colors.primary);
  return {
    home: { fill: home.colors.primary, outline: home.colors.secondary },
    away: clash
      ? { fill: away.colors.secondary, outline: away.colors.primary }
      : { fill: away.colors.primary, outline: away.colors.secondary },
  };
}

function readTheme(): PitchTheme {
  const rootStyle = getComputedStyle(document.documentElement);
  const bodyStyle = getComputedStyle(document.body);
  return {
    raised: rootStyle.getPropertyValue('--raised').trim() || 'rgb(34 48 60)',
    line: rootStyle.getPropertyValue('--line').trim() || 'rgb(49 66 79)',
    ink: rootStyle.getPropertyValue('--ink').trim() || 'rgb(238 242 238)',
    fontFamily: bodyStyle.fontFamily || 'sans-serif',
  };
}

function getFieldRect(width: number, height: number): FieldRect {
  const scale = Math.min((width * 0.92) / PITCH_LENGTH, (height * 0.92) / PITCH_WIDTH);
  const w = PITCH_LENGTH * scale;
  const h = PITCH_WIDTH * scale;
  return { x: (width - w) * 0.5, y: (height - h) * 0.5, w, h, scale };
}

function drawPitch(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rect: FieldRect,
  theme: PitchTheme,
): void {
  const { x, y, w, h, scale } = rect;
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;

  ctx.fillStyle = theme.raised;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = theme.line;
  ctx.fillStyle = theme.line;
  ctx.lineWidth = Math.max(1.25, scale * 0.22);

  ctx.strokeRect(x, y, w, h);

  ctx.beginPath();
  ctx.moveTo(cx, y);
  ctx.lineTo(cx, y + h);
  ctx.stroke();

  const circleR = 9.15 * scale;
  ctx.beginPath();
  ctx.arc(cx, cy, circleR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(2, scale * 0.35), 0, Math.PI * 2);
  ctx.fill();

  const paW = 16.5 * scale;
  const paH = 40.32 * scale;
  const paY = cy - paH * 0.5;
  ctx.strokeRect(x, paY, paW, paH);
  ctx.strokeRect(x + w - paW, paY, paW, paH);

  const gaW = 5.5 * scale;
  const gaH = 18.32 * scale;
  const gaY = cy - gaH * 0.5;
  ctx.strokeRect(x, gaY, gaW, gaH);
  ctx.strokeRect(x + w - gaW, gaY, gaW, gaH);

  const spotOffset = 11 * scale;
  const spotR = Math.max(1.8, scale * 0.32);
  ctx.beginPath();
  ctx.arc(x + spotOffset, cy, spotR, 0, Math.PI * 2);
  ctx.arc(x + w - spotOffset, cy, spotR, 0, Math.PI * 2);
  ctx.fill();

  const arcAngle = Math.acos((16.5 - 11) / 9.15);
  ctx.beginPath();
  ctx.arc(x + spotOffset, cy, circleR, -arcAngle, arcAngle);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + w - spotOffset, cy, circleR, Math.PI - arcAngle, Math.PI + arcAngle);
  ctx.stroke();

  const goalW = GOAL_DEPTH_M * scale;
  const goalH = GOAL_WIDTH_M * scale;
  const goalY = cy - goalH * 0.5;
  ctx.lineWidth = Math.max(1.5, scale * 0.3);
  ctx.strokeRect(x - goalW, goalY, goalW, goalH);
  ctx.strokeRect(x + w, goalY, goalW, goalH);
}

function playerPitchPoint(slot: FormationSlot, player: LivePlayerView, side: Side, ball: Point): Point {
  const isGk = slot.position === 'GK' || player.position === 'GK';
  const bx = clamp(ball.x, 0, 100);
  const by = clamp(ball.y, 0, 100);
  const shiftX = ((bx - 50) / 50) * (isGk ? 3 : 14);
  const shiftY = ((by - 50) / 50) * (isGk ? 3 : 8);

  const ownX = isGk ? 5 : 8 + clamp((slot.x - 4) / 80, 0, 1) * 54;
  const baseX = side === 'home' ? ownX : 100 - ownX;
  const baseY = side === 'home' ? slot.y : 100 - slot.y;

  return {
    x: clamp(baseX + shiftX, 2, 98),
    y: clamp(baseY + shiftY, 3, 97),
  };
}

function buildTeamDots(
  team: LiveTeamView,
  side: Side,
  ball: Point,
  rect: FieldRect,
  kit: KitColors,
): PlayerDot[] {
  const slots = FORMATIONS[team.tactics.formation];
  if (!slots) return [];
  const bySlot = new Map(slots.map((s) => [s.slot, s]));
  const dots: PlayerDot[] = [];
  for (const player of team.players) {
    const slot = bySlot.get(player.slot);
    if (!slot) continue;
    const pt = playerPitchPoint(slot, player, side, ball);
    dots.push({
      player,
      side,
      cx: rect.x + (pt.x / 100) * rect.w,
      cy: rect.y + (pt.y / 100) * rect.h,
      kit,
    });
  }
  return dots;
}

function drawPlayerDot(ctx: CanvasRenderingContext2D, dot: PlayerDot, radius: number, theme: PitchTheme): void {
  ctx.beginPath();
  ctx.arc(dot.cx, dot.cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = dot.kit.fill;
  ctx.fill();
  ctx.lineWidth = Math.max(1.25, radius * 0.2);
  ctx.strokeStyle = dot.kit.outline;
  ctx.stroke();

  if (dot.side === 'away') {
    ctx.beginPath();
    ctx.arc(dot.cx, dot.cy, radius + 1.5, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = theme.ink;
    ctx.stroke();
  }
}

function drawPlayerLabel(
  ctx: CanvasRenderingContext2D,
  name: string,
  cx: number,
  cy: number,
  clearance: number,
  width: number,
  height: number,
  theme: PitchTheme,
): void {
  ctx.save();
  ctx.font = `600 12px ${theme.fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.lineWidth = 3;
  ctx.strokeStyle = theme.raised;
  ctx.fillStyle = theme.ink;

  const pad = 4;
  const maxWidth = Math.max(20, width - pad * 2);
  const measured = Math.min(ctx.measureText(name).width, maxWidth);
  const tx = clamp(cx, pad + measured * 0.5, width - pad - measured * 0.5);
  const aboveY = cy - clearance - 4;
  const ty = clamp(aboveY < 14 ? cy + clearance + 15 : aboveY, 14, height - pad);

  ctx.strokeText(name, tx, ty, maxWidth);
  ctx.fillText(name, tx, ty, maxWidth);
  ctx.restore();
}

function drawBall(ctx: CanvasRenderingContext2D, rect: FieldRect, ball: Point, width: number): void {
  const bx = rect.x + (ball.x / 100) * rect.w;
  const by = rect.y + (ball.y / 100) * rect.h;
  const r = Math.max(3.5, width * 0.0085);

  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  ctx.fillStyle = 'white';
  ctx.fill();
  ctx.lineWidth = Math.max(1.25, r * 0.3);
  ctx.strokeStyle = 'black';
  ctx.stroke();
}

function renderPitch(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  match: LiveMatchView,
  event: LiveEvent | undefined,
  ball: Point,
): void {
  const theme = readTheme();
  const rect = getFieldRect(width, height);
  drawPitch(ctx, width, height, rect, theme);

  const kits = resolveTeamKits(match.fixture.home, match.fixture.away);
  const baseRadius = Math.max(5, width * 0.015);
  const activeId = event?.playerId;

  const dots = [
    ...buildTeamDots(match.home, 'home', ball, rect, kits.home),
    ...buildTeamDots(match.away, 'away', ball, rect, kits.away),
  ];

  let activeDot: PlayerDot | undefined;
  for (const dot of dots) {
    if (activeId !== undefined && dot.player.id === activeId) {
      activeDot = dot;
      continue;
    }
    drawPlayerDot(ctx, dot, baseRadius, theme);
  }

  const activeRadius = baseRadius * 1.35;
  if (activeDot) {
    drawPlayerDot(ctx, activeDot, activeRadius, theme);
  }

  drawBall(ctx, rect, ball, width);

  if (activeDot) {
    const labelText = lastName(event?.player ?? activeDot.player.name);
    if (labelText) {
      const clearance = activeDot.side === 'away' ? activeRadius + 2.5 : activeRadius;
      drawPlayerLabel(ctx, labelText, activeDot.cx, activeDot.cy, clearance, width, height, theme);
    }
  }
}

function resolveBallTarget(event: LiveEvent): { to: Point; via?: Point } | null {
  const hasCoords =
    event.x !== undefined &&
    event.y !== undefined &&
    Number.isFinite(event.x) &&
    Number.isFinite(event.y);

  if (event.type === 'goal' || event.type === 'ownGoal') {
    const goalX = event.team === 'home' ? 100 + GOAL_BALL_OFFSET : -GOAL_BALL_OFFSET;
    const goalY = hasCoords ? clamp(event.y as number, 47.5, 52.5) : 50;
    const to = { x: goalX, y: goalY };
    if (hasCoords) {
      return { via: { x: clamp(event.x as number, 0, 100), y: clamp(event.y as number, 0, 100) }, to };
    }
    return { to };
  }

  if (hasCoords) {
    return { to: { x: clamp(event.x as number, 0, 100), y: clamp(event.y as number, 0, 100) } };
  }
  return null;
}

function sampleBallAnim(anim: BallAnim, rawT: number): Point {
  const e = easeInOut(rawT);
  if (!anim.via) {
    return {
      x: anim.from.x + (anim.to.x - anim.from.x) * e,
      y: anim.from.y + (anim.to.y - anim.from.y) * e,
    };
  }
  const d1 = Math.hypot(anim.via.x - anim.from.x, anim.via.y - anim.from.y);
  const d2 = Math.hypot(anim.to.x - anim.via.x, anim.to.y - anim.via.y);
  const total = d1 + d2;
  if (total < 1e-4) return { ...anim.to };
  const dist = e * total;
  if (dist <= d1 && d1 > 0) {
    const s = dist / d1;
    return {
      x: anim.from.x + (anim.via.x - anim.from.x) * s,
      y: anim.from.y + (anim.via.y - anim.from.y) * s,
    };
  }
  const s = d2 > 0 ? (dist - d1) / d2 : 1;
  return {
    x: anim.via.x + (anim.to.x - anim.via.x) * s,
    y: anim.via.y + (anim.to.y - anim.via.y) * s,
  };
}

function animDistance(from: Point, to: Point, via?: Point): number {
  return via
    ? Math.hypot(via.x - from.x, via.y - from.y) + Math.hypot(to.x - via.x, to.y - via.y)
    : Math.hypot(to.x - from.x, to.y - from.y);
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    if (typeof mq.addEventListener !== 'function') return;
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

export function PitchCanvas({
  match,
  event,
  duration,
  label,
}: {
  match: LiveMatchView;
  event: LiveEvent | undefined;
  duration: number;
  label: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });
  const latestRef = useRef<{ match: LiveMatchView; event: LiveEvent | undefined }>({ match, event });
  const animRef = useRef<AnimState>({
    ball: { x: 50, y: 50 },
    anim: null,
    rafId: null,
    lastEvent: undefined,
  });

  const reducedMotion = usePrefersReducedMotion();
  const theme = usePrefs((p) => p.theme);

  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = sizeRef.current;
    if (width <= 0 || height <= 0) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pixelW = Math.max(1, Math.round(width * dpr));
    const pixelH = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }

    ctx.setTransform(pixelW / width, 0, 0, pixelH / height, 0, 0);
    renderPitch(ctx, width, height, latestRef.current.match, latestRef.current.event, animRef.current.ball);
  }, []);

  const stopLoop = useCallback(() => {
    const id = animRef.current.rafId;
    if (id !== null) {
      cancelAnimationFrame(id);
      animRef.current.rafId = null;
    }
  }, []);

  const startLoop = useCallback(() => {
    if (animRef.current.rafId !== null) return;
    const step = (now: number) => {
      const state = animRef.current;
      const anim = state.anim;
      if (!anim) {
        state.rafId = null;
        return;
      }
      if (anim.startTime < 0) anim.startTime = now;
      const t = anim.duration > 0 ? clamp((now - anim.startTime) / anim.duration, 0, 1) : 1;
      state.ball = sampleBallAnim(anim, t);
      drawFrame();

      if (t >= 1) {
        state.ball = { ...anim.to };
        state.anim = null;
        state.rafId = null;
        return;
      }
      state.rafId = requestAnimationFrame(step);
    };
    animRef.current.rafId = requestAnimationFrame(step);
  }, [drawFrame]);

  useEffect(() => {
    latestRef.current = { match, event };
    const state = animRef.current;

    if (event !== state.lastEvent) {
      state.lastEvent = event;
      if (event === undefined) {
        stopLoop();
        state.anim = null;
        state.ball = { x: 50, y: 50 };
      } else {
        const target = resolveBallTarget(event);
        if (target) {
          const from = { ...state.ball };
          const dist = animDistance(from, target.to, target.via);
          if (reducedMotion || duration <= 0 || dist < 0.05) {
            stopLoop();
            state.anim = null;
            state.ball = { ...target.to };
          } else {
            state.anim = {
              from,
              ...(target.via ? { via: target.via } : {}),
              to: target.to,
              startTime: -1,
              duration,
            };
          }
        }
      }
    } else if ((reducedMotion || duration <= 0) && state.anim !== null) {
      stopLoop();
      state.ball = { ...state.anim.to };
      state.anim = null;
    }

    if (state.anim !== null && state.rafId === null) {
      startLoop();
    }
    drawFrame();
  }, [match, event, duration, reducedMotion, theme, drawFrame, startLoop, stopLoop]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const measure = (rawWidth: number) => {
      const cssW = Math.min(MAX_WIDTH, Math.round(rawWidth));
      if (cssW <= 0) return;
      const cssH = Math.max(1, Math.round((cssW * PITCH_WIDTH) / PITCH_LENGTH));
      if (sizeRef.current.width !== cssW || sizeRef.current.height !== cssH) {
        sizeRef.current = { width: cssW, height: cssH };
        drawFrame();
      }
    };

    measure(wrap.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) measure(entry.contentRect.width);
    });
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [drawFrame]);

  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => drawFrame());
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, [drawFrame]);

  useEffect(() => () => stopLoop(), [stopLoop]);

  return (
    <div ref={wrapRef} className="mx-auto w-full max-w-[760px]">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={label}
        className="block aspect-[105/68] w-full rounded-md"
      />
    </div>
  );
}
