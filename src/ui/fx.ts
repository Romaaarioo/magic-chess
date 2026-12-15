import type { Color, PieceSymbol, ThemeId } from '../core/types';

interface BurstOptions {
  x: number;
  y: number;
  size: number;
  image: HTMLImageElement | null;
  theme: ThemeId;
  pieceColor: Color;
  pieceType: PieceSymbol;
  reduced: boolean;
}

interface Point {
  x: number;
  y: number;
}

interface Shard {
  points: Point[];
  baseX: number;
  baseY: number;
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  gravity: number;
  rot: number;
  vr: number;
  age: number;
  life: number;
  fallbackColor: string;
  imageSide: number;
  imageReady: boolean;
  image: HTMLImageElement | null;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  age: number;
  life: number;
  size: number;
  color: string;
  streak: boolean;
}

interface Ring {
  x: number;
  y: number;
  age: number;
  life: number;
  startR: number;
  endR: number;
  width: number;
  color: string;
  dashed: boolean;
  rotation: number;
  spin: number;
}

interface Flash {
  x: number;
  y: number;
  age: number;
  life: number;
  radius: number;
  color: string;
}

interface Bolt {
  points: Point[];
  age: number;
  life: number;
  width: number;
  color: string;
}

interface Glyph {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color: string;
  text: string;
  rotation: number;
  spin: number;
}

interface Palette {
  sparks: string[];
  rings: string[];
  flash: string;
  core: string;
  outline: string;
  sparkCount: number;
  shardFallback: string[];
  magic: boolean;
}

const PALETTES: Record<ThemeId, Palette> = {
  magic: {
    sparks: ['#ffd36e', '#ffe9b0', '#b78cff', '#7df2b5', '#ff9d5c', '#ffffff'],
    rings: ['#ffd36e', '#a77bff', '#7df2b5'],
    flash: '#ffd37a',
    core: '#fff8e1',
    outline: 'rgba(255, 230, 175, 0.55)',
    sparkCount: 62,
    shardFallback: ['#f5e6c8', '#ffd36e', '#a77bff', '#7a5b96'],
    magic: true,
  },
  light: {
    sparks: ['#0f9d8f', '#e3b25b', '#ffffff', '#7bd8cd'],
    rings: ['#0f9d8f', '#e3b25b'],
    flash: '#a5eadf',
    core: '#ffffff',
    outline: 'rgba(255, 255, 255, 0.65)',
    sparkCount: 34,
    shardFallback: ['#0f9d8f', '#d9efe9', '#e3b25b'],
    magic: false,
  },
  dark: {
    sparks: ['#7dd3fc', '#b794ff', '#ffffff', '#f9a8d4'],
    rings: ['#7dd3fc', '#b794ff'],
    flash: '#9ad7ff',
    core: '#ffffff',
    outline: 'rgba(200, 230, 255, 0.55)',
    sparkCount: 40,
    shardFallback: ['#7dd3fc', '#b794ff', '#dbeafe'],
    magic: false,
  },
  classic: {
    sparks: ['#e2b47a', '#c68e55', '#f4dfbd', '#8b5a33'],
    rings: ['#d9a86c', '#8b5a33'],
    flash: '#f0d3a2',
    core: '#fff5e2',
    outline: 'rgba(255, 236, 205, 0.5)',
    sparkCount: 26,
    shardFallback: ['#c68e55', '#f0d3a2', '#8b5a33'],
    magic: false,
  },
};

