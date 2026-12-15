import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BOARD_STYLES,
  type BoardStyleId,
  type Color,
  type PieceSetId,
  type PieceSymbol,
  type Square,
  type ThemeId,
} from '../core/types';

const PIECE_Y = 0.012;

export interface Board3DStyle {
  themeId: ThemeId;
  pieceSet: PieceSetId;
  boardStyle: BoardStyleId;
}

export interface Board3DPiece {
  square: Square;
  color: Color;
  type: PieceSymbol;
}

export interface Board3DLegalMove {
  to: Square;
  captured: boolean;
  flags: string;
}

export interface Board3DHighlights {
  selected: Square | null;
  legalMoves: Board3DLegalMove[];
  lastMove: { from: Square; to: Square } | null;
  checkSquare: Square | null;
  hint: { from: Square; to: Square } | null;
  focusedSquare: Square | null;
}

export interface Board3DMoveInfo {
  from: Square;
  to: Square;
  color: Color;
  piece: PieceSymbol;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  flags: string;
}

export interface Board3DMoveOptions {
  reducedMotion?: boolean;
  onImpact?: () => void;
  onPromote?: () => void;
}

export interface Board3DOptions {
  container: HTMLElement;
  onSquareClick: (square: Square) => void;
  getPosition?: () => Board3DPiece[];
  style: Board3DStyle;
  orientation: Color;
  reducedMotion: boolean;
}

interface Palette3D {
  light: string;
  dark: string;
  frame: string;
  trim: string;
  secondary: string;
  capture: string;
  check: string;
  focus: string;
}

interface PieceLook {
  color: string;
  roughness: number;
  metalness: number;
  emissive?: string;
  emissiveIntensity?: number;
  clearcoat: number;
}

interface PieceMaterials {
  main: THREE.Material;
  accent: THREE.Material;
}

interface PieceSpec {
  main: THREE.BufferGeometry[];
  accent: THREE.BufferGeometry[];
  height: number;
}

interface Tween {
  start: number;
  duration: number;
  delay: number;
  update: (p: number) => void;
  resolve: () => void;
}

const THEME_PALETTES: Record<ThemeId, Palette3D> = {
  magic: {
    light: '#cdbfa1',
    dark: '#49375a',
    frame: '#3a2620',
    trim: '#f0c36a',
    secondary: '#7ce7ba',
    capture: '#ffb073',
    check: '#ff5f5f',
    focus: '#fff4d6',
  },
  light: {
    light: '#f4eddf',
    dark: '#7fa089',
    frame: '#e7dfd0',
    trim: '#0e877d',
    secondary: '#c8963f',
    capture: '#c8552b',
    check: '#c81e1e',
    focus: '#0b4f49',
  },
  dark: {
    light: '#9eb1cc',
    dark: '#44536f',
    frame: '#16213a',
    trim: '#7dd3fc',
    secondary: '#b794ff',
    capture: '#ffb073',
    check: '#ff6b6b',
    focus: '#e8f4ff',
  },
  classic: {
    light: '#ecd6ae',
    dark: '#81552f',
    frame: '#4a2d19',
    trim: '#d9a86c',
    secondary: '#8d4b22',
    capture: '#a63c2e',
    check: '#c0392b',
    focus: '#3b1f0d',
  },
};

const PIECE_LOOKS: Record<PieceSetId, { white: PieceLook; black: PieceLook }> = {
  modern: {
    white: { color: '#f1ede4', roughness: 0.3, metalness: 0.06, clearcoat: 0.4 },
    black: { color: '#262a35', roughness: 0.32, metalness: 0.22, clearcoat: 0.3 },
  },
  classic: {
    white: { color: '#f5e8ce', roughness: 0.48, metalness: 0.02, clearcoat: 0.2 },
    black: { color: '#4a2b17', roughness: 0.52, metalness: 0.02, clearcoat: 0.2 },
  },
  magic: {
    white: {
      color: '#f4e8d3',
      roughness: 0.28,
      metalness: 0.25,
      emissive: '#f0c36a',
      emissiveIntensity: 0.04,
      clearcoat: 0.5,
    },
    black: {
      color: '#33243f',
      roughness: 0.3,
      metalness: 0.45,
      emissive: '#7c5cff',
      emissiveIntensity: 0.06,
      clearcoat: 0.4,
    },
  },
  celtic: {
    white: { color: '#d8e0e5', roughness: 0.25, metalness: 0.65, clearcoat: 0.2 },
    black: { color: '#2a3038', roughness: 0.35, metalness: 0.75, clearcoat: 0.15 },
  },
  firi: {
    white: { color: '#f2d08b', roughness: 0.3, metalness: 0.7, clearcoat: 0.25 },
    black: { color: '#221b2d', roughness: 0.28, metalness: 0.65, clearcoat: 0.25 },
  },
  rhosgfx: {
    white: { color: '#ecd6b5', roughness: 0.6, metalness: 0.02, clearcoat: 0.15 },
    black: { color: '#5a3a22', roughness: 0.62, metalness: 0.02, clearcoat: 0.15 },
  },
};

const BASE_PROFILE: [number, number][] = [
  [0, 0],
  [0.3, 0],
  [0.338, 0.018],
  [0.35, 0.052],
  [0.343, 0.09],
  [0.305, 0.118],
  [0.245, 0.146],
  [0.19, 0.168],
];

const PAWN_PROFILE: [number, number][] = [
  [0.145, 0.19],
  [0.115, 0.25],
  [0.1, 0.32],
  [0.115, 0.38],
  [0.155, 0.42],
  [0.18, 0.455],
  [0.165, 0.485],
  [0.115, 0.505],
  [0.105, 0.53],
  [0.125, 0.575],
  [0.17, 0.625],
  [0.22, 0.685],
  [0.225, 0.75],
  [0.205, 0.805],
  [0.155, 0.85],
  [0.085, 0.875],
  [0, 0.885],
];

