import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  ChevronDown,
  ChevronUp,
  Orbit,
  ArrowDownToLine,
  Tornado,
  Sparkles,
  Zap,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AccentTheme, PhysicsMode } from '../types';
import { soundEngine } from '../utils/sound';

interface PhysicsArenaProps {
  physicsMode: PhysicsMode;
  onModeChange: (mode: PhysicsMode) => void;
  accentTheme: AccentTheme;
  onThemeChange: (theme: AccentTheme) => void;
  shockwaveNonce: number;
  onTriggerShockwave: () => void;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  onNavigate?: (view: 'compiler' | 'analytics' | 'users' | 'insights') => void;
}

const ACCENT_PALETTES: Record<
  AccentTheme,
  { primary: number; secondary: number; rim: number; hex: string; label: string }
> = {
  cyan: { primary: 0x00e5ff, secondary: 0x8b5cf6, rim: 0x38bdf8, hex: '#00e5ff', label: 'Cyan' },
  violet: { primary: 0xa855f7, secondary: 0x06b6d4, rim: 0xc084fc, hex: '#a855f7', label: 'Violet' },
  amber: { primary: 0xf59e0b, secondary: 0xef4444, rim: 0xfbbf24, hex: '#f59e0b', label: 'Amber' },
};

const MODE_ITEMS: { id: PhysicsMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'orbit', label: 'Orbit', icon: Orbit },
  { id: 'gravity', label: 'Gravity', icon: ArrowDownToLine },
  { id: 'vortex', label: 'Vortex', icon: Tornado },
  { id: 'explode', label: 'Explode', icon: Sparkles },
];

// Reusable math objects (zero GC in render loop)
const _diff = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _pointerWorld = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _interactionPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -2.2);

interface PhysicsBody {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  mass: number;
  rotAxis: THREE.Vector3;
  rotSpeed: number;
  baseColor: THREE.Color;
}

function createGridTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#050810';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(0, 229, 255, 0.14)';
    ctx.lineWidth = 1.5;
    const step = 64;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(0, 229, 255, 0.32)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, size, size);

    ctx.fillStyle = 'rgba(139, 92, 246, 0.35)';
    for (let x = 0; x <= size; x += step) {
      for (let y = 0; y <= size; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
    grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.38)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const PhysicsArena: React.FC<PhysicsArenaProps> = ({
  physicsMode,
  onModeChange,
  accentTheme,
  onThemeChange,
  shockwaveNonce,
  onTriggerShockwave,
  audioEnabled,
  onToggleAudio,
  onNavigate,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [contextLost, setContextLost] = useState(false);
  const [metrics, setMetrics] = useState({ fps: 60, kineticEnergy: 12.4, links: 48 });

  // Refs synced to latest props so WebGL scene never tears down on UI state changes
  const modeRef = useRef<PhysicsMode>(physicsMode);
  const themeRef = useRef<AccentTheme>(accentTheme);
  const resetFlagRef = useRef(false);
  const pulseFlagRef = useRef(false);

  useEffect(() => {
    modeRef.current = physicsMode;
    if (physicsMode === 'explode') {
      pulseFlagRef.current = true;
    }
  }, [physicsMode]);

  useEffect(() => {
    themeRef.current = accentTheme;
  }, [accentTheme]);

  useEffect(() => {
    if (shockwaveNonce > 0) {
      pulseFlagRef.current = true;
    }
  }, [shockwaveNonce]);

  // Keyboard shortcut 'H' to toggle dock visibility
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockOpen((prev) => !prev);
      } else if (e.code === 'Space') {
        e.preventDefault();
        onTriggerShockwave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onTriggerShockwave]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let frameId = 0;

    // Interactive 2D Canvas neon physics fallback when WebGL is unavailable or fails
    const start2DFallback = () => {
      if (disposed) return;
      const canvas = document.createElement('canvas');
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      container.innerHTML = '';
      container.appendChild(canvas);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setContextLost(true);
        return;
      }

      const resize2D = () => {
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        canvas.width = w;
        canvas.height = h;
      };
      resize2D();
      window.addEventListener('resize', resize2D);

      const nodes = Array.from({ length: 36 }, (_, i) => {
        const ang = (i / 36) * Math.PI * 2;
        const rad = 95 + (i % 4) * 42;
        return {
          x: (canvas.width / 2) + Math.cos(ang) * rad,
          y: (canvas.height / 2) + Math.sin(ang) * rad,
          vx: -Math.sin(ang) * 90,
          vy: Math.cos(ang) * 90,
          r: 4 + (i % 3) * 2.5,
        };
      });

      let px = -9999;
      let py = -9999;
      let wave = 1;
      let last = performance.now();

      const onMove2D = (e: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        px = e.clientX - rect.left;
        py = e.clientY - rect.top;
      };
      const onUp2D = () => {
        pulseFlagRef.current = true;
      };
      canvas.addEventListener('pointermove', onMove2D);
      canvas.addEventListener('pointerup', onUp2D);

      const tick2D = () => {
        if (disposed) return;
        const now = performance.now();
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        const w = canvas.width;
        const h = canvas.height;
        const cx = w / 2;
        const cy = h / 2;
        const pal = ACCENT_PALETTES[themeRef.current];

        ctx.fillStyle = 'rgba(5, 7, 14, 0.32)';
        ctx.fillRect(0, 0, w, h);

        // Subtle grid
        ctx.strokeStyle = 'rgba(0, 229, 255, 0.05)';
        ctx.lineWidth = 1;
        for (let gx = 0; gx < w; gx += 64) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, h);
          ctx.stroke();
        }
        for (let gy = 0; gy < h; gy += 64) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(w, gy);
          ctx.stroke();
        }

        if (resetFlagRef.current) {
          resetFlagRef.current = false;
          nodes.forEach((n, i) => {
            const ang = (i / nodes.length) * Math.PI * 2;
            const rad = 110 + (i % 4) * 38;
            n.x = cx + Math.cos(ang) * rad;
            n.y = cy + Math.sin(ang) * rad;
            n.vx = -Math.sin(ang) * 90;
            n.vy = Math.cos(ang) * 90;
          });
        }

        const blast = pulseFlagRef.current;
        if (blast) {
          pulseFlagRef.current = false;
          wave = 0;
          soundEngine.playShockwave();
        }
        if (wave < 1) {
          wave = Math.min(1, wave + dt * 1.4);
          ctx.beginPath();
          ctx.arc(cx, cy, 40 + wave * Math.min(w, h) * 0.45, 0, Math.PI * 2);
          ctx.strokeStyle = pal.hex;
          ctx.globalAlpha = (1 - wave) * 0.7;
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        // Core glow
        const coreGrad = ctx.createRadialGradient(cx, cy, 6, cx, cy, 90);
        coreGrad.addColorStop(0, pal.hex);
        coreGrad.addColorStop(0.4, 'rgba(139, 92, 246, 0.25)');
        coreGrad.addColorStop(1, 'rgba(5, 7, 14, 0)');
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, 90, 0, Math.PI * 2);
        ctx.fill();

        const mode = modeRef.current;
        let energy = 0;
        for (const n of nodes) {
          const dx = cx - n.x;
          const dy = cy - n.y;
          const d = Math.hypot(dx, dy) || 1;
          if (blast) {
            n.vx -= (dx / d) * 320;
            n.vy -= (dy / d) * 320;
          }
          if (mode === 'gravity') {
            n.vy += 420 * dt;
          } else if (mode === 'vortex') {
            n.vx += (-dy / d) * 260 * dt + (dx / d) * (d - 160) * 1.6 * dt;
            n.vy += (dx / d) * 260 * dt + (dy / d) * (d - 160) * 1.6 * dt;
          } else {
            n.vx += (dx / d) * (d - 180) * 1.4 * dt + (-dy / d) * 110 * dt;
            n.vy += (dy / d) * (d - 180) * 1.4 * dt + (dx / d) * 110 * dt;
          }

          const pdx = n.x - px;
          const pdy = n.y - py;
          const pd = Math.hypot(pdx, pdy);
          if (pd > 0 && pd < 140) {
            n.vx += (pdx / pd) * 480 * dt;
            n.vy += (pdy / pd) * 480 * dt;
          }

          n.vx *= Math.exp(-0.6 * dt);
          n.vy *= Math.exp(-0.6 * dt);
          n.x += n.vx * dt;
          n.y += n.vy * dt;

          if (n.x < n.r) { n.x = n.r; n.vx = Math.abs(n.vx) * 0.85; }
          if (n.x > w - n.r) { n.x = w - n.r; n.vx = -Math.abs(n.vx) * 0.85; }
          if (n.y < n.r) { n.y = n.r; n.vy = Math.abs(n.vy) * 0.85; }
          if (n.y > h - n.r) { n.y = h - n.r; n.vy = -Math.abs(n.vy) * 0.85; }
          energy += (n.vx * n.vx + n.vy * n.vy) * 0.0002;
        }

        // Links
        let links = 0;
        ctx.strokeStyle = pal.hex;
        for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const a = nodes[i];
            const b = nodes[j];
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            if (d < 135) {
              ctx.globalAlpha = (1 - d / 135) * 0.45;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
              links++;
            }
          }
        }
        ctx.globalAlpha = 1;

        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
          ctx.fillStyle = i % 3 === 0 ? '#a855f7' : pal.hex;
          ctx.fill();
        }

        if (Math.random() < 0.08) {
          setMetrics({ fps: 60, kineticEnergy: Number(energy.toFixed(1)), links });
        }

        frameId = requestAnimationFrame(tick2D);
      };

      (container as unknown as { __resetPhysics?: () => void }).__resetPhysics = () => {
        resetFlagRef.current = true;
        pulseFlagRef.current = true;
      };

      tick2D();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        window.removeEventListener('resize', resize2D);
        canvas.removeEventListener('pointermove', onMove2D);
        canvas.removeEventListener('pointerup', onUp2D);
        if (canvas.parentNode === container) container.removeChild(canvas);
      };
    };

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    let renderer: THREE.WebGLRenderer;
    let scene: THREE.Scene;
    let camera: THREE.PerspectiveCamera;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    try {
      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x05070e);
      scene.fog = new THREE.FogExp2(0x05070e, 0.032);

      camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 140);
      camera.position.set(0, 6.2, 13.8);

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      container.appendChild(renderer.domElement);

      // Mandatory studio environment map for metallic reflections
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;
      pmremGenerator.dispose();
    } catch {
      return start2DFallback();
    }

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    // Post-processing bloom (real GPUs only)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width / 2, height / 2), 0.55, 0.48, 0.72);
      composer.addPass(bloomPass);
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.05;
    controls.enablePan = false;
    controls.minDistance = 6;
    controls.maxDistance = 26;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.target.set(0, 2.2, 0);
    controls.update();

    // Lighting rig (warm key + cool hemi fill + neon rim/core lights)
    const hemi = new THREE.HemisphereLight(0x88b4ff, 0x0b0f1c, 0.65);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.8);
    keyLight.position.set(10, 16, 8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -12;
      keyLight.shadow.camera.right = 12;
      keyLight.shadow.camera.top = 12;
      keyLight.shadow.camera.bottom = -12;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const corePointLight = new THREE.PointLight(0x00e5ff, 6.5, 22, 1.6);
    corePointLight.position.set(0, 2.6, 0);
    scene.add(corePointLight);

    const rimLight = new THREE.DirectionalLight(0x8b5cf6, 1.2);
    rimLight.position.set(-10, 6, -12);
    scene.add(rimLight);

    // Floor grid with polygonOffset
    const gridTex = createGridTexture();
    gridTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const floorGeo = new THREE.PlaneGeometry(72, 72);
    const floorMat = new THREE.MeshStandardMaterial({
      map: gridTex,
      roughness: 0.72,
      metalness: 0.32,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Contact shadow plane
    const contactTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false, opacity: 0.72 }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.02;
    scene.add(shadowPlane);

    // Composite 3D Kinetic Reactor Core (12+ distinct PBR parts)
    const reactorGroup = new THREE.Group();
    scene.add(reactorGroup);

    const darkTitaniumMat = new THREE.MeshStandardMaterial({
      color: 0x161d2e,
      metalness: 0.88,
      roughness: 0.28,
    });
    const matteBasaltMat = new THREE.MeshStandardMaterial({
      color: 0x0d121d,
      metalness: 0.25,
      roughness: 0.78,
    });
    const primaryGlowMat = new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x00e5ff,
      emissiveIntensity: 1.85,
      roughness: 0.18,
      metalness: 0.4,
    });
    const secondaryGlowMat = new THREE.MeshStandardMaterial({
      color: 0x8b5cf6,
      emissive: 0x8b5cf6,
      emissiveIntensity: 1.45,
      roughness: 0.22,
      metalness: 0.5,
    });

    // 1. Stepped octagonal plinth base
    const baseLower = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.0, 0.36, 8), matteBasaltMat);
    baseLower.position.y = 0.18;
    baseLower.receiveShadow = true;
    baseLower.castShadow = true;
    reactorGroup.add(baseLower);

    // 2. Brushed collar tier
    const baseUpper = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.25, 0.26, 8), darkTitaniumMat);
    baseUpper.position.y = 0.49;
    baseUpper.castShadow = true;
    reactorGroup.add(baseUpper);

    // 3. Base neon emitter ring
    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(2.22, 0.045, 12, 48), primaryGlowMat);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.y = 0.42;
    reactorGroup.add(baseRing);

    // 4-7. Four containment pylons symmetrically anchored to base
    const pylonGeo = new THREE.BoxGeometry(0.24, 1.45, 0.38);
    const pylonCapGeo = new THREE.BoxGeometry(0.14, 0.36, 0.14);
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const pylonGroup = new THREE.Group();
      pylonGroup.position.set(Math.cos(ang) * 1.92, 0.62, Math.sin(ang) * 1.92);
      pylonGroup.rotation.y = -ang + Math.PI / 2;
      const strut = new THREE.Mesh(pylonGeo, darkTitaniumMat);
      strut.position.y = 0.6;
      strut.rotation.x = -0.22;
      strut.castShadow = true;
      pylonGroup.add(strut);

      const emitterTip = new THREE.Mesh(pylonCapGeo, secondaryGlowMat);
      emitterTip.position.set(0, 1.28, -0.14);
      pylonGroup.add(emitterTip);
      reactorGroup.add(pylonGroup);
    }

    // 8. Floating Core Assembly (centered at y = 2.65)
    const coreHub = new THREE.Group();
    coreHub.position.y = 2.65;
    reactorGroup.add(coreHub);

    const innerCoreMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1628,
      emissive: 0x00e5ff,
      emissiveIntensity: 1.5,
      metalness: 0.72,
      roughness: 0.16,
      clearcoat: 1.0,
      flatShading: true,
    });
    const innerCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.76, 1), innerCoreMat);
    coreHub.add(innerCore);

    // 9. Geodesic wireframe cage
    const cageMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      wireframe: true,
      transparent: true,
      opacity: 0.42,
    });
    const cage = new THREE.Mesh(new THREE.IcosahedronGeometry(1.12, 0), cageMat);
    coreHub.add(cage);

    // 10-12. Counter-rotating gyroscopic gimbal rings
    const ringOuter = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.055, 16, 72), darkTitaniumMat);
    const ringOuterTrim = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.018, 8, 72), primaryGlowMat);
    ringOuter.add(ringOuterTrim);
    coreHub.add(ringOuter);

    const ringMid = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.045, 14, 64), darkTitaniumMat);
    const ringMidTrim = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.016, 8, 64), secondaryGlowMat);
    ringMid.add(ringMidTrim);
    coreHub.add(ringMid);

    const ringInner = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.032, 12, 48), primaryGlowMat);
    coreHub.add(ringInner);

    // Shockwave expanding torus mesh
    const waveMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const shockwaveRing = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.06, 12, 64), waveMat);
    shockwaveRing.rotation.x = Math.PI / 2;
    shockwaveRing.position.y = 2.65;
    scene.add(shockwaveRing);
    let waveProgress = 1.0;

    // Interactive 3D Physics Bodies (36 glowing polyhedral nodes)
    const BODY_COUNT = 36;
    const bodies: PhysicsBody[] = [];
    const sphereGeo = new THREE.SphereGeometry(1, 18, 14);
    const octaGeo = new THREE.OctahedronGeometry(1, 0);
    const dodecaGeo = new THREE.DodecahedronGeometry(1, 0);

    const seededPos = (index: number, out: THREE.Vector3) => {
      const phi = Math.acos(1 - (2 * (index + 0.5)) / BODY_COUNT);
      const theta = Math.PI * (1 + Math.sqrt(5)) * index;
      const r = 3.4 + (index % 5) * 0.72;
      out.set(
        r * Math.sin(phi) * Math.cos(theta),
        2.9 + r * Math.cos(phi) * 0.45,
        r * Math.sin(phi) * Math.sin(theta),
      );
    };

    for (let i = 0; i < BODY_COUNT; i++) {
      const radius = 0.19 + (i % 4) * 0.065;
      const isSecondary = i % 3 === 0;
      const geo = i % 3 === 0 ? octaGeo : i % 3 === 1 ? sphereGeo : dodecaGeo;
      const mat = new THREE.MeshStandardMaterial({
        color: isSecondary ? 0x2a1f4a : 0x0d2635,
        emissive: isSecondary ? 0x8b5cf6 : 0x00e5ff,
        emissiveIntensity: 0.95,
        metalness: 0.78,
        roughness: 0.2,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.setScalar(radius);
      mesh.castShadow = !isSoftwareGl;

      const pos = new THREE.Vector3();
      seededPos(i, pos);
      mesh.position.copy(pos);

      const tangent = new THREE.Vector3(-pos.z, 0.2, pos.x).normalize().multiplyScalar(2.4 + (i % 3) * 0.5);
      const body: PhysicsBody = {
        mesh,
        pos,
        vel: tangent,
        radius,
        mass: radius * radius * radius * 8,
        rotAxis: new THREE.Vector3((i % 7) - 3, (i % 5) - 2, (i % 3) - 1).normalize(),
        rotSpeed: 0.8 + (i % 4) * 0.45,
        baseColor: new THREE.Color(isSecondary ? 0x8b5cf6 : 0x00e5ff),
      };
      bodies.push(body);
      scene.add(mesh);
    }

    // Dynamic energy filament lines connecting nearby physics bodies
    const MAX_LINKS = 220;
    const linePositions = new Float32Array(MAX_LINKS * 2 * 3);
    const lineColors = new Float32Array(MAX_LINKS * 2 * 3);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    lineGeo.setAttribute('color', new THREE.BufferAttribute(lineColors, 3));
    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const linkLines = new THREE.LineSegments(lineGeo, lineMat);
    linkLines.frustumCulled = false;
    scene.add(linkLines);

    // Subtle floating ambient dust field
    const DUST_COUNT = 260;
    const dustPos = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < DUST_COUNT; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 34;
      dustPos[i * 3 + 1] = 0.4 + Math.random() * 14;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 34;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0x00e5ff,
      size: 0.08,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const dust = new THREE.Points(dustGeo, dustMat);
    scene.add(dust);

    // Pointer interactivity
    let pointerActive = false;
    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_ndc, camera);
      const hit = _raycaster.ray.intersectPlane(_interactionPlane, _pointerWorld);
      pointerActive = Boolean(hit);
    };
    const onPointerLeave = () => {
      pointerActive = false;
    };
    let pointerDownTime = 0;
    const onPointerDown = () => {
      pointerDownTime = performance.now();
    };
    const onPointerUp = (e: PointerEvent) => {
      if (performance.now() - pointerDownTime < 210 && e.button === 0) {
        onPointerMove(e);
        pulseFlagRef.current = true;
      }
    };
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize observer
    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composer) composer.setSize(w, h);
      if (bloomPass) bloomPass.resolution.set(w / 2, h / 2);
    };
    window.addEventListener('resize', onResize);

    // Animation loop (paced properly on software WebGL via afterDraw)
    let lastTime = performance.now();
    let elapsed = 0;
    let fpsAccum = 0;
    let fpsFrames = 0;
    let lastMetricPush = performance.now();
    const coreCenter = new THREE.Vector3(0, 2.65, 0);
    const activePrimary = new THREE.Color(0x00e5ff);
    const activeSecondary = new THREE.Color(0x8b5cf6);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function applyThemeColors(dt: number) {
      const target = ACCENT_PALETTES[themeRef.current];
      activePrimary.lerp(new THREE.Color(target.primary), 1 - Math.exp(-5 * dt));
      activeSecondary.lerp(new THREE.Color(target.secondary), 1 - Math.exp(-5 * dt));

      primaryGlowMat.color.copy(activePrimary);
      primaryGlowMat.emissive.copy(activePrimary);
      secondaryGlowMat.color.copy(activeSecondary);
      secondaryGlowMat.emissive.copy(activeSecondary);
      innerCoreMat.emissive.copy(activePrimary);
      cageMat.color.copy(activePrimary);
      corePointLight.color.copy(activePrimary);
      rimLight.color.copy(activeSecondary);
      waveMat.color.copy(activePrimary);
      dustMat.color.copy(activePrimary);
    }

    function tick() {
      if (disposed) return;

      const now = performance.now();
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);
      elapsed += dt;

      applyThemeColors(dt);

      // Animate reactor hub & gyroscopic gimbals
      innerCore.rotation.y += dt * 0.9;
      innerCore.rotation.x += dt * 0.45;
      const pulseScale = 1 + Math.sin(elapsed * 3.2) * 0.045 + (1 - waveProgress) * 0.22;
      innerCore.scale.setScalar(pulseScale);
      cage.rotation.y -= dt * 0.42;
      cage.rotation.z += dt * 0.22;
      ringOuter.rotation.x = Math.sin(elapsed * 0.6) * 0.45 + elapsed * 0.48;
      ringOuter.rotation.y = elapsed * 0.34;
      ringMid.rotation.y = -elapsed * 0.68;
      ringMid.rotation.z = elapsed * 0.52;
      ringInner.rotation.x = -elapsed * 1.15;
      ringInner.rotation.y = elapsed * 0.72;
      coreHub.position.y = 2.65 + Math.sin(elapsed * 1.6) * 0.14;
      corePointLight.position.y = coreHub.position.y;
      corePointLight.intensity = 6.2 + (1 - waveProgress) * 9.0;

      // Reset bodies
      if (resetFlagRef.current) {
        resetFlagRef.current = false;
        for (let i = 0; i < BODY_COUNT; i++) {
          const b = bodies[i];
          seededPos(i, b.pos);
          b.vel.set(-b.pos.z, 0.2, b.pos.x).normalize().multiplyScalar(2.4 + (i % 3) * 0.5);
        }
      }

      // Trigger radial shockwave impulse
      let applyShockwave = false;
      if (pulseFlagRef.current) {
        pulseFlagRef.current = false;
        applyShockwave = true;
        waveProgress = 0;
        soundEngine.playShockwave();
      }

      if (waveProgress < 1) {
        waveProgress = Math.min(1, waveProgress + dt * 1.35);
        shockwaveRing.scale.setScalar(1 + waveProgress * 11.5);
        waveMat.opacity = (1 - waveProgress) * 0.85;
      } else {
        waveMat.opacity = 0;
      }

      const mode = modeRef.current;
      let totalEnergy = 0;

      // Step physics bodies
      for (let i = 0; i < BODY_COUNT; i++) {
        const b = bodies[i];
        _diff.copy(coreCenter).sub(b.pos);
        const distSq = Math.max(0.4, _diff.lengthSq());
        const dist = Math.sqrt(distSq);

        if (applyShockwave) {
          _tmp.copy(b.pos).sub(coreCenter).normalize();
          b.vel.addScaledVector(_tmp, 9.5 + (i % 3) * 1.8);
          b.vel.y += 2.2;
        }

        if (mode === 'orbit') {
          // Central spring attraction + tangential orbital swirl
          const pull = (dist - 4.4) * 1.9;
          b.vel.addScaledVector(_diff.normalize(), pull * dt);
          _tmp.set(-b.pos.z, 0, b.pos.x).normalize();
          b.vel.addScaledVector(_tmp, 2.3 * dt);
          b.vel.y += (coreCenter.y - b.pos.y) * 1.15 * dt;
          b.vel.multiplyScalar(Math.exp(-0.55 * dt));
        } else if (mode === 'gravity') {
          b.vel.y -= 9.8 * dt;
          // Gentle containment pull toward center XZ
          b.vel.x -= b.pos.x * 0.25 * dt;
          b.vel.z -= b.pos.z * 0.25 * dt;
          b.vel.multiplyScalar(Math.exp(-0.18 * dt));
        } else if (mode === 'vortex') {
          const radial = Math.sqrt(b.pos.x * b.pos.x + b.pos.z * b.pos.z) + 0.01;
          const targetR = 2.6 + (b.pos.y * 0.35);
          const radialPull = (radial - targetR) * 2.8;
          b.vel.x -= (b.pos.x / radial) * radialPull * dt;
          b.vel.z -= (b.pos.z / radial) * radialPull * dt;
          b.vel.x += (-b.pos.z / radial) * 9.5 * dt;
          b.vel.z += (b.pos.x / radial) * 9.5 * dt;
          b.vel.y += (3.8 - b.pos.y) * 1.8 * dt + Math.sin(elapsed * 2 + i) * 1.4 * dt;
          b.vel.multiplyScalar(Math.exp(-0.85 * dt));
        } else if (mode === 'explode') {
          // High-energy loose rebound
          const targetR = 6.8;
          const pull = (dist - targetR) * 0.9;
          b.vel.addScaledVector(_diff.normalize(), pull * dt);
          b.vel.multiplyScalar(Math.exp(-0.32 * dt));
        }

        // Pointer magnetic repulsion field
        if (pointerActive) {
          _tmp.copy(b.pos).sub(_pointerWorld);
          const pDistSq = _tmp.lengthSq();
          if (pDistSq < 18 && pDistSq > 0.04) {
            const pDist = Math.sqrt(pDistSq);
            const force = (1 - pDist / 4.25) * 18;
            b.vel.addScaledVector(_tmp.normalize(), force * dt);
          }
        }

        // Keep clear of core hub radius
        if (dist < 2.2) {
          _tmp.copy(b.pos).sub(coreCenter).normalize();
          b.pos.copy(coreCenter).addScaledVector(_tmp, 2.2);
          const vn = b.vel.dot(_tmp);
          if (vn < 0) b.vel.addScaledVector(_tmp, -1.8 * vn);
        }

        // Integrate position
        b.pos.addScaledVector(b.vel, dt);

        // Floor collision with elastic restitution
        if (b.pos.y < b.radius + 0.02) {
          b.pos.y = b.radius + 0.02;
          b.vel.y = Math.abs(b.vel.y) * 0.78;
          b.vel.x *= 0.96;
          b.vel.z *= 0.96;
        }
        // Soft arena dome boundary
        if (b.pos.y > 10.5) {
          b.pos.y = 10.5;
          b.vel.y = -Math.abs(b.vel.y) * 0.7;
        }
        const horizSq = b.pos.x * b.pos.x + b.pos.z * b.pos.z;
        if (horizSq > 95) {
          const horiz = Math.sqrt(horizSq);
          b.pos.x = (b.pos.x / horiz) * 9.7;
          b.pos.z = (b.pos.z / horiz) * 9.7;
          b.vel.x *= -0.7;
          b.vel.z *= -0.7;
        }

        b.mesh.position.copy(b.pos);
        b.mesh.rotateOnAxis(b.rotAxis, b.rotSpeed * dt);

        // Dynamic velocity-reactive emissive glow
        const speed = b.vel.length();
        totalEnergy += 0.5 * b.mass * speed * speed;
        const mat = b.mesh.material as THREE.MeshStandardMaterial;
        mat.emissive.copy(i % 3 === 0 ? activeSecondary : activePrimary);
        mat.emissiveIntensity = Math.min(2.6, 0.75 + speed * 0.19);
      }

      // Pairwise elastic collisions (36 bodies = 630 pairs, very fast)
      for (let i = 0; i < BODY_COUNT; i++) {
        for (let j = i + 1; j < BODY_COUNT; j++) {
          const a = bodies[i];
          const b = bodies[j];
          _diff.copy(b.pos).sub(a.pos);
          const minDist = a.radius + b.radius + 0.04;
          const dSq = _diff.lengthSq();
          if (dSq > 0 && dSq < minDist * minDist) {
            const d = Math.sqrt(dSq);
            _diff.divideScalar(d);
            const overlap = (minDist - d) * 0.5;
            a.pos.addScaledVector(_diff, -overlap);
            b.pos.addScaledVector(_diff, overlap);

            _tmp.copy(b.vel).sub(a.vel);
            const velAlongNormal = _tmp.dot(_diff);
            if (velAlongNormal < 0) {
              const e = 0.85;
              const jImp = (-(1 + e) * velAlongNormal) / (1 / a.mass + 1 / b.mass);
              a.vel.addScaledVector(_diff, -jImp / a.mass);
              b.vel.addScaledVector(_diff, jImp / b.mass);
            }
          }
        }
      }

      // Update glowing filament links
      let linkCount = 0;
      const maxDistSq = 3.15 * 3.15;
      for (let i = 0; i < BODY_COUNT && linkCount < MAX_LINKS; i++) {
        for (let j = i + 1; j < BODY_COUNT && linkCount < MAX_LINKS; j++) {
          const a = bodies[i];
          const b = bodies[j];
          const dSq = a.pos.distanceToSquared(b.pos);
          if (dSq < maxDistSq) {
            const alpha = 1 - Math.sqrt(dSq) / 3.15;
            const offset = linkCount * 6;
            linePositions[offset] = a.pos.x;
            linePositions[offset + 1] = a.pos.y;
            linePositions[offset + 2] = a.pos.z;
            linePositions[offset + 3] = b.pos.x;
            linePositions[offset + 4] = b.pos.y;
            linePositions[offset + 5] = b.pos.z;

            lineColors[offset] = activePrimary.r * alpha;
            lineColors[offset + 1] = activePrimary.g * alpha;
            lineColors[offset + 2] = activePrimary.b * alpha;
            lineColors[offset + 3] = activeSecondary.r * alpha;
            lineColors[offset + 4] = activeSecondary.g * alpha;
            lineColors[offset + 5] = activeSecondary.b * alpha;
            linkCount++;
          }
        }
      }
      lineGeo.setDrawRange(0, linkCount * 2);
      lineGeo.attributes.position.needsUpdate = true;
      lineGeo.attributes.color.needsUpdate = true;

      dust.rotation.y += dt * 0.03;

      controls.update();
      if (composer) composer.render();
      else renderer.render(scene, camera);

      // Update HUD telemetry ~3x/sec without React churn
      if (rawDt > 0) {
        fpsAccum += 1 / rawDt;
        fpsFrames++;
      }
      if (now - lastMetricPush > 450 && fpsFrames > 0) {
        setMetrics({
          fps: Math.min(120, Math.round(fpsAccum / fpsFrames)),
          kineticEnergy: Number(totalEnergy.toFixed(1)),
          links: linkCount,
        });
        fpsAccum = 0;
        fpsFrames = 0;
        lastMetricPush = now;
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    // Store reset hook on mount container for button handler
    (container as unknown as { __resetPhysics?: () => void }).__resetPhysics = () => {
      resetFlagRef.current = true;
      pulseFlagRef.current = true;
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      gridTex.dispose();
      contactTex.dispose();
      envTarget?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const handleReset = () => {
    soundEngine.playClick();
    const container = mountRef.current as (HTMLDivElement & { __resetPhysics?: () => void }) | null;
    container?.__resetPhysics?.();
  };

  const accentHex = ACCENT_PALETTES[accentTheme].hex;

  return (
    <section className="relative w-full h-[calc(100vh-64px)] min-h-[540px] overflow-hidden bg-[#05070e]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full cursor-crosshair" />

      {/* Minimal top-left editorial HUD overlay (no opaque wall, no backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute top-6 left-6 z-10 max-w-md select-none">
        <p className="text-xs font-medium tracking-wider text-slate-400">
          Interactive 3D Physics Reactor · 36 Bodies
        </p>
        <h1 className="font-display mt-1.5 text-3xl sm:text-4xl font-bold leading-tight text-white [text-wrap:balance]">
          Reactive Field &amp; Kinetic Arena
        </h1>
        <p className="mt-2 text-sm text-slate-400 leading-relaxed max-w-sm">
          Drag to orbit, move pointer to repel nodes, or click anywhere to fire a radial shockwave.
        </p>
        <div className="mt-4 flex items-center gap-4 text-xs font-mono tabular-nums text-slate-300">
          <span>
            <span className="text-slate-500">FPS </span>
            <strong style={{ color: accentHex }}>{metrics.fps}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span>
            <span className="text-slate-500">Energy </span>
            <strong className="text-white">{metrics.kineticEnergy} J</strong>
          </span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span>
            <span className="text-slate-500">Links </span>
            <strong className="text-white">{metrics.links}</strong>
          </span>
        </div>

        {/* Subtle quick jump links */}
        {onNavigate && (
          <div className="pointer-events-auto mt-5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('compiler')}
              className="neon-btn-primary px-4 py-2 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Compiler Studio
            </button>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="px-4 py-2 text-xs font-medium rounded-md border border-slate-700/80 bg-[#0b101b]/90 text-slate-200 hover:border-cyan-400/50 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Live Analytics
            </button>
          </div>
        )}
      </div>

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#05070e] p-6 text-center">
          <p className="font-display text-xl font-semibold text-white">3D Renderer Paused</p>
          <p className="mt-2 max-w-sm text-sm text-slate-400">
            WebGL context was temporarily interrupted. Reload or switch to another workspace tab.
          </p>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock (no backdrop-blur over WebGL) */}
      <div className="absolute bottom-5 left-1/2 z-10 flex w-fit max-w-[94vw] -translate-x-1/2 flex-col items-center">
        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            setDockOpen((prev) => !prev);
          }}
          className="mb-1.5 flex items-center gap-1.5 rounded-t-md border border-slate-700/70 bg-[#0b101b]/95 px-3 py-1 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          aria-expanded={dockOpen}
        >
          {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          <span>{dockOpen ? 'Hide Controls' : 'Show Controls'}</span>
        </button>

        {dockOpen && (
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-slate-700/60 bg-[#0b101b]/95 px-3 py-2 shadow-2xl shadow-black/70">
            {/* Physics modes */}
            <div className="flex items-center gap-1 rounded-lg bg-[#05070e] p-1">
              {MODE_ITEMS.map(({ id, label, icon: Icon }) => {
                const active = physicsMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onModeChange(id);
                    }}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/50'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <span className="hidden sm:block h-5 w-px bg-slate-800" aria-hidden="true" />

            {/* Impulse actions */}
            <button
              type="button"
              onClick={onTriggerShockwave}
              className="flex items-center gap-1.5 rounded-md bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-400/40 hover:bg-cyan-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Zap className="h-3.5 w-3.5" />
              <span>Shockwave</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800/80 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Reset physics field"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>

            <span className="hidden sm:block h-5 w-px bg-slate-800" aria-hidden="true" />

            {/* Neon accent theme swatches */}
            <div className="flex items-center gap-1.5 px-1" role="group" aria-label="Neon color theme">
              {(Object.keys(ACCENT_PALETTES) as AccentTheme[]).map((themeKey) => {
                const pal = ACCENT_PALETTES[themeKey];
                const selected = accentTheme === themeKey;
                return (
                  <button
                    key={themeKey}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onThemeChange(themeKey);
                    }}
                    title={`${pal.label} glow theme`}
                    aria-label={`${pal.label} glow theme`}
                    className={`h-5 w-5 rounded-full transition-transform cursor-pointer ${
                      selected ? 'scale-110 ring-2 ring-white/80 ring-offset-2 ring-offset-[#0b101b]' : 'opacity-70 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: pal.hex }}
                  />
                );
              })}
            </div>

            <button
              type="button"
              onClick={onToggleAudio}
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
              title={audioEnabled ? 'Mute audio effects' : 'Enable audio effects'}
              aria-label={audioEnabled ? 'Mute audio effects' : 'Enable audio effects'}
            >
              {audioEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