const GLYPHS = ['✦', '✧', '⟡', '✶', '✴', '⋆', '✹', '✵'];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function withAlpha(hex: string, alpha: number): string {
  if (!hex.startsWith('#')) return hex;
  const normalized =
    hex.length === 4
      ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
      : hex;
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Кинематографичная анимация взятия: фигура противника разлетается
 * треугольными осколками (реальное изображение фигуры режется на кусочки),
 * добавляются искры, ударная волна, вспышка, молнии и руны.
 */
export class CaptureFx {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private shards: Shard[] = [];
  private sparks: Spark[] = [];
  private rings: Ring[] = [];
  private flashes: Flash[] = [];
  private bolts: Bolt[] = [];
  private glyphs: Glyph[] = [];
  private raf = 0;
  private lastTs = 0;
  private active = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D недоступен');
    this.ctx = ctx;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.max(1, Math.floor(this.width * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(this.height * this.dpr));
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    if (!this.active) this.clearCanvas();
  }

  private clearCanvas(): void {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  clear(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.active = false;
    this.shards = [];
    this.sparks = [];
    this.rings = [];
    this.flashes = [];
    this.bolts = [];
    this.glyphs = [];
    this.clearCanvas();
  }

  burst(options: BurstOptions): void {
    const { x, y, size, image, theme, pieceColor, reduced } = options;
    const palette = PALETTES[theme];
    const scale = clamp(size / 72, 0.62, 1.35);
    const imgSide = size * 0.9;
    const imgReady = Boolean(image && image.complete && image.naturalWidth > 0);

    // --- Осколки: режем квадрат с фигурой на треугольники ---
    const cols = reduced ? 2 : 3;
    const rows = reduced ? 2 : 4;
    const grid: Point[][] = [];
    const cellW = imgSide / cols;
    const cellH = imgSide / rows;
    for (let r = 0; r <= rows; r++) {
      const row: Point[] = [];
      for (let c = 0; c <= cols; c++) {
        let px = -imgSide / 2 + c * cellW;
        let py = -imgSide / 2 + r * cellH;
        if (c > 0 && c < cols) px += (Math.random() - 0.5) * cellW * 0.5;
        if (r > 0 && r < rows) py += (Math.random() - 0.5) * cellH * 0.5;
        row.push({ x: px, y: py });
      }
      grid.push(row);
    }

    const triangles: Point[][] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = grid[r][c];
        const b = grid[r][c + 1];
        const c1 = grid[r + 1][c];
        const d = grid[r + 1][c + 1];
        if (Math.random() < 0.5) {
          triangles.push([a, b, c1], [b, d, c1]);
        } else {
          triangles.push([a, b, d], [a, d, c1]);
        }
      }
    }

    for (const triangle of triangles) {
      const ox = (triangle[0].x + triangle[1].x + triangle[2].x) / 3;
      const oy = (triangle[0].y + triangle[1].y + triangle[2].y) / 3;
      const points = triangle.map((p) => ({ x: p.x, y: p.y }));
      const nx = ox / (imgSide / 2 || 1);
      const ny = oy / (imgSide / 2 || 1);
      const speed = (150 + Math.random() * 290) * scale + Math.max(0, ny) * 70;
      this.shards.push({
        points,
        baseX: x + ox,
        baseY: y + oy,
        dx: 0,
        dy: 0,
        vx: (nx * 0.9 + (Math.random() - 0.5) * 1.0) * speed * 0.8,
        vy: (ny * 0.65 - 0.35 + (Math.random() - 0.5) * 0.6) * speed - 30 * scale,
        gravity: 760 * scale,
        rot: 0,
        vr: (Math.random() - 0.5) * 7,
        age: 0,
        life: 0.62 + Math.random() * 0.36,
        fallbackColor: palette.shardFallback[Math.floor(Math.random() * palette.shardFallback.length)],
        imageSide: imgSide,
        imageReady: imgReady,
        image,
      });
    }

    // --- Вспышка ---
    this.flashes.push({
      x,
      y,
      age: 0,
      life: reduced ? 0.18 : 0.3,
      radius: size * (reduced ? 1.8 : 2.7) * scale,
      color: palette.flash,
    });
    if (palette.magic && !reduced) {
      for (let i = 0; i < 2; i++) {
        this.flashes.push({
          x: x + (Math.random() - 0.5) * size * 0.9,
          y: y + (Math.random() - 0.5) * size * 0.9,
          age: -0.04 * i,
          life: 0.22,
          radius: size * (1.1 + Math.random() * 0.7),
          color: i === 0 ? palette.rings[1] : palette.rings[2],
        });
      }
    }

    // --- Искры и угольки ---
    const sparkCount = reduced ? Math.round(palette.sparkCount * 0.45) : palette.sparkCount;
    for (let i = 0; i < sparkCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (70 + Math.random() * 430) * scale;
      this.sparks.push({
        x: x + Math.cos(angle) * Math.random() * size * 0.2,
        y: y + Math.sin(angle) * Math.random() * size * 0.2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 70 * scale,
        gravity: 180 + Math.random() * 380,
        age: 0,
        life: 0.35 + Math.random() * 0.55,
        size: (1 + Math.random() * 2.4) * scale,
        color: palette.sparks[Math.floor(Math.random() * palette.sparks.length)],
        streak: Math.random() < 0.45,
      });
    }

    // --- Ударные волны ---
    this.rings.push({
      x,
      y,
      age: 0,
      life: reduced ? 0.32 : 0.46,
      startR: size * 0.14,
      endR: size * 2.25 * scale,
      width: Math.max(2, size * 0.075),
      color: palette.rings[0],
      dashed: false,
      rotation: 0,
      spin: 0,
    });
    if (!reduced) {
      this.rings.push({
        x,
        y,
        age: 0.035,
        life: 0.66,
        startR: size * 0.2,
        endR: size * 3.15 * scale,
        width: Math.max(1.2, size * 0.032),
        color: palette.rings[1] ?? palette.rings[0],
        dashed: true,
        rotation: Math.random() * Math.PI,
        spin: (Math.random() < 0.5 ? -1 : 1) * 1.8,
      });
    }

    // --- Магические эффекты: руны, звёзды и молнии ---
    if (palette.magic && !reduced) {
      const ringColor = palette.rings[2] ?? palette.rings[0];
      this.rings.push({
        x,
        y,
        age: 0.05,
        life: 0.72,
        startR: size * 0.42,
        endR: size * 2.55 * scale,
        width: Math.max(1.4, size * 0.028),
        color: ringColor,
        dashed: true,
        rotation: Math.random() * Math.PI,
        spin: 2.6,
      });

      const glyphCount = 7;
      for (let i = 0; i < glyphCount; i++) {
        const angle = (i / glyphCount) * Math.PI * 2 + Math.random() * 0.5;
        const radius = size * (0.55 + Math.random() * 0.75);
        this.glyphs.push({
          x: x + Math.cos(angle) * radius * 0.35,
          y: y + Math.sin(angle) * radius * 0.35,
          vx: Math.cos(angle) * size * (0.7 + Math.random() * 0.8),
          vy: Math.sin(angle) * size * (0.5 + Math.random() * 0.5) - size * 0.55,
          age: 0,
          life: 0.65 + Math.random() * 0.35,
          size: size * (0.24 + Math.random() * 0.16),
          color: palette.sparks[Math.floor(Math.random() * palette.sparks.length)],
          text: GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
          rotation: (Math.random() - 0.5) * 0.8,
          spin: (Math.random() - 0.5) * 2.4,
        });
      }

      const boltCount = 3;
      for (let b = 0; b < boltCount; b++) {
        const angle = Math.random() * Math.PI * 2;
        const startR = size * 0.2;
        const endR = size * (1.45 + Math.random() * 1.05) * scale;
        const start: Point = { x: x + Math.cos(angle) * startR, y: y + Math.sin(angle) * startR };
        const end: Point = { x: x + Math.cos(angle + (Math.random() - 0.5) * 0.6) * endR, y: y + Math.sin(angle) * endR };
        const segments = 7;
        const points: Point[] = [start];
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const length = Math.hypot(dx, dy) || 1;
        const nx = -dy / length;
        const ny = dx / length;
        for (let i = 1; i < segments; i++) {
          const t = i / segments;
          const jitter = (Math.random() - 0.5) * size * 0.32;
          points.push({
            x: start.x + dx * t + nx * jitter,
            y: start.y + dy * t + ny * jitter,
          });
        }
        points.push(end);
        this.bolts.push({
          points,
          age: 0,
          life: 0.17 + Math.random() * 0.08,
          width: Math.max(1.4, size * 0.026),
          color: b === 0 ? '#fff1c9' : palette.sparks[Math.floor(Math.random() * palette.sparks.length)],
        });
      }
    }

    // pieceColor используется для оттенка осколков, если картинка недоступна.
    if (!imgReady) {
      const tint = pieceColor === 'w' ? '#f7ead2' : '#2c2337';
      for (const shard of this.shards) {
        shard.fallbackColor = Math.random() < 0.45 ? tint : shard.fallbackColor;
      }
    }

    this.canvas.dataset.ready = imgReady ? '1' : '0';
    this.active = true;
    this.lastTs = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.loop);
  }

  private readonly loop = (ts: number): void => {
    if (!this.active) return;
    const dt = Math.min(0.034, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    this.update(dt);
    this.render();
    if (this.hasLiveEffects()) {
      this.raf = requestAnimationFrame(this.loop);
    } else {
      this.active = false;
      this.raf = 0;
      this.clearCanvas();
    }
  };

  private update(dt: number): void {
    for (const shard of this.shards) {
      shard.age += dt;
      shard.vy += shard.gravity * dt;
      shard.dx += shard.vx * dt;
      shard.dy += shard.vy * dt;
      shard.vx *= 1 - 0.5 * dt;
      shard.rot += shard.vr * dt;
    }
    this.shards = this.shards.filter((shard) => shard.age < shard.life);

    for (const spark of this.sparks) {
      spark.age += dt;
      spark.vy += spark.gravity * dt;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vx *= 1 - 1.4 * dt;
      spark.vy *= 1 - 0.4 * dt;
    }
    this.sparks = this.sparks.filter((spark) => spark.age < spark.life);

    for (const ring of this.rings) ring.age += dt;
    this.rings = this.rings.filter((ring) => ring.age < ring.life);

    for (const flash of this.flashes) flash.age += dt;
    this.flashes = this.flashes.filter((flash) => flash.age < flash.life);

    for (const bolt of this.bolts) bolt.age += dt;
    this.bolts = this.bolts.filter((bolt) => bolt.age < bolt.life);

    for (const glyph of this.glyphs) {
      glyph.age += dt;
      glyph.x += glyph.vx * dt;
      glyph.y += glyph.vy * dt;
      glyph.vx *= 1 - 1.5 * dt;
      glyph.vy *= 1 - 0.9 * dt;
      glyph.rotation += glyph.spin * dt;
    }
    this.glyphs = this.glyphs.filter((glyph) => glyph.age < glyph.life);
  }

  private hasLiveEffects(): boolean {
    return (
      this.shards.length > 0 ||
      this.sparks.length > 0 ||
      this.rings.length > 0 ||
      this.flashes.length > 0 ||
      this.bolts.length > 0 ||
      this.glyphs.length > 0
    );
  }

  private render(): void {
    const ctx = this.ctx;
    this.clearCanvas();
    ctx.save();

    // Вспышки
    ctx.globalCompositeOperation = 'lighter';
    for (const flash of this.flashes) {
      if (flash.age < 0) continue;
      const t = clamp(flash.age / flash.life, 0, 1);
      const alpha = Math.pow(1 - t, 2);
      const radius = flash.radius * (0.55 + 0.45 * easeOutCubic(t));
      const gradient = ctx.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, radius);
      gradient.addColorStop(0, withAlpha('#ffffff', alpha * 0.95));
      gradient.addColorStop(0.22, withAlpha(flash.color, alpha * 0.72));
      gradient.addColorStop(1, withAlpha(flash.color, 0));
      ctx.globalAlpha = 1;
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(flash.x, flash.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    // Осколки с кусочками изображения фигуры
    for (const shard of this.shards) {
      const t = clamp(shard.age / shard.life, 0, 1);
      const alpha = t < 0.12 ? t / 0.12 : 1 - Math.pow(Math.max(0, (t - 0.5) / 0.5), 1.4);
      if (alpha <= 0) continue;
      ctx.save();
      ctx.translate(shard.baseX + shard.dx, shard.baseY + shard.dy);
      ctx.rotate(shard.rot);
      ctx.globalAlpha = alpha;

      const { image, imageReady, imageSide } = shard;
      if (image && imageReady) {
        ctx.save();
        ctx.beginPath();
        this.tracePolygon(shard.points);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(
          image,
          -imageSide / 2,
          -imageSide / 2,
          imageSide,
          imageSide,
        );
        ctx.restore();
        ctx.beginPath();
        this.tracePolygon(shard.points);
        ctx.closePath();
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else {
        ctx.fillStyle = shard.fallbackColor;
        ctx.beginPath();
        this.tracePolygon(shard.points);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Ударные волны и магические круги
    ctx.globalCompositeOperation = 'lighter';
    for (const ring of this.rings) {
      const t = clamp(ring.age / ring.life, 0, 1);
      if (t < 0) continue;
      const radius = ring.startR + (ring.endR - ring.startR) * easeOutCubic(t);
      const alpha = Math.pow(1 - t, 1.7);
      ctx.save();
      ctx.translate(ring.x, ring.y);
      ctx.rotate(ring.rotation + ring.spin * t);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = Math.max(0.6, ring.width * (1 - t * 0.75));
      ctx.beginPath();
      if (ring.dashed) {
        ctx.setLineDash([ring.width * 4.5, ring.width * 3.2]);
      } else {
        ctx.setLineDash([]);
      }
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();
      if (ring.dashed) {
        // Маленькие ромбы на магическом круге.
        ctx.setLineDash([]);
        ctx.rotate(-ring.rotation - ring.spin * t);
        const diamonds = ring.color === '#7df2b5' ? 12 : 8;
        ctx.fillStyle = ring.color;
        for (let i = 0; i < diamonds; i++) {
          const angle = (i / diamonds) * Math.PI * 2 + ring.rotation;
          const dx = Math.cos(angle) * radius;
          const dy = Math.sin(angle) * radius;
          const s = Math.max(1.5, ring.width * 1.2);
          ctx.beginPath();
          ctx.moveTo(dx, dy - s);
          ctx.lineTo(dx + s, dy);
          ctx.lineTo(dx, dy + s);
          ctx.lineTo(dx - s, dy);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Искры
    for (const spark of this.sparks) {
      const t = clamp(spark.age / spark.life, 0, 1);
      const alpha = 1 - Math.pow(t, 1.5);
      if (alpha <= 0) continue;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = spark.color;
      ctx.strokeStyle = spark.color;
      if (spark.streak) {
        ctx.lineWidth = Math.max(0.7, spark.size * 0.7);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(spark.x, spark.y);
        ctx.lineTo(spark.x - spark.vx * 0.022, spark.y - spark.vy * 0.022);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(spark.x, spark.y, Math.max(0.4, spark.size * (1 - t * 0.55)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // Молнии
    for (const bolt of this.bolts) {
      const t = clamp(bolt.age / bolt.life, 0, 1);
      const flicker = 0.72 + 0.28 * Math.sin(bolt.age * 90 + bolt.width * 20);
      const alpha = Math.pow(1 - t, 1.2) * flicker;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = withAlpha(bolt.color, 0.38);
      ctx.lineWidth = bolt.width * 4.2;
      ctx.beginPath();
      bolt.points.forEach((p, index) => (index === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.strokeStyle = '#fffdf5';
      ctx.lineWidth = bolt.width;
      ctx.beginPath();
      bolt.points.forEach((p, index) => (index === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.restore();
    }

    // Руны и звёзды
    for (const glyph of this.glyphs) {
      const t = clamp(glyph.age / glyph.life, 0, 1);
      const alpha = t < 0.15 ? t / 0.15 : 1 - Math.pow((t - 0.15) / 0.85, 1.6);
      if (alpha <= 0) continue;
      ctx.save();
      ctx.translate(glyph.x, glyph.y);
      ctx.rotate(glyph.rotation);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = glyph.color;
      ctx.font = `700 ${Math.max(10, glyph.size)}px Georgia, "Times New Roman", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(glyph.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  private tracePolygon(points: Point[]): void {
    const ctx = this.ctx;
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  }
}