const ROOK_PROFILE: [number, number][] = [
  [0.16, 0.19],
  [0.14, 0.24],
  [0.14, 0.36],
  [0.155, 0.42],
  [0.175, 0.46],
  [0.16, 0.5],
  [0.152, 0.66],
  [0.165, 0.8],
  [0.19, 0.86],
  [0.23, 0.89],
  [0.255, 0.92],
  [0.255, 0.96],
  [0.215, 0.975],
  [0, 0.985],
];

const BISHOP_PROFILE: [number, number][] = [
  [0.15, 0.19],
  [0.11, 0.3],
  [0.105, 0.44],
  [0.125, 0.52],
  [0.18, 0.57],
  [0.2, 0.6],
  [0.155, 0.625],
  [0.115, 0.65],
  [0.105, 0.67],
  [0.14, 0.74],
  [0.19, 0.84],
  [0.21, 0.94],
  [0.18, 1.02],
  [0.12, 1.1],
  [0.055, 1.15],
  [0, 1.17],
];

const QUEEN_PROFILE: [number, number][] = [
  [0.15, 0.19],
  [0.11, 0.32],
  [0.1, 0.48],
  [0.125, 0.54],
  [0.17, 0.58],
  [0.145, 0.61],
  [0.105, 0.63],
  [0.1, 0.66],
  [0.13, 0.74],
  [0.165, 0.86],
  [0.185, 1.0],
  [0.215, 1.12],
  [0.26, 1.2],
  [0.3, 1.235],
  [0.29, 1.255],
  [0.24, 1.265],
  [0, 1.27],
];

const KING_PROFILE: [number, number][] = [
  [0.15, 0.19],
  [0.12, 0.34],
  [0.11, 0.52],
  [0.135, 0.585],
  [0.18, 0.625],
  [0.145, 0.655],
  [0.115, 0.68],
  [0.11, 0.72],
  [0.14, 0.84],
  [0.18, 0.96],
  [0.21, 1.1],
  [0.25, 1.2],
  [0.28, 1.27],
  [0.285, 1.3],
  [0.24, 1.315],
  [0.21, 1.33],
  [0, 1.34],
];

const KNIGHT_BASE_PROFILE: [number, number][] = [
  [0.155, 0.19],
  [0.148, 0.24],
  [0.145, 0.28],
  [0, 0.29],
];

function computePalette(themeId: ThemeId, boardStyle: BoardStyleId): Palette3D {
  const theme = THEME_PALETTES[themeId] ?? THEME_PALETTES.magic;
  if (boardStyle === 'auto') return theme;
  const info = BOARD_STYLES.find((item) => item.id === boardStyle);
  if (!info?.preview) return theme;
  return {
    light: info.preview[0],
    dark: info.preview[1],
    frame: info.preview[2],
    trim: info.preview[3],
    secondary: theme.secondary,
    capture: theme.capture,
    check: theme.check,
    focus: theme.focus,
  };
}

function latheGeometry(profile: [number, number][], radialSegments = 36): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    profile.map(([r, y]) => new THREE.Vector3(r, y, 0)),
    false,
    'centripetal',
    0.5,
  );
  const points = curve
    .getPoints(Math.max(24, profile.length * 3))
    .map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
  const geometry = new THREE.LatheGeometry(points, radialSegments);
  geometry.computeBoundingBox();
  return geometry;
}

function ring(radius: number, tube: number, y: number): THREE.BufferGeometry {
  const geometry = new THREE.TorusGeometry(radius, tube, 8, 48);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, y, 0);
  geometry.computeBoundingBox();
  return geometry;
}

function ball(radius: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(radius, 16, 12);
  geometry.translate(x, y, z);
  geometry.computeBoundingBox();
  return geometry;
}

function box(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  rotY = 0,
): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  if (rotY) geometry.rotateY(rotY);
  geometry.translate(x, y, z);
  geometry.computeBoundingBox();
  return geometry;
}

function crenels(): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    parts.push(box(0.12, 0.14, 0.1, Math.sin(angle) * 0.19, 1.0, Math.cos(angle) * 0.19, angle));
  }
  return parts;
}

function crownBalls(radius: number, y: number, count = 8): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    parts.push(ball(radius, Math.sin(angle) * 0.19, y, Math.cos(angle) * 0.19));
  }
  return parts;
}

function knightHead(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.22, 0.24);
  shape.bezierCurveTo(-0.26, 0.42, -0.34, 0.45, -0.3, 0.66);
  shape.bezierCurveTo(-0.26, 0.8, -0.18, 0.92, -0.1, 1.0);
  shape.lineTo(-0.09, 1.18);
  shape.lineTo(-0.02, 1.08);
  shape.bezierCurveTo(0.05, 1.08, 0.14, 1.0, 0.22, 0.92);
  shape.bezierCurveTo(0.3, 0.84, 0.34, 0.78, 0.31, 0.72);
  shape.bezierCurveTo(0.28, 0.66, 0.2, 0.66, 0.15, 0.68);
  shape.bezierCurveTo(0.16, 0.55, 0.13, 0.4, 0.09, 0.3);
  shape.lineTo(0.09, 0.24);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
    steps: 1,
  });
  geometry.translate(0, 0, -0.12);
  geometry.computeBoundingBox();
  return geometry;
}

function specHeight(spec: PieceSpec): number {
  let maxY = 0;
  for (const geometry of [...spec.main, ...spec.accent]) {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (geometry.boundingBox) maxY = Math.max(maxY, geometry.boundingBox.max.y);
  }
  return maxY;
}

function buildPieceSpecs(): Record<PieceSymbol, PieceSpec> {
  const specs = {} as Record<PieceSymbol, PieceSpec>;

  specs.p = {
    main: [latheGeometry([...BASE_PROFILE, ...PAWN_PROFILE])],
    accent: [ring(0.315, 0.018, 0.05), ring(0.125, 0.014, 0.52)],
    height: 0,
  };
  specs.r = {
    main: [latheGeometry([...BASE_PROFILE, ...ROOK_PROFILE]), ...crenels()],
    accent: [ring(0.315, 0.018, 0.05), ring(0.185, 0.015, 0.52)],
    height: 0,
  };
  specs.n = {
    main: [latheGeometry([...BASE_PROFILE, ...KNIGHT_BASE_PROFILE]), knightHead()],
    accent: [ring(0.315, 0.018, 0.05)],
    height: 0,
  };
  specs.b = {
    main: [latheGeometry([...BASE_PROFILE, ...BISHOP_PROFILE])],
    accent: [ring(0.315, 0.018, 0.05), ring(0.17, 0.014, 0.6), ball(0.06, 0, 1.2, 0)],
    height: 0,
  };
  specs.q = {
    main: [latheGeometry([...BASE_PROFILE, ...QUEEN_PROFILE])],
    accent: [
      ring(0.315, 0.018, 0.05),
      ring(0.18, 0.015, 0.6),
      ...crownBalls(0.05, 1.28),
      ball(0.075, 0, 1.36, 0),
    ],
    height: 0,
  };
  specs.k = {
    main: [latheGeometry([...BASE_PROFILE, ...KING_PROFILE])],
    accent: [
      ring(0.315, 0.018, 0.05),
      ring(0.2, 0.015, 0.64),
      ...crownBalls(0.05, 1.36),
      box(0.07, 0.32, 0.07, 0, 1.5, 0),
      box(0.22, 0.07, 0.07, 0, 1.54, 0),
    ],
    height: 0,
  };

  for (const type of Object.keys(specs) as PieceSymbol[]) {
    specs[type].height = specHeight(specs[type]);
  }
  return specs;
}

function makeCanvas(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function makeRadialTexture(size = 128): THREE.CanvasTexture {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.8)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeRoundedSquareTexture(size = 128): THREE.CanvasTexture {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.fillStyle = '#fff';
  roundRectPath(ctx, 4, 4, size - 8, size - 8, size * 0.16);
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeRoundedSquareOutlineTexture(size = 128): THREE.CanvasTexture {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = size * 0.06;
  ctx.shadowColor = '#fff';
  ctx.shadowBlur = size * 0.08;
  roundRectPath(ctx, 6, 6, size - 12, size - 12, size * 0.16);
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Board3DView {
  private readonly container: HTMLElement;
  private readonly onSquareClick: (square: Square) => void;
  private readonly getPosition?: () => Board3DPiece[];
  private readonly reducedMotion: boolean;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;
  private root = new THREE.Group();
  private boardGroup!: THREE.Group;
  private piecesGroup = new THREE.Group();
  private highlightGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private raycaster = new THREE.Raycaster();
  private resizeObserver: ResizeObserver | null = null;

  private style: Board3DStyle;
  private palette!: Palette3D;
  private orientation: Color | null = null;
  private active = false;
  private disposed = false;

  private pieceSpecs!: Record<PieceSymbol, PieceSpec>;
  private pieces = new Map<Square, THREE.Group>();
  private tileMeshes: THREE.Mesh[] = [];
  private pieceMaterials!: { w: PieceMaterials; b: PieceMaterials };
  private pieceMaterialPool: THREE.Material[] = [];

  private highlights: Board3DHighlights | null = null;

  private tileGlowTexture!: THREE.CanvasTexture;
  private tileOutlineTexture!: THREE.CanvasTexture;
  private dotTexture!: THREE.CanvasTexture;
  private tileGlowGeometry!: THREE.PlaneGeometry;
  private tileOutlineGeometry!: THREE.PlaneGeometry;
  private dotGeometry!: THREE.PlaneGeometry;
  private ringGeometry!: THREE.RingGeometry;
  private selFillMaterial!: THREE.MeshBasicMaterial;
  private selOutlineMaterial!: THREE.MeshBasicMaterial;
  private lastFillMaterial!: THREE.MeshBasicMaterial;
  private checkFillMaterial!: THREE.MeshBasicMaterial;
  private hintFillMaterial!: THREE.MeshBasicMaterial;
  private focusFillMaterial!: THREE.MeshBasicMaterial;
  private dotMaterial!: THREE.MeshBasicMaterial;
  private captureMaterial!: THREE.MeshBasicMaterial;

  private tweens: Tween[] = [];
  private effects: Array<(time: number) => boolean> = [];
  private rafId: number | null = null;
  private renderQueued = false;
  private shakeStart = 0;
  private shakeEnd = 0;
  private shakeStrength = 0;

  private pointerId: number | null = null;
  private pointerMoved = false;
  private pointerStart = { x: 0, y: 0 };
  private activePointers = 0;

  constructor(options: Board3DOptions) {
    this.container = options.container;
    this.onSquareClick = options.onSquareClick;
    this.getPosition = options.getPosition;
    this.style = options.style;
    this.reducedMotion = options.reducedMotion;
  }

  async init(): Promise<void> {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.localClippingEnabled = true;
    const canvas = this.renderer.domElement;
    canvas.className = 'board-3d-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    this.container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);

    this.root.add(this.boardGroup = new THREE.Group());
    this.root.add(this.highlightGroup);
    this.root.add(this.piecesGroup);
    this.root.add(this.fxGroup);
    this.scene.add(this.root);

    this.setupLights();
    this.setupEnvironment();
    this.initControls();
    this.bindCanvasEvents();
    this.createHighlightResources();
    this.pieceSpecs = buildPieceSpecs();

    this.updateAppearance(this.style);
    this.setOrientation(this.orientation ?? 'w');
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();
    this.requestSingleRender();
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xffffff, 0x404048, 0.9);
    this.scene.add(hemi);

    const lowEnd = window.matchMedia('(max-width: 760px)').matches;
    const shadowSize = lowEnd ? 1024 : 2048;

    const key = new THREE.DirectionalLight(0xfff6e8, 2.2);
    key.position.set(4.5, 10, 5.5);
    key.castShadow = true;
    key.shadow.mapSize.set(shadowSize, shadowSize);
    key.shadow.camera.left = -7;
    key.shadow.camera.right = 7;
    key.shadow.camera.top = 7;
    key.shadow.camera.bottom = -7;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 30;
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.02;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xfff2e0, 1.0);
    fill.position.set(-5, 6, -4);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xdfe8ff, 0.7);
    rim.position.set(0, 4, -8);
    this.scene.add(rim);
  }

  private setupEnvironment(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  }

  private initControls(): void {
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false;
    this.controls.enablePan = false;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 22;
    this.controls.minPolarAngle = 0.2;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.8;
    this.controls.target.set(0, 0.4, 0);
    this.controls.addEventListener('change', () => this.requestSingleRender());
  }

  private bindCanvasEvents(): void {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.container.focus?.({ preventScroll: true });
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (this.activePointers === 0) {
      this.pointerId = event.pointerId;
      this.pointerStart = { x: event.clientX, y: event.clientY };
      this.pointerMoved = false;
    } else {
      this.pointerId = null;
    }
    this.activePointers++;
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.pointerId === event.pointerId) {
      const dx = event.clientX - this.pointerStart.x;
      const dy = event.clientY - this.pointerStart.y;
      if (dx * dx + dy * dy > 49) this.pointerMoved = true;
    }
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.pointerId === event.pointerId) {
      this.pointerId = null;
      if (!this.pointerMoved) this.pickSquare(event.clientX, event.clientY);
    }
    this.activePointers = Math.max(0, this.activePointers - 1);
  };

  private readonly onPointerCancel = (): void => {
    this.pointerId = null;
    this.activePointers = Math.max(0, this.activePointers - 1);
  };

  private pickSquare(clientX: number, clientY: number): void {
    if (!this.active || this.disposed) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = ((clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const targets: THREE.Object3D[] = [...this.tileMeshes, ...this.pieces.values()];
    const hits = this.raycaster.intersectObjects(targets, true);
    for (const hit of hits) {
      let object: THREE.Object3D | null = hit.object;
      while (object) {
        const square = object.userData.pickSquare;
        if (typeof square === 'string') {
          this.onSquareClick(square as Square);
          return;
        }
        object = object.parent;
      }
    }
  }

  setActive(active: boolean): void {
    this.active = active;
    this.controls.enabled = active;
    if (active) {
      this.resize();
      this.requestSingleRender();
    }
  }

  setOrientation(color: Color): void {
    if (this.orientation === color) return;
    this.orientation = color;
    const z = color === 'w' ? 14.4 : -14.4;
    this.camera.position.set(0, 12, z);
    this.controls.target.set(0, 0.4, 0);
    this.controls.update();
    this.requestSingleRender();
  }

  setPosition(pieces: Board3DPiece[]): void {
    for (const group of this.pieces.values()) this.piecesGroup.remove(group);
    this.pieces.clear();
    for (const piece of pieces) {
      const group = this.buildPiece(piece.square, piece.color, piece.type);
      this.piecesGroup.add(group);
      this.pieces.set(piece.square, group);
    }
    this.requestSingleRender();
  }

  setHighlights(highlights: Board3DHighlights): void {
    this.highlights = highlights;
    this.renderHighlights();
  }

  updateAppearance(style: Board3DStyle): void {
    this.style = { ...style };
    this.palette = computePalette(style.themeId, style.boardStyle);
    this.rebuildBoard();
    this.rebuildPieceMaterials();
    for (const group of this.pieces.values()) this.applyPieceMaterials(group);
    this.updateHighlightColors();
    this.renderHighlights();
    this.requestSingleRender();
  }

  resize(): void {
    if (!this.renderer || this.disposed) return;
    const width = this.container.clientWidth || 512;
    const height = this.container.clientHeight || 512;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.requestSingleRender();
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    this.controls?.dispose?.();
    this.renderer?.dispose?.();
    this.renderer?.domElement?.remove();
  }

  async animateMove(move: Board3DMoveInfo, options: Board3DMoveOptions = {}): Promise<void> {
    if (this.disposed) return;
    const reduced = options.reducedMotion ?? this.reducedMotion;
    const attacker = this.pieces.get(move.from);

    if (!attacker) {
      if (this.getPosition) this.setPosition(this.getPosition());
      await this.delay(reduced ? 20 : 120);
      return;
    }

    const capturedSquare = move.flags.includes('e')
      ? (`${move.to[0]}${move.from[1]}` as Square)
      : move.captured
        ? move.to
        : null;
    const victim = capturedSquare ? this.pieces.get(capturedSquare) : undefined;

    this.pieces.delete(move.from);
    this.pieces.set(move.to, attacker);
    attacker.userData.pickSquare = move.to;

    let rookPromise: Promise<void> = Promise.resolve();
    if (move.flags.includes('k') || move.flags.includes('q')) {
      const rank = move.color === 'w' ? '1' : '8';
      const rookFrom = (move.flags.includes('k') ? `h${rank}` : `a${rank}`) as Square;
      const rookTo = (move.flags.includes('k') ? `f${rank}` : `d${rank}`) as Square;
      const rook = this.pieces.get(rookFrom);
      if (rook) {
        this.pieces.delete(rookFrom);
        this.pieces.set(rookTo, rook);
        rook.userData.pickSquare = rookTo;
        rookPromise = this.animateSlide(rook, rookFrom, rookTo, reduced, 0.08);
      }
    }

    if (victim && capturedSquare && capturedSquare !== move.to) this.pieces.delete(capturedSquare);

    const travelMs = reduced ? 25 : this.travelDuration(move);
    const strikeDelay = Math.max(0, Math.min(150, travelMs * 0.62));
    const travelPromise = this.animateAttacker(
      attacker,
      move.from,
      move.to,
      move.piece,
      travelMs,
      reduced,
    );

    let capturePromise: Promise<void> = Promise.resolve();
    if (victim) {
      capturePromise = (async () => {
        await this.delay(strikeDelay);
        options.onImpact?.();
        await this.spawnCapture(victim, move, reduced);
      })();
    } else if (move.captured) {
      capturePromise = (async () => {
        await this.delay(strikeDelay);
        options.onImpact?.();
      })();
    }

    await Promise.all([travelPromise, capturePromise, rookPromise]);

    if (move.promotion) {
      await this.applyPromotion(move.to, move.color, move.promotion, reduced);
      options.onPromote?.();
    }

    attacker.position.copy(this.squareToVec(move.to, PIECE_Y));
    attacker.position.y = PIECE_Y;
    attacker.userData.pickSquare = move.to;
  }

  private animateAttacker(
    group: THREE.Group,
    from: Square,
    to: Square,
    piece: PieceSymbol,
    ms: number,
    reduced: boolean,
  ): Promise<void> {
    const start = this.squareToVec(from, PIECE_Y);
    const end = this.squareToVec(to, PIECE_Y);
    const arc = reduced ? 0 : piece === 'n' ? 0.55 : 0.12;
    return this.runTween(ms, (p) => {
      const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      group.position.lerpVectors(start, end, e);
      group.position.y = PIECE_Y + Math.sin(Math.PI * e) * arc;
    });
  }

  private animateSlide(
    group: THREE.Group,
    from: Square,
    to: Square,
    reduced: boolean,
    arc: number,
  ): Promise<void> {
    const start = this.squareToVec(from, PIECE_Y);
    const end = this.squareToVec(to, PIECE_Y);
    const ms = reduced ? 25 : 220;
    return this.runTween(ms, (p) => {
      const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      group.position.lerpVectors(start, end, e);
      group.position.y = PIECE_Y + Math.sin(Math.PI * e) * arc;
    });
  }

  private travelDuration(move: Board3DMoveInfo): number {
    const dx = Math.abs(move.to.charCodeAt(0) - move.from.charCodeAt(0));
    const dy = Math.abs(Number(move.to[1]) - Number(move.from[1]));
    const dist = Math.hypot(dx, dy);
    return Math.min(300, 150 + dist * 32);
  }

  private spawnCapture(
    victim: THREE.Group,
    move: Board3DMoveInfo,
    reduced: boolean,
  ): Promise<void> {
    if (reduced) {
      this.piecesGroup.remove(victim);
      return Promise.resolve();
    }

    const height = (victim.userData.height as number) || 1;
    const cutPointLocal = new THREE.Vector3(0, height * 0.55, 0);
    victim.updateMatrixWorld(true);
    const worldPoint = cutPointLocal.clone().applyMatrix4(victim.matrixWorld);

    const fromV = this.squareToVec(move.from, 0);
    const toV = this.squareToVec(move.to, 0);
    const dir = new THREE.Vector3(toV.x - fromV.x, 0, toV.z - fromV.z);
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
    dir.normalize();
    const sign = Math.random() < 0.5 ? -1 : 1;
    const perp = new THREE.Vector3(-dir.z * sign, 0, dir.x * sign);
    const tilt = 0.55;
    const worldNormal = new THREE.Vector3(
      perp.x * Math.cos(tilt),
      Math.sin(tilt),
      perp.z * Math.cos(tilt),
    ).normalize();
    const planeWorld = new THREE.Plane(worldNormal.clone(), -worldNormal.dot(worldPoint));

    const halfA = victim.clone(true) as THREE.Group;
    const halfB = victim.clone(true) as THREE.Group;
    this.piecesGroup.remove(victim);

    halfA.position.copy(victim.position);
    halfA.quaternion.copy(victim.quaternion);
    halfA.scale.copy(victim.scale);
    halfB.position.copy(victim.position);
    halfB.quaternion.copy(victim.quaternion);
    halfB.scale.copy(victim.scale);

    const invA = new THREE.Matrix4().copy(halfA.matrixWorld).invert();
    const localPlaneA = planeWorld.clone().applyMatrix4(invA);
    const localPlaneB = localPlaneA.clone().negate();

    const prepareHalf = (half: THREE.Group, localPlane: THREE.Plane): THREE.Group => {
      const materials: THREE.MeshStandardMaterial[] = [];
      half.traverse((object) => {
        if ((object as THREE.Mesh).isMesh) {
          const mesh = object as THREE.Mesh;
          const material = (mesh.material as THREE.Material).clone() as THREE.MeshStandardMaterial;
          material.transparent = true;
          material.opacity = 1;
          material.side = THREE.DoubleSide;
          material.clippingPlanes = [new THREE.Plane()];
          material.clipShadows = true;
          material.depthWrite = true;
          mesh.material = material;
          materials.push(material);
        }
      });
      half.userData.halfLocalPlane = localPlane;
      half.userData.halfMaterials = materials;
      this.fxGroup.add(half);
      return half;
    };

    const a = prepareHalf(halfA, localPlaneA);
    const b = prepareHalf(halfB, localPlaneB);

    const sideSpeed = 1.0 + Math.random() * 0.4;
    const va = worldNormal.clone().multiplyScalar(sideSpeed);
    va.y += 0.7;
    const vb = worldNormal.clone().multiplyScalar(-sideSpeed);
    vb.y += 0.35;
    const lateral = new THREE.Vector3((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5);
    va.add(lateral);
    vb.add(lateral.clone().negate());

    const gravity = -6;
    const baseQuatA = a.quaternion.clone();
    const baseQuatB = b.quaternion.clone();
    const axisA = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const axisB = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const spinA = 4 + Math.random() * 4;
    const spinB = 4 + Math.random() * 4;

    this.spawnCutFlash(worldPoint, worldNormal);
    this.spawnShockwave(worldPoint);
    this.spawnSparks(worldPoint);
    this.startShake(0.3, 0.04);

    const start = performance.now();
    const durationMs = 900;
    const fadeStart = 0.45;
    const fadeDuration = 0.35;

    return new Promise<void>((resolve) => {
      this.effects.push((time) => {
        const age = (time - start) / 1000;
        if (age < 0) return true;
        const t = Math.min(1, age);
        const fade = t < fadeStart ? 1 : Math.max(0, 1 - (t - fadeStart) / fadeDuration);

        const updateHalf = (
          half: THREE.Group,
          velocity: THREE.Vector3,
          baseQuat: THREE.Quaternion,
          axis: THREE.Vector3,
          spin: number,
          localPlane: THREE.Plane,
        ): void => {
          const pos = half.position.clone().addScaledVector(velocity, t);
          pos.y += 0.5 * gravity * t * t;
          half.position.copy(pos);
          const q = new THREE.Quaternion().setFromAxisAngle(axis, spin * t);
          half.quaternion.copy(baseQuat).premultiply(q);
          half.updateMatrixWorld(true);
          const worldPlane = localPlane.clone().applyMatrix4(half.matrixWorld);
          const materials = half.userData.halfMaterials as THREE.MeshStandardMaterial[];
          for (const material of materials) {
            material.opacity = fade;
            if (material.clippingPlanes?.[0]) material.clippingPlanes[0].copy(worldPlane);
          }
        };

        updateHalf(a, va, baseQuatA, axisA, spinA, localPlaneA);
        updateHalf(b, vb, baseQuatB, axisB, spinB, localPlaneB);

        if (t >= 1) {
          this.fxGroup.remove(a);
          this.fxGroup.remove(b);
          const cleanMaterials = (half: THREE.Group): void => {
            const materials = half.userData.halfMaterials as THREE.Material[];
            materials.forEach((material) => material.dispose());
          };
          cleanMaterials(a);
          cleanMaterials(b);
          resolve();
          return false;
        }
        return true;
      });
      this.scheduleLoop();
    });
  }

  private spawnCutFlash(point: THREE.Vector3, normal: THREE.Vector3): void {
    const makeArc = (radius: number, arc: number, color: string, sign: number): void => {
      const geometry = new THREE.TorusGeometry(radius, 0.02, 8, 48, arc);
      const material = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.copy(point);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      mesh.rotateZ(sign * 0.8);
      mesh.renderOrder = 20;
      mesh.scale.setScalar(0.7);
      this.fxGroup.add(mesh);
      void this.runTween(320, (p) => {
        const e = 1 - Math.pow(1 - p, 3);
        mesh.scale.setScalar(0.7 + e * 0.6);
        mesh.rotateZ(sign * 0.012);
        material.opacity = Math.max(0, 1 - p);
      }).then(() => {
        this.fxGroup.remove(mesh);
        geometry.dispose();
        material.dispose();
      });
    };

    makeArc(0.62, Math.PI * 1.2, this.palette.trim, 1);
    makeArc(0.78, Math.PI * 1.0, '#ffffff', -1);

    const spriteMaterial = new THREE.SpriteMaterial({
      map: this.dotTexture,
      color: '#ffffff',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    const sprite = new THREE.Sprite(spriteMaterial);
    sprite.position.copy(point);
    sprite.scale.setScalar(0.6);
    sprite.renderOrder = 19;
    this.fxGroup.add(sprite);
    void this.runTween(220, (p) => {
      sprite.scale.setScalar(0.6 + p * 1.8);
      spriteMaterial.opacity = Math.max(0, 1 - p);
    }).then(() => {
      this.fxGroup.remove(sprite);
      spriteMaterial.dispose();
    });
  }

  private spawnShockwave(point: THREE.Vector3): void {
    const geometry = new THREE.RingGeometry(0.3, 0.42, 40);
    const material = new THREE.MeshBasicMaterial({
      color: this.palette.trim,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(point.x, 0.05, point.z);
    mesh.renderOrder = 5;
    this.fxGroup.add(mesh);
    void this.runTween(450, (p) => {
      const scale = 0.3 + p * 1.4;
      mesh.scale.set(scale, scale, 1);
      material.opacity = Math.max(0, 0.9 * (1 - p));
    }).then(() => {
      this.fxGroup.remove(mesh);
      geometry.dispose();
      material.dispose();
    });
  }

  private spawnSparks(point: THREE.Vector3): void {
    const count = 40;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const velocities: THREE.Vector3[] = [];
    const palette = [
      new THREE.Color(this.palette.trim),
      new THREE.Color(this.palette.secondary),
      new THREE.Color('#ffffff'),
    ];
    for (let i = 0; i < count; i++) {
      positions[i * 3] = point.x + (Math.random() - 0.5) * 0.3;
      positions[i * 3 + 1] = point.y + (Math.random() - 0.5) * 0.3;
      positions[i * 3 + 2] = point.z + (Math.random() - 0.5) * 0.3;
      const color = palette[i % palette.length];
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
      const velocity = new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        Math.random() * 1.6 + 0.4,
        (Math.random() - 0.5) * 2,
      ).normalize();
      velocity.multiplyScalar(1.2 + Math.random() * 1.6);
      velocities.push(velocity);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({
      size: 0.12,
      map: this.dotTexture,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const points = new THREE.Points(geometry, material);
    points.renderOrder = 18;
    this.fxGroup.add(points);

    const start = performance.now();
    const gravity = -4.5;
    this.effects.push((time) => {
      const t = (time - start) / 1000;
      if (t < 0) return true;
      const p = Math.min(1, t);
      const array = geometry.attributes.position.array as Float32Array;
      for (let i = 0; i < count; i++) {
        array[i * 3] = positions[i * 3] + velocities[i].x * t;
        array[i * 3 + 1] = positions[i * 3 + 1] + velocities[i].y * t + 0.5 * gravity * t * t;
        array[i * 3 + 2] = positions[i * 3 + 2] + velocities[i].z * t;
      }
      geometry.attributes.position.needsUpdate = true;
      material.opacity = p < 0.6 ? 1 : Math.max(0, 1 - (p - 0.6) / 0.4);
      if (p >= 1) {
        this.fxGroup.remove(points);
        geometry.dispose();
        material.dispose();
        return false;
      }
      return true;
    });
    this.scheduleLoop();
  }

  private applyPromotion(
    square: Square,
    color: Color,
    promotion: PieceSymbol,
    reduced: boolean,
  ): Promise<void> {
    const old = this.pieces.get(square);
    if (old) {
      this.piecesGroup.remove(old);
      this.pieces.delete(square);
    }
    const group = this.buildPiece(square, color, promotion);
    group.scale.setScalar(0.05);
    this.piecesGroup.add(group);
    this.pieces.set(square, group);
    if (reduced) {
      group.scale.setScalar(1);
      return Promise.resolve();
    }
    return this.runTween(280, (p) => {
      const scale = 0.05 + (1 - 0.05) * (1 - Math.pow(1 - p, 3));
      group.scale.setScalar(scale);
    }).then(() => {
      group.scale.setScalar(1);
    });
  }

  private buildPiece(square: Square, color: Color, type: PieceSymbol): THREE.Group {
    const spec = this.pieceSpecs[type];
    const group = new THREE.Group();
    group.userData.pickSquare = square;
    group.userData.pieceColor = color;
    group.userData.pieceType = type;
    group.userData.height = spec.height;

    const materials = this.pieceMaterials[color];
    for (const geometry of spec.main) {
      const mesh = new THREE.Mesh(geometry, materials.main);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.kind = 'main';
      group.add(mesh);
    }
    for (const geometry of spec.accent) {
      const mesh = new THREE.Mesh(geometry, materials.accent);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.kind = 'accent';
      group.add(mesh);
    }

    if (type === 'n' && color === 'b') group.rotation.y = Math.PI;
    group.position.copy(this.squareToVec(square, PIECE_Y));
    return group;
  }

  private applyPieceMaterials(group: THREE.Group): void {
    const color = group.userData.pieceColor as Color;
    const materials = this.pieceMaterials[color];
    group.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) {
        const mesh = object as THREE.Mesh;
        mesh.material = mesh.userData.kind === 'accent' ? materials.accent : materials.main;
      }
    });
  }

  private rebuildBoard(): void {
    if (this.boardGroup) {
      this.boardGroup.traverse((object) => {
        if ((object as THREE.Mesh).isMesh) {
          const mesh = object as THREE.Mesh;
          mesh.geometry?.dispose?.();
          const material = mesh.material as THREE.Material | THREE.Material[];
          if (Array.isArray(material)) material.forEach((item) => item.dispose());
          else material.dispose?.();
        }
      });
      this.root.remove(this.boardGroup);
    }

    this.boardGroup = new THREE.Group();
    this.tileMeshes = [];
    const palette = this.palette;

    const frameGeometry = new RoundedBoxGeometry(9.15, 0.32, 9.15, 4, 0.16);
    const frameMaterial = new THREE.MeshStandardMaterial({
      color: palette.frame,
      roughness: 0.38,
      metalness: 0.32,
    });
    const frame = new THREE.Mesh(frameGeometry, frameMaterial);
    frame.position.y = -0.17;
    frame.castShadow = true;
    frame.receiveShadow = true;
    this.boardGroup.add(frame);

    const trimGeometry = new RoundedBoxGeometry(9.38, 0.09, 9.38, 4, 0.18);
    const trimMaterial = new THREE.MeshStandardMaterial({
      color: palette.trim,
      roughness: 0.25,
      metalness: 0.85,
    });
    const trim = new THREE.Mesh(trimGeometry, trimMaterial);
    trim.position.y = -0.34;
    trim.castShadow = true;
    trim.receiveShadow = true;
    this.boardGroup.add(trim);

    const plateGeometry = new RoundedBoxGeometry(9.5, 0.08, 9.5, 4, 0.2);
    const plateMaterial = new THREE.MeshStandardMaterial({
      color: palette.frame,
      roughness: 0.5,
      metalness: 0.25,
    });
    const plate = new THREE.Mesh(plateGeometry, plateMaterial);
    plate.position.y = -0.4;
    plate.receiveShadow = true;
    this.boardGroup.add(plate);

    const tileGeometry = new THREE.BoxGeometry(0.965, 0.06, 0.965);
    const lightMaterial = new THREE.MeshStandardMaterial({
      color: palette.light,
      roughness: 0.52,
      metalness: 0.06,
    });
    const darkMaterial = new THREE.MeshStandardMaterial({
      color: palette.dark,
      roughness: 0.5,
      metalness: 0.06,
    });
    for (let file = 0; file < 8; file++) {
      for (let rank = 1; rank <= 8; rank++) {
        const square = `${String.fromCharCode(97 + file)}${rank}` as Square;
        const isLight = (file + rank) % 2 === 0;
        const mesh = new THREE.Mesh(tileGeometry, isLight ? lightMaterial : darkMaterial);
        mesh.position.copy(this.squareToVec(square, -0.03));
        mesh.userData.pickSquare = square;
        mesh.receiveShadow = true;
        this.boardGroup.add(mesh);
        this.tileMeshes.push(mesh);
      }
    }

    this.root.add(this.boardGroup);
  }

  private rebuildPieceMaterials(): void {
    this.pieceMaterialPool.forEach((material) => material.dispose());
    this.pieceMaterialPool = [];
    const looks = PIECE_LOOKS[this.style.pieceSet] ?? PIECE_LOOKS.modern;
    const white = this.makeMainMaterial(looks.white);
    const black = this.makeMainMaterial(looks.black);
    const whiteAccent = this.makeAccentMaterial();
    const blackAccent = this.makeAccentMaterial();
    this.pieceMaterials = {
      w: { main: white, accent: whiteAccent },
      b: { main: black, accent: blackAccent },
    };
    this.pieceMaterialPool.push(white, black, whiteAccent, blackAccent);
  }

  private makeMainMaterial(look: PieceLook): THREE.Material {
    const material = new THREE.MeshPhysicalMaterial({
      color: look.color,
      roughness: look.roughness,
      metalness: look.metalness,
      clearcoat: look.clearcoat,
      clearcoatRoughness: 0.35,
    });
    if (look.emissive) {
      material.emissive = new THREE.Color(look.emissive);
      material.emissiveIntensity = look.emissiveIntensity ?? 0.05;
    }
    material.envMapIntensity = 1.0;
    return material;
  }

  private makeAccentMaterial(): THREE.Material {
    const material = new THREE.MeshStandardMaterial({
      color: this.palette.trim,
      roughness: 0.22,
      metalness: 0.85,
    });
    material.envMapIntensity = 1.2;
    return material;
  }

  private createHighlightResources(): void {
    this.tileGlowTexture = makeRoundedSquareTexture();
    this.tileOutlineTexture = makeRoundedSquareOutlineTexture();
    this.dotTexture = makeRadialTexture();
    this.tileGlowGeometry = new THREE.PlaneGeometry(0.96, 0.96);
    this.tileOutlineGeometry = new THREE.PlaneGeometry(0.96, 0.96);
    this.dotGeometry = new THREE.PlaneGeometry(0.42, 0.42);
    this.ringGeometry = new THREE.RingGeometry(0.33, 0.44, 40);

    this.selFillMaterial = this.makeTileMaterial(0.35);
    this.selOutlineMaterial = this.makeOutlineMaterial(0.9);
    this.lastFillMaterial = this.makeTileMaterial(0.16);
    this.checkFillMaterial = this.makeTileMaterial(0.4);
    this.hintFillMaterial = this.makeTileMaterial(0.28);
    this.focusFillMaterial = this.makeOutlineMaterial(0.85);
    this.dotMaterial = new THREE.MeshBasicMaterial({
      map: this.dotTexture,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.captureMaterial = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  private makeTileMaterial(opacity: number): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      map: this.tileGlowTexture,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  private makeOutlineMaterial(opacity: number): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      map: this.tileOutlineTexture,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  private updateHighlightColors(): void {
    this.selFillMaterial.color.set(this.palette.trim);
    this.selOutlineMaterial.color.set(this.palette.trim);
    this.lastFillMaterial.color.set(this.palette.trim);
    this.checkFillMaterial.color.set(this.palette.check);
    this.hintFillMaterial.color.set(this.palette.secondary);
    this.focusFillMaterial.color.set(this.palette.focus);
    this.dotMaterial.color.set(this.palette.secondary);
    this.captureMaterial.color.set(this.palette.capture);
  }

  private renderHighlights(): void {
    this.highlightGroup.clear();
    const highlights = this.highlights;
    if (!highlights) return;

    const addGlow = (square: Square, material: THREE.Material): void => {
      const mesh = new THREE.Mesh(this.tileGlowGeometry, material);
      mesh.position.copy(this.squareToVec(square, 0.025));
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 2;
      this.highlightGroup.add(mesh);
    };
    const addOutline = (square: Square, material: THREE.Material): void => {
      const mesh = new THREE.Mesh(this.tileOutlineGeometry, material);
      mesh.position.copy(this.squareToVec(square, 0.032));
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 3;
      this.highlightGroup.add(mesh);
    };
    const addDot = (square: Square): void => {
      const mesh = new THREE.Mesh(this.dotGeometry, this.dotMaterial);
      mesh.position.copy(this.squareToVec(square, 0.04));
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 4;
      this.highlightGroup.add(mesh);
    };
    const addRing = (square: Square): void => {
      const mesh = new THREE.Mesh(this.ringGeometry, this.captureMaterial);
      mesh.position.copy(this.squareToVec(square, 0.045));
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 4;
      this.highlightGroup.add(mesh);
    };

    if (highlights.selected) {
      addGlow(highlights.selected, this.selFillMaterial);
      addOutline(highlights.selected, this.selOutlineMaterial);
    }
    if (highlights.lastMove) {
      addGlow(highlights.lastMove.from, this.lastFillMaterial);
      addGlow(highlights.lastMove.to, this.lastFillMaterial);
    }
    if (highlights.checkSquare) addGlow(highlights.checkSquare, this.checkFillMaterial);
    if (highlights.hint) {
      addGlow(highlights.hint.from, this.hintFillMaterial);
      addGlow(highlights.hint.to, this.hintFillMaterial);
    }
    if (highlights.focusedSquare && highlights.focusedSquare !== highlights.selected) {
      addOutline(highlights.focusedSquare, this.focusFillMaterial);
    }

    const targets = new Set<string>();
    for (const move of highlights.legalMoves) {
      if (targets.has(move.to)) continue;
      targets.add(move.to);
      if (move.captured || move.flags.includes('e')) addRing(move.to);
      else addDot(move.to);
    }
    this.requestSingleRender();
  }

  private squareToVec(square: Square, y: number): THREE.Vector3 {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]);
    return new THREE.Vector3(file - 3.5, y, 4.5 - rank);
  }

  private runTween(
    duration: number,
    update: (p: number) => void,
    delay = 0,
  ): Promise<void> {
    return new Promise((resolve) => {
      if (duration <= 0) {
        update(1);
        resolve();
        return;
      }
      this.tweens.push({ start: performance.now(), duration, delay, update, resolve });
      this.scheduleLoop();
    });
  }

  private delay(ms: number): Promise<void> {
    return this.runTween(ms, () => undefined);
  }

  private startShake(duration: number, strength: number): void {
    this.shakeStart = performance.now();
    this.shakeEnd = this.shakeStart + duration;
    this.shakeStrength = strength;
    this.scheduleLoop();
  }

  private scheduleLoop(): void {
    if (this.rafId !== null || this.disposed) return;
    this.rafId = requestAnimationFrame(this.frame);
  }

  private requestSingleRender(): void {
    this.renderQueued = true;
    this.scheduleLoop();
  }

  private readonly frame = (time: number): void => {
    this.rafId = null;

    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tween = this.tweens[i];
      const elapsed = time - tween.start - tween.delay;
      if (elapsed < 0) continue;
      const p = Math.min(1, elapsed / tween.duration);
      tween.update(p);
      if (p >= 1) {
        this.tweens.splice(i, 1);
        tween.resolve();
      }
    }

    for (let i = this.effects.length - 1; i >= 0; i--) {
      if (this.effects[i](time) === false) this.effects.splice(i, 1);
    }

    if (time < this.shakeEnd) {
      const k = (this.shakeEnd - time) / Math.max(1, this.shakeEnd - this.shakeStart);
      const strength = this.shakeStrength * k;
      this.root.position.set(
        (Math.random() - 0.5) * strength * 2,
        (Math.random() - 0.5) * strength * 0.5,
        (Math.random() - 0.5) * strength * 2,
      );
    } else if (this.root.position.lengthSq() > 0) {
      this.root.position.set(0, 0, 0);
    }

    if (this.active) {
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    }

    const queued = this.renderQueued;
    this.renderQueued = false;
    const hasWork =
      this.tweens.length > 0 || this.effects.length > 0 || time < this.shakeEnd || queued;
    if (hasWork) this.scheduleLoop();
  };
}
