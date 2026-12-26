import {
  VideoClip,
  TextOverlayClip,
  EffectOverlayClip,
  TransitionType,
  ChromaKeySettings,
  FilterSettings,
  ImageAtmosphereType,
} from '../types/video';
import { interpolateKeyframes, applyEasing, colorGradeToCanvasFilter, computeKenBurnsCoverScale } from '../utils/timelineMath';
import { systemGovernor } from '../core/systemGovernor';

const MAX_IMAGE_CACHE_ENTRIES = 24;
let grainTileCanvas: HTMLCanvasElement | null = null;

function getGrainTileCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (grainTileCanvas) return grainTileCanvas;
  const tile = document.createElement('canvas');
  tile.width = 128;
  tile.height = 128;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  const rand = seededRandom(9001);
  for (let i = 0; i < 420; i++) {
    const gx = Math.floor(rand() * 128);
    const gy = Math.floor(rand() * 128);
    const alpha = 0.08 + rand() * 0.16;
    tctx.fillStyle = rand() > 0.3 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    tctx.fillRect(gx, gy, rand() > 0.7 ? 2 : 1, 1);
  }
  grainTileCanvas = tile;
  return tile;
}

/**
 * Keep image cache strictly bounded to prevent RAM buildup and browser reloads.
 */
function touchAndPruneImageCache(cache: Map<string, HTMLImageElement>, key: string, img: HTMLImageElement) {
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, img);
  while (cache.size > MAX_IMAGE_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldImg = cache.get(oldestKey);
    if (oldImg) {
      oldImg.onload = null;
      oldImg.onerror = null;
    }
    cache.delete(oldestKey);
  }
}

/**
 * Procedural pseudo-random helper seeded by clip and frame for deterministic rendering
 */
function seededRandom(seed: number): () => number {
  let s = Math.abs(Math.sin(seed || 1) * 10000) % 233280;
  return () => {
    s = Math.abs(s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

/**
 * Main function to render a single video clip's visual content onto the canvas
 */
export function renderClipFrame(
  ctx: CanvasRenderingContext2D,
  clip: VideoClip,
  clipLocalTime: number,
  width: number,
  height: number,
  imageElementCache: Map<string, HTMLImageElement>,
  onImageLoad?: () => void
): void {
  ctx.save();

  // Speed-adjusted time
  const effectiveTime = clipLocalTime * (clip.speed || 1);

  // Apply keyframed or base transform
  const transform = interpolateKeyframes(clip.keyframes, clipLocalTime, clip.transform);

  // Ken Burns dynamic zoom & pan if enabled
  let kenScale = 1;
  let kenPanX = 0;
  let kenPanY = 0;
  if (clip.kenBurns?.enabled && clip.duration > 0) {
    const progress = Math.min(1, Math.max(0, clipLocalTime / clip.duration));
    const eased = applyEasing(progress, 'easeInOut');
    const rawKenScale = clip.kenBurns.startScale + (clip.kenBurns.endScale - clip.kenBurns.startScale) * eased;
    const rawPanX = clip.kenBurns.startPanX + (clip.kenBurns.endPanX - clip.kenBurns.startPanX) * eased;
    const rawPanY = clip.kenBurns.startPanY + (clip.kenBurns.endPanY - clip.kenBurns.startPanY) * eased;
    kenScale = computeKenBurnsCoverScale(rawKenScale, rawPanX, rawPanY, 0.2);
    kenPanX = rawPanX * (width * 0.2);
    kenPanY = rawPanY * (height * 0.2);
  }

  // Composite setup
  ctx.globalAlpha = Math.max(0, Math.min(1, transform.opacity));
  ctx.globalCompositeOperation = clip.blendMode || 'source-over';

  // Apply transformations centered on canvas
  ctx.translate(width / 2 + (transform.x / 100) * width + kenPanX, height / 2 + (transform.y / 100) * height + kenPanY);
  ctx.rotate((transform.rotation * Math.PI) / 180);
  ctx.scale(transform.scale * kenScale, transform.scale * kenScale);
  ctx.translate(-width / 2, -height / 2);

  // Color grading & filters
  ctx.filter = colorGradeToCanvasFilter(clip.colorGrade, clip.filterSettings);

  // If user provided custom image/video asset
  if (clip.customImageData) {
    let img = imageElementCache.get(clip.customImageData);
    if (!img) {
      img = new Image();
      const cacheKey = clip.customImageData;
      if (onImageLoad) {
        img.onload = () => onImageLoad();
      }
      img.onerror = () => {
        imageElementCache.delete(cacheKey);
      };
      img.src = cacheKey;
      touchAndPruneImageCache(imageElementCache, cacheKey, img);
    } else {
      // Refresh LRU recency
      touchAndPruneImageCache(imageElementCache, clip.customImageData, img);
    }

    if (img.complete && img.naturalWidth > 0) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (clip.chromaKey?.enabled) {
        renderChromaKeyedImage(ctx, img, clip.customImageData, width, height, clip.chromaKey);
      } else {
        // Fit cover
        drawImageCover(ctx, img, width, height);
      }
    } else {
      // Fallback procedural while loading
      renderGenerator(ctx, clip.generatorType, clip.style, effectiveTime, width, height, clip.seed);
    }
  } else {
    // Procedural AI visual generation
    renderGenerator(ctx, clip.generatorType, clip.style, effectiveTime, width, height, clip.seed);
  }

  ctx.restore();

  // Animated atmosphere layer (brings still AI-generated keyframe artwork to life)
  if (clip.imageAtmosphere && clip.imageAtmosphere !== 'none') {
    const intensity = Math.max(0.1, Math.min(1, clip.imageAtmosphereIntensity ?? 0.65));
    renderImageAtmosphere(ctx, clip.imageAtmosphere, intensity, effectiveTime, width, height, clip.seed);
  }

  // Apply post-clip filters like Vignette & Film grain directly
  if (clip.filterSettings.vignette > 0) {
    renderVignette(ctx, width, height, clip.filterSettings.vignette);
  }
  if (clip.filterSettings.filmGrain > 0) {
    renderFilmGrain(ctx, width, height, clip.filterSettings.filmGrain, effectiveTime);
  }
}

/**
 * Lightweight deterministic animated atmosphere composited over custom AI images
 */
function renderImageAtmosphere(
  ctx: CanvasRenderingContext2D,
  type: ImageAtmosphereType,
  intensity: number,
  time: number,
  width: number,
  height: number,
  seed: number
): void {
  const rand = seededRandom(seed + 137);
  ctx.save();

  if (type === 'divine_rays') {
    const cx = width * 0.5;
    const cy = height * 0.42;
    const maxR = Math.hypot(width, height) * 0.65;
    const rayCount = 10;
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < rayCount; i++) {
      const baseAngle = (i / rayCount) * Math.PI * 2 + time * 0.08;
      const spread = 0.07 + (i % 3) * 0.025;
      const grad = ctx.createRadialGradient(cx, cy, maxR * 0.04, cx, cy, maxR);
      grad.addColorStop(0, `rgba(255, 224, 140, ${0.22 * intensity})`);
      grad.addColorStop(0.55, `rgba(255, 195, 95, ${0.09 * intensity})`);
      grad.addColorStop(1, 'rgba(255, 195, 95, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, maxR, baseAngle - spread, baseAngle + spread);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (type === 'rain') {
    const drops = Math.round(55 + intensity * 65);
    ctx.strokeStyle = `rgba(195, 225, 255, ${0.32 * intensity})`;
    ctx.lineWidth = Math.max(1, width * 0.0014);
    ctx.beginPath();
    for (let i = 0; i < drops; i++) {
      const speed = 520 + rand() * 380;
      const rx = ((rand() * width * 1.2 - time * speed * 0.25) % (width * 1.2) + width * 1.2) % (width * 1.2) - width * 0.1;
      const ry = ((rand() * height + time * speed) % (height + 80)) - 40;
      const len = 18 + rand() * 26;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - len * 0.26, ry + len);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (type === 'sakura') {
    const count = Math.round(18 + intensity * 26);
    for (let i = 0; i < count; i++) {
      const vx = 42 + rand() * 48;
      const vy = 32 + rand() * 36;
      const phase = rand() * Math.PI * 2;
      const px = ((rand() * width + time * vx + Math.sin(time * 1.8 + phase) * 24) % (width + 40)) - 20;
      const py = ((rand() * height + time * vy) % (height + 40)) - 20;
      const size = (4 + rand() * 5) * (width / 960);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(time * 1.6 + phase);
      ctx.fillStyle = `rgba(255, 182, 208, ${0.78 * intensity})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, size * 1.2, size * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  // fireflies | embers | dust_motes
  const count = type === 'embers' ? Math.round(28 + intensity * 42) : Math.round(20 + intensity * 30);
  ctx.globalCompositeOperation = type === 'dust_motes' ? 'source-over' : 'screen';
  for (let i = 0; i < count; i++) {
    const seedX = rand();
    const seedY = rand();
    const sizeBase = rand();
    const phase = rand() * Math.PI * 2;

    let px: number;
    let py: number;
    let radius: number;
    let alpha: number;
    let color: string;

    if (type === 'embers') {
      const rise = 65 + sizeBase * 120;
      px = ((seedX * width + Math.sin(time * 2.1 + phase) * 28) % width + width) % width;
      py = ((seedY * height - time * rise) % height + height) % height;
      radius = (1.6 + sizeBase * 3.0) * (width / 960);
      alpha = (0.45 + 0.55 * Math.abs(Math.sin(time * 4 + phase))) * intensity;
      color = sizeBase > 0.5 ? `rgba(255, 198, 86, ${alpha})` : `rgba(255, 108, 42, ${alpha})`;
    } else if (type === 'fireflies') {
      px = ((seedX * width + Math.sin(time * 0.7 + phase) * 42) % width + width) % width;
      py = ((seedY * height + Math.cos(time * 0.6 + phase * 1.2) * 32) % height + height) % height;
      radius = (2.2 + sizeBase * 3.8) * (width / 960);
      const pulse = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(time * 2.4 + phase));
      alpha = pulse * intensity * 0.85;
      color = `rgba(255, 232, 138, ${alpha})`;
    } else {
      // dust_motes
      px = ((seedX * width + time * (8 + sizeBase * 14)) % width + width) % width;
      py = ((seedY * height + Math.sin(time * 0.5 + phase) * 18) % height + height) % height;
      radius = (1.3 + sizeBase * 2.4) * (width / 960);
      alpha = (0.18 + 0.26 * sizeBase) * intensity;
      color = `rgba(240, 244, 255, ${alpha})`;
    }

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(0.8, radius), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Render chroma keyed image with bounded LRU result cache (avoids scanning millions of pixels per frame).
 */
function renderChromaKeyedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  sourceKey: string,
  width: number,
  height: number,
  chroma: ChromaKeySettings
) {
  const keySig = `${sourceKey.length}:${sourceKey.slice(-24)}:${width}x${height}:${chroma.color}:${chroma.tolerance}:${chroma.smoothness}`;
  const cached = systemGovernor.chromaCache.get(keySig);
  if (cached) {
    ctx.drawImage(cached, 0, 0);
    return;
  }

  const offCanvas = document.createElement('canvas');
  offCanvas.width = width;
  offCanvas.height = height;
  const offCtx = offCanvas.getContext('2d');
  if (!offCtx) return;

  drawImageCover(offCtx, img, width, height);
  const imgData = offCtx.getImageData(0, 0, width, height);
  const data = imgData.data;

  // Parse target key hex color (e.g. #00ff00)
  const hex = chroma.color.replace('#', '');
  const kr = parseInt(hex.substring(0, 2), 16) || 0;
  const kg = parseInt(hex.substring(2, 4), 16) || 255;
  const kb = parseInt(hex.substring(4, 6), 16) || 0;

  const tolerance = (chroma.tolerance || 0.15) * 441.67; // max distance in RGB space is sqrt(255^2*3) = 441.67
  const smoothness = Math.max(0.001, chroma.smoothness || 0.05) * 441.67;
  const tolSq = tolerance * tolerance;
  const maxDist = tolerance + smoothness;
  const maxDistSq = maxDist * maxDist;

  for (let i = 0; i < data.length; i += 4) {
    const dr = data[i] - kr;
    const dg = data[i + 1] - kg;
    const db = data[i + 2] - kb;
    const distSq = dr * dr + dg * dg + db * db;

    if (distSq < tolSq) {
      data[i + 3] = 0;
    } else if (distSq < maxDistSq) {
      const dist = Math.sqrt(distSq);
      const alphaFactor = (dist - tolerance) / smoothness;
      data[i + 3] = Math.round(data[i + 3] * alphaFactor);
    }
  }

  offCtx.putImageData(imgData, 0, 0);
  systemGovernor.chromaCache.set(keySig, offCanvas, width * height * 4);
  ctx.drawImage(offCanvas, 0, 0);
}

/**
 * Cover draw image centered
 */
function drawImageCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number) {
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const canvasRatio = w / h;
  let sw, sh, sx, sy;

  if (imgRatio > canvasRatio) {
    sh = img.naturalHeight;
    sw = img.naturalHeight * canvasRatio;
    sx = (img.naturalWidth - sw) / 2;
    sy = 0;
  } else {
    sw = img.naturalWidth;
    sh = img.naturalWidth / canvasRatio;
    sx = 0;
    sy = (img.naturalHeight - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
}

/**
 * Dispatcher for various procedural generators (Realistic + Stylized Animations)
 */
function renderGenerator(
  ctx: CanvasRenderingContext2D,
  genType: string,
  style: string,
  time: number,
  w: number,
  h: number,
  seed: number
) {
  switch (genType) {
    case 'cyber_city':
      renderCyberCity(ctx, time, w, h, seed, style);
      break;
    case 'landscape_3d':
      render3DLandscape(ctx, time, w, h, seed, style);
      break;
    case 'anime_action':
      renderAnimeAction(ctx, time, w, h, seed, style);
      break;
    case 'sakuga_water_slash':
      renderSakugaWaterSlash(ctx, time, w, h, seed);
      break;
    case 'sakuga_flame_arc':
      renderSakugaFlameArc(ctx, time, w, h, seed);
      break;
    case 'sakuga_thunder_flash':
      renderSakugaThunderFlash(ctx, time, w, h, seed);
      break;
    case 'sakuga_mist_veil':
      renderSakugaMistVeil(ctx, time, w, h, seed);
      break;
    case 'anime_krishna_vrindavan':
      renderKrishnaVrindavan(ctx, time, w, h, seed);
      break;
    case 'anime_krishna_chakra':
      renderKrishnaChakra(ctx, time, w, h, seed);
      break;
    case 'anime_krishna_vishwaroopa':
      renderKrishnaVishwaroopa(ctx, time, w, h, seed);
      break;
    case 'ocean_sunset':
      renderOceanSunset(ctx, time, w, h, seed, style);
      break;
    case 'space_nebula':
      renderSpaceNebula(ctx, time, w, h, seed, style);
      break;
    case 'claymation_creature':
      renderClaymation(ctx, time, w, h, seed, style);
      break;
    case 'origami_unfold':
      renderOrigami(ctx, time, w, h, seed, style);
      break;
    case 'pixel_retro':
      renderPixelRetro(ctx, time, w, h, seed, style);
      break;
    case 'typography_burst':
      renderTypographyBurst(ctx, time, w, h, seed, style);
      break;
    case 'particle_vortex':
      renderParticleVortex(ctx, time, w, h, seed, style);
      break;
    case 'procedural_fluid':
    default:
      renderProceduralFluid(ctx, time, w, h, seed, style);
      break;
  }
}

// -------------------------------------------------------------
// 1. Cyber City Generator (Cyberpunk Neon, Perspective Grid, Holograms)
// -------------------------------------------------------------
function renderCyberCity(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number, style: string) {
  // Sky gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#05021a');
  grad.addColorStop(0.5, '#190a3a');
  grad.addColorStop(0.7, '#49124e');
  grad.addColorStop(1, '#ff2a85');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Distant glowing digital sun
  const sunX = w * 0.5;
  const sunY = h * 0.45;
  const sunRadius = Math.min(w, h) * 0.22;
  const sunGrad = ctx.createRadialGradient(sunX, sunY, sunRadius * 0.1, sunX, sunY, sunRadius);
  sunGrad.addColorStop(0, '#fffb7d');
  sunGrad.addColorStop(0.6, '#ff007f');
  sunGrad.addColorStop(1, 'transparent');
  ctx.fillStyle = sunGrad;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunRadius, 0, Math.PI * 2);
  ctx.fill();

  // Horizontal blind cutouts in sun
  ctx.fillStyle = '#05021a';
  for (let i = 0; i < 7; i++) {
    const barY = sunY + (i / 7) * sunRadius;
    const barH = 2 + i * 1.5;
    ctx.fillRect(sunX - sunRadius, barY, sunRadius * 2, barH);
  }

  // Skyline Buildings (multi-layered with parallax)
  const rand = seededRandom(seed);
  const horizon = h * 0.65;
  const layers = [
    { count: 18, color: '#0c0728', maxH: h * 0.35, speed: 0.1 },
    { count: 12, color: '#180e3d', maxH: h * 0.45, speed: 0.25 },
    { count: 8, color: '#09041b', maxH: h * 0.55, speed: 0.5 },
  ];

  layers.forEach((layer) => {
    ctx.fillStyle = layer.color;
    const bWidth = w / layer.count;
    for (let i = 0; i < layer.count + 2; i++) {
      const bh = (rand() * 0.7 + 0.3) * layer.maxH;
      const bx = ((i * bWidth - (t * 40 * layer.speed)) % (w + bWidth * 2)) - bWidth;
      ctx.fillRect(bx, horizon - bh, bWidth * 0.9, bh);

      // Lit neon windows
      ctx.fillStyle = rand() > 0.4 ? '#00fff7' : '#ff007f';
      for (let wy = horizon - bh + 10; wy < horizon - 10; wy += 15) {
        if (rand() > 0.5) {
          ctx.fillRect(bx + bWidth * 0.2, wy, bWidth * 0.2, 5);
        }
        if (rand() > 0.5) {
          ctx.fillRect(bx + bWidth * 0.5, wy, bWidth * 0.2, 5);
        }
      }
      ctx.fillStyle = layer.color;
    }
  });

  // Perspective 3D Neon Grid Floor
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, horizon, w, h - horizon);
  ctx.clip();

  // Grid background
  const gridGrad = ctx.createLinearGradient(0, horizon, 0, h);
  gridGrad.addColorStop(0, '#100326');
  gridGrad.addColorStop(1, '#2c044a');
  ctx.fillStyle = gridGrad;
  ctx.fillRect(0, horizon, w, h - horizon);

  // Vanishing point lines
  ctx.strokeStyle = '#00fff7';
  ctx.lineWidth = 1.5;
  const vpX = w * 0.5;
  const vpY = horizon;
  const numLines = 28;
  for (let i = -numLines; i <= numLines; i++) {
    const xBottom = vpX + i * (w / 14);
    ctx.beginPath();
    ctx.moveTo(vpX, vpY);
    ctx.lineTo(xBottom, h);
    ctx.stroke();
  }

  // Moving horizontal grid lines (hyper-drive speed)
  const gridOffset = (t * 2.5) % 1;
  for (let i = 0; i < 18; i++) {
    const rawProgress = (i + gridOffset) / 18;
    const yCurve = horizon + Math.pow(rawProgress, 2.2) * (h - horizon);
    ctx.strokeStyle = `rgba(255, 0, 127, ${rawProgress * 0.9})`;
    ctx.lineWidth = 1 + rawProgress * 2;
    ctx.beginPath();
    ctx.moveTo(0, yCurve);
    ctx.lineTo(w, yCurve);
    ctx.stroke();
  }
  ctx.restore();
}

// -------------------------------------------------------------
// 2. 3D Procedural Mountain Landscape (Photoreal cinematic drone flyover)
// -------------------------------------------------------------
function render3DLandscape(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number, style: string) {
  // Atmospheric Sky
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.7);
  skyGrad.addColorStop(0, '#142036');
  skyGrad.addColorStop(0.4, '#395175');
  skyGrad.addColorStop(0.7, '#d38b69');
  skyGrad.addColorStop(1, '#ffc78e');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft morning sun
  const sunX = w * 0.65;
  const sunY = h * 0.35;
  const sunGrad = ctx.createRadialGradient(sunX, sunY, 5, sunX, sunY, Math.min(w, h) * 0.35);
  sunGrad.addColorStop(0, 'rgba(255, 250, 230, 0.9)');
  sunGrad.addColorStop(0.3, 'rgba(255, 200, 120, 0.4)');
  sunGrad.addColorStop(1, 'rgba(255, 180, 100, 0)');
  ctx.fillStyle = sunGrad;
  ctx.beginPath();
  ctx.arc(sunX, sunY, Math.min(w, h) * 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Multi-layered Mountain Ridges with realistic mist
  const mountainLayers = [
    { baseY: h * 0.52, amp: h * 0.15, freq: 0.003, color: '#445672', mist: 0.5, speed: 0.08 },
    { baseY: h * 0.62, amp: h * 0.18, freq: 0.005, color: '#27384a', mist: 0.35, speed: 0.18 },
    { baseY: h * 0.74, amp: h * 0.22, freq: 0.007, color: '#16222f', mist: 0.2, speed: 0.35 },
    { baseY: h * 0.88, amp: h * 0.26, freq: 0.011, color: '#0a1017', mist: 0.05, speed: 0.65 },
  ];

  mountainLayers.forEach((m, idx) => {
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, m.baseY);

    const xOffset = t * 60 * m.speed + seed * 20;
    for (let x = 0; x <= w; x += 6) {
      const nx = x + xOffset;
      const elevation =
        Math.sin(nx * m.freq) * m.amp +
        Math.cos(nx * m.freq * 2.3) * (m.amp * 0.45) +
        Math.sin(nx * m.freq * 5.1) * (m.amp * 0.15);
      ctx.lineTo(x, m.baseY - elevation);
    }
    ctx.lineTo(w, h);
    ctx.closePath();

    ctx.fillStyle = m.color;
    ctx.fill();

    // Mist band at the foot of ridge
    const mistGrad = ctx.createLinearGradient(0, m.baseY - m.amp * 0.2, 0, m.baseY + m.amp);
    mistGrad.addColorStop(0, `rgba(255, 220, 190, ${m.mist * 0.6})`);
    mistGrad.addColorStop(1, 'rgba(255, 220, 190, 0)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, m.baseY - m.amp * 0.2, w, m.amp * 1.2);
  });

  // Pine tree silhouettes in foreground
  ctx.fillStyle = '#05090e';
  const treeSeed = seededRandom(seed + 88);
  for (let tx = 0; tx < w; tx += 18) {
    const th = 40 + treeSeed() * 50;
    const ty = h - 20 + treeSeed() * 20;
    ctx.beginPath();
    ctx.moveTo(tx, ty - th);
    ctx.lineTo(tx - 10, ty);
    ctx.lineTo(tx + 10, ty);
    ctx.closePath();
    ctx.fill();
  }
}

// -------------------------------------------------------------
// 3. Anime / Manga Action Burst (Speed lines, cherry blossoms, kinetic energy)
// -------------------------------------------------------------
function renderAnimeAction(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number, style: string) {
  // Vibrant anime background
  const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, 20, w * 0.5, h * 0.5, Math.max(w, h));
  bgGrad.addColorStop(0, '#ffe8ef');
  bgGrad.addColorStop(0.5, '#ff8fb1');
  bgGrad.addColorStop(1, '#561944');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Dynamic anime radial speed lines
  const cx = w * 0.5;
  const cy = h * 0.5;
  const numLines = 64;
  ctx.save();
  ctx.translate(cx, cy);

  for (let i = 0; i < numLines; i++) {
    const angle = (i / numLines) * Math.PI * 2 + (t * 0.2);
    const length = Math.max(w, h) * 0.9;
    const innerDist = (Math.sin(i * 3 + t * 8) * 0.2 + 0.35) * Math.min(w, h);
    const lineW = (Math.sin(i * 7 + t * 5) * 0.5 + 0.5) * 6 + 1;

    ctx.save();
    ctx.rotate(angle);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.85)' : 'rgba(255, 75, 140, 0.75)';
    ctx.beginPath();
    ctx.moveTo(-lineW, innerDist);
    ctx.lineTo(lineW, innerDist);
    ctx.lineTo(0, length);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Floating Sakura cherry blossom petals with 3D tumble
  const rand = seededRandom(seed);
  for (let p = 0; p < 45; p++) {
    const px = (rand() * w + t * 90 * (rand() + 0.5)) % (w + 60) - 30;
    const py = (rand() * h + t * 140 * (rand() + 0.3)) % (h + 60) - 30;
    const pRot = t * 3 + p;
    const pSize = 10 + rand() * 14;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(pRot);
    ctx.scale(Math.cos(pRot * 1.5), 1); // 3D tumble flip

    ctx.fillStyle = '#ffb3c9';
    ctx.beginPath();
    ctx.ellipse(0, 0, pSize, pSize * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ff759f';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  // Anime dramatic vignette frame corners
  ctx.fillStyle = 'rgba(20, 5, 25, 0.4)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w * 0.25, 0);
  ctx.lineTo(0, h * 0.25);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(w, h);
  ctx.lineTo(w * 0.75, h);
  ctx.lineTo(w, h * 0.75);
  ctx.fill();
}

// -------------------------------------------------------------
// 3a. Sakuga Artist System (Cel-Shaded Elemental Sword-Art VFX)
// -------------------------------------------------------------

/** Shared parallax night forest + bamboo silhouette helper */
function drawSakugaBambooForest(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  seed: number,
  tint: string,
  scrollSpeed: number = 22
) {
  const rand = seededRandom(seed + 511);
  ctx.save();
  ctx.fillStyle = tint;
  const count = 18;
  const wrap = w + 120;
  for (let i = 0; i < count; i++) {
    const base = rand() * wrap;
    const x = ((base - t * scrollSpeed * (0.6 + (i % 3) * 0.35)) % wrap + wrap) % wrap - 60;
    const stalkW = 6 + rand() * 14;
    const lean = (rand() - 0.5) * 32;
    ctx.beginPath();
    ctx.moveTo(x - stalkW / 2, h);
    ctx.lineTo(x - stalkW * 0.35 + lean, 0);
    ctx.lineTo(x + stalkW * 0.35 + lean, 0);
    ctx.lineTo(x + stalkW / 2, h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Shared anime theatrical letterbox + subtle crisp ink border */
function drawSakugaLetterbox(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const barH = Math.round(h * 0.068);
  ctx.fillStyle = '#03040a';
  ctx.fillRect(0, 0, w, barH);
  ctx.fillRect(0, h - barH, w, barH);
}

/** High-contrast 2-frame sakuga monochrome impact flash */
function drawSakugaImpactFlash(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cx: number,
  cy: number,
  accentHex: string,
  t: number
) {
  ctx.save();
  ctx.fillStyle = '#04060d';
  ctx.fillRect(0, 0, w, h);

  const rays = 36;
  const outer = Math.max(w, h) * 0.95;
  ctx.translate(cx, cy);
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + t * 1.4;
    const spread = (i % 2 === 0 ? 0.048 : 0.022);
    ctx.fillStyle = i % 3 === 0 ? accentHex : '#ffffff';
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (Math.min(w, h) * 0.08), Math.sin(a) * (Math.min(w, h) * 0.08));
    ctx.lineTo(Math.cos(a - spread) * outer, Math.sin(a - spread) * outer);
    ctx.lineTo(Math.cos(a + spread) * outer, Math.sin(a + spread) * outer);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Stylized dark swordsman silhouette with billowing haori cloak and glowing blade */
function drawSakugaWarriorSilhouette(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: number,
  rimColor: string,
  bladeAngle: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Flowing cloak tail
  const billow = Math.sin(t * 9) * 16;
  ctx.fillStyle = '#050710';
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-14, -48);
  ctx.quadraticCurveTo(-55, -25 + billow * 0.5, -108, 12 + billow);
  ctx.lineTo(-76, 38 + billow * 0.8);
  ctx.quadraticCurveTo(-30, 18, 12, 34);
  ctx.lineTo(24, -46);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Head & scarf
  ctx.beginPath();
  ctx.arc(0, -68, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Katana blade with bright specular core
  ctx.save();
  ctx.translate(10, -34);
  ctx.rotate(bladeAngle);
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-12, 0);
  ctx.lineTo(132, 0);
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-6, 0);
  ctx.lineTo(130, 0);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/** 1. Tidal Wave Slash (Ukiyo-e cel-shaded water breathing VFX) */
function renderSakugaWaterSlash(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number) {
  const minDim = Math.min(w, h);
  const cx = w * 0.5;
  const cy = h * 0.52;

  // Brief impact cut every 2.2s
  const cycle = t % 2.2;
  if (cycle < 0.085) {
    drawSakugaImpactFlash(ctx, w, h, cx, cy, '#38bdf8', t);
    drawSakugaLetterbox(ctx, w, h);
    return;
  }

  // Deep midnight moonlit indigo sky
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#020617');
  sky.addColorStop(0.45, '#0b1d45');
  sky.addColorStop(1, '#082f49');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Full moon halo
  const moonX = w * 0.72;
  const moonY = h * 0.28;
  const moonR = minDim * 0.14;
  const halo = ctx.createRadialGradient(moonX, moonY, moonR * 0.2, moonX, moonY, moonR * 2.5);
  halo.addColorStop(0, 'rgba(224,242,254,0.92)');
  halo.addColorStop(0.35, 'rgba(56,189,248,0.28)');
  halo.addColorStop(1, 'rgba(2,6,23,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR * 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
  ctx.fill();

  drawSakugaBambooForest(ctx, w, h, t, seed, 'rgba(3, 10, 26, 0.75)', 42);

  // Layered Ukiyo-e Water Slash Arc Ribbons (ink outline -> cobalt -> cyan -> foam crest)
  const sweep = t * 2.6;
  const arcRadius = minDim * 0.34;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.22 + Math.sin(t * 1.4) * 0.08);
  ctx.lineCap = 'round';

  const layers: Array<{ width: number; color: string; rOff: number; span: number }> = [
    { width: minDim * 0.13, color: '#040914', rOff: 0, span: 2.35 },
    { width: minDim * 0.105, color: '#1e3a8a', rOff: 2, span: 2.25 },
    { width: minDim * 0.068, color: '#0284c7', rOff: 6, span: 2.1 },
    { width: minDim * 0.038, color: '#38bdf8', rOff: 12, span: 1.95 },
    { width: minDim * 0.015, color: '#f0f9ff', rOff: 18, span: 1.78 },
  ];

  layers.forEach((l, idx) => {
    ctx.strokeStyle = l.color;
    ctx.lineWidth = l.width;
    ctx.beginPath();
    ctx.arc(0, 0, arcRadius + l.rOff, sweep + idx * 0.03, sweep + l.span + idx * 0.03);
    ctx.stroke();
  });

  // Stylized ukiyo-e wave foam curls around arc tip
  const rand = seededRandom(seed + 7);
  for (let i = 0; i < 20; i++) {
    const a = sweep + (i / 20) * 2.2;
    const r = arcRadius + (rand() - 0.35) * minDim * 0.14;
    const sx = Math.cos(a) * r;
    const sy = Math.sin(a) * r;
    const dropR = 3 + rand() * (minDim * 0.018);
    ctx.fillStyle = i % 3 === 0 ? '#ffffff' : '#bae6fd';
    ctx.strokeStyle = '#040914';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(sx, sy, dropR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // Dynamic swordsman silhouette inside slash vortex
  drawSakugaWarriorSilhouette(ctx, cx - minDim * 0.1, cy + minDim * 0.08, minDim / 560, t, '#38bdf8', -0.45 + Math.sin(t * 6) * 0.25);

  // Diagonal anime rain streaks
  ctx.strokeStyle = 'rgba(186,230,253,0.34)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  const rainRand = seededRandom(seed + 29);
  for (let i = 0; i < 55; i++) {
    const spd = 620 + rainRand() * 340;
    const rx = ((rainRand() * w * 1.3 - t * spd * 0.28) % (w * 1.3) + w * 1.3) % (w * 1.3) - w * 0.15;
    const ry = ((rainRand() * h + t * spd) % (h + 90)) - 45;
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 12, ry + 34);
  }
  ctx.stroke();

  drawSakugaLetterbox(ctx, w, h);
}

/** 2. Blazing Sun Arc (Solar fire dragon ribbons & ember clash VFX) */
function renderSakugaFlameArc(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number) {
  const minDim = Math.min(w, h);
  const cx = w * 0.5;
  const cy = h * 0.52;

  const cycle = t % 1.8;
  if (cycle < 0.08) {
    drawSakugaImpactFlash(ctx, w, h, cx, cy, '#f97316', t);
    drawSakugaLetterbox(ctx, w, h);
    return;
  }

  // Deep volcanic crimson-obsidian night sky
  const bg = ctx.createRadialGradient(cx, cy, minDim * 0.08, cx, cy, Math.max(w, h) * 0.78);
  bg.addColorStop(0, '#9a3412');
  bg.addColorStop(0.35, '#450a0a');
  bg.addColorStop(0.75, '#140507');
  bg.addColorStop(1, '#050205');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Heat aura glow
  const glow = ctx.createRadialGradient(cx, cy, minDim * 0.05, cx, cy, minDim * 0.52);
  glow.addColorStop(0, 'rgba(254, 240, 138, 0.6)');
  glow.addColorStop(0.42, 'rgba(249, 115, 22, 0.35)');
  glow.addColorStop(1, 'rgba(220, 38, 38, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, minDim * 0.52, 0, Math.PI * 2);
  ctx.fill();

  // Radial sakuga heat speedlines
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2 + t * 0.35;
    const inner = minDim * (0.3 + 0.09 * Math.sin(t * 10 + i));
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(254, 215, 170, 0.32)' : 'rgba(239, 68, 68, 0.25)';
    ctx.beginPath();
    ctx.moveTo(-2.5, inner);
    ctx.lineTo(2.5, inner);
    ctx.lineTo(0, Math.max(w, h) * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Swirling multi-pass Solar Flame Slash Ring
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  const baseR = minDim * 0.31;
  const spin = t * 3.1;
  const flamePasses = [
    { width: minDim * 0.145, color: '#1a0505', amp: 14, span: 2.6 },
    { width: minDim * 0.112, color: '#b91c1c', amp: 12, span: 2.45 },
    { width: minDim * 0.075, color: '#f97316', amp: 9, span: 2.25 },
    { width: minDim * 0.04, color: '#facc15', amp: 6, span: 2.0 },
    { width: minDim * 0.017, color: '#fef9c3', amp: 3, span: 1.75 },
  ];

  flamePasses.forEach((fp) => {
    ctx.strokeStyle = fp.color;
    ctx.lineWidth = fp.width;
    ctx.beginPath();
    const steps = 28;
    for (let s = 0; s <= steps; s++) {
      const f = s / steps;
      const a = spin + f * fp.span;
      const wobble = Math.sin(f * 12 - t * 14) * fp.amp;
      const rx = Math.cos(a) * (baseR + wobble);
      const ry = Math.sin(a) * (baseR + wobble);
      if (s === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.stroke();
  });
  ctx.restore();

  drawSakugaWarriorSilhouette(ctx, cx - minDim * 0.08, cy + minDim * 0.09, minDim / 550, t, '#fb923c', -0.2 + Math.sin(t * 7) * 0.3);

  // Rising incandescent embers
  const rand = seededRandom(seed + 101);
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 48; i++) {
    const px = ((rand() * w + Math.sin(t * 3 + i) * 32) % w + w) % w;
    const py = ((rand() * h - t * (120 + rand() * 160)) % h + h) % h;
    const er = 1.5 + rand() * 3.8;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(254,240,138,0.85)' : 'rgba(249,115,22,0.85)';
    ctx.beginPath();
    ctx.arc(px, py, er, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  drawSakugaLetterbox(ctx, w, h);
}

/** 3. Thunder Flash Strike (Electric gold lightning dash & smear frames) */
function renderSakugaThunderFlash(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number) {
  const minDim = Math.min(w, h);
  const cx = w * 0.5;
  const cy = h * 0.5;

  const cycle = t % 1.4;
  if (cycle < 0.09) {
    drawSakugaImpactFlash(ctx, w, h, cx, cy, '#facc15', t);
    drawSakugaLetterbox(ctx, w, h);
    return;
  }

  // Storm indigo sky
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#02040f');
  sky.addColorStop(0.55, '#0c1638');
  sky.addColorStop(1, '#1e293b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Horizontal high-velocity speed smear streaks
  const speedRand = seededRandom(Math.floor(t * 18) + seed);
  for (let i = 0; i < 34; i++) {
    const sy = speedRand() * h;
    const sl = minDim * (0.25 + speedRand() * 0.75);
    const sx = speedRand() * w - sl * 0.5;
    ctx.fillStyle = i % 4 === 0 ? 'rgba(250,204,21,0.5)' : 'rgba(56,189,248,0.22)';
    ctx.fillRect(sx, sy, sl, 1.5 + speedRand() * 3.5);
  }

  // Jagged golden-electric dash lightning bolts across frame
  const boltSeed = Math.floor(t * 14) + seed;
  const randBolt = seededRandom(boltSeed);
  ctx.save();
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'round';
  for (let b = 0; b < 4; b++) {
    const startY = h * (0.24 + b * 0.17);
    const pts: Array<[number, number]> = [[0, startY]];
    const segs = 9;
    for (let s = 1; s <= segs; s++) {
      pts.push([(s / segs) * w, startY + (randBolt() - 0.5) * (minDim * 0.24)]);
    }

    // Outer cyan glow
    ctx.beginPath();
    pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.55)';
    ctx.lineWidth = b === 1 ? 14 : 9;
    ctx.stroke();

    // Mid electric gold
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = b === 1 ? 7 : 4.5;
    ctx.stroke();

    // White-hot core
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = b === 1 ? 3 : 1.8;
    ctx.stroke();
  }
  ctx.restore();

  // Horizontal dash warrior crossing screen
  const dashX = ((t * w * 0.7) % (w + 220)) - 110;
  drawSakugaWarriorSilhouette(ctx, dashX, h * 0.56, minDim / 520, t, '#facc15', -0.05);

  drawSakugaLetterbox(ctx, w, h);
}

/** 4. Wisteria Moon Veil (Volumetric mist, glowing blossoms, torii silhouette) */
function renderSakugaMistVeil(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number) {
  const minDim = Math.min(w, h);
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#070417');
  sky.addColorStop(0.5, '#1e1b4b');
  sky.addColorStop(1, '#312e81');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Luminous pale lavender moon
  const moonX = w * 0.5;
  const moonY = h * 0.3;
  const moonR = minDim * 0.16;
  const halo = ctx.createRadialGradient(moonX, moonY, moonR * 0.25, moonX, moonY, moonR * 2.6);
  halo.addColorStop(0, 'rgba(245, 208, 254, 0.95)');
  halo.addColorStop(0.4, 'rgba(167, 139, 250, 0.28)');
  halo.addColorStop(1, 'rgba(30, 27, 75, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR * 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#faf5ff';
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
  ctx.fill();

  drawSakugaBambooForest(ctx, w, h, t, seed, 'rgba(9, 6, 26, 0.65)', 14);

  // Minimal shrine torii silhouette
  const tx = w * 0.5;
  const ty = h * 0.78;
  const ts = minDim / 480;
  ctx.save();
  ctx.translate(tx, ty);
  ctx.scale(ts, ts);
  ctx.fillStyle = '#09061a';
  ctx.strokeStyle = '#c4b5fd';
  ctx.lineWidth = 1.6;
  ctx.fillRect(-76, -110, 14, 150);
  ctx.fillRect(62, -110, 14, 150);
  ctx.fillRect(-108, -118, 216, 18);
  ctx.fillRect(-90, -86, 180, 11);
  ctx.strokeRect(-108, -118, 216, 18);
  ctx.restore();

  // Layered drifting silver-violet volumetric mist banks
  for (let m = 0; m < 4; m++) {
    const my = h * (0.58 + m * 0.11);
    const shift = Math.sin(t * (0.45 + m * 0.15) + m) * 80;
    const mistGrad = ctx.createLinearGradient(0, my - 45, 0, my + 75);
    mistGrad.addColorStop(0, 'rgba(196, 181, 253, 0)');
    mistGrad.addColorStop(0.5, `rgba(221, 214, 254, ${0.14 + m * 0.04})`);
    mistGrad.addColorStop(1, 'rgba(30, 27, 75, 0)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(-90 + shift, my - 45, w + 180, 120);
  }

  // Hanging glowing wisteria garlands at top corners
  const rand = seededRandom(seed + 808);
  for (let g = 0; g < 22; g++) {
    const gx = g < 11 ? (g / 11) * (w * 0.34) : w - ((g - 11) / 11) * (w * 0.34);
    const sway = Math.sin(t * 1.4 + g) * 8;
    const len = minDim * (0.14 + rand() * 0.22);
    for (let b = 0; b < 7; b++) {
      const f = b / 7;
      ctx.fillStyle = b % 2 === 0 ? 'rgba(216, 180, 254, 0.85)' : 'rgba(167, 139, 250, 0.72)';
      ctx.beginPath();
      ctx.arc(gx + sway * f, f * len + 18, Math.max(2, (1 - f * 0.55) * (minDim * 0.016)), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Floating luminous petals
  for (let p = 0; p < 28; p++) {
    const px = ((rand() * w + t * (28 + rand() * 34)) % (w + 40)) - 20;
    const py = ((rand() * h + t * (16 + rand() * 24) + Math.sin(t * 2 + p) * 18) % (h + 40)) - 20;
    ctx.fillStyle = 'rgba(245, 208, 254, 0.8)';
    ctx.beginPath();
    ctx.ellipse(px, py, 5, 2.8, t + p, 0, Math.PI * 2);
    ctx.fill();
  }

  drawSakugaLetterbox(ctx, w, h);
}

// Helper: Draw iridescent Mor Pankh (peacock feather crest)
function drawMorPankh(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, angle: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  // Quill stem
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 68);
  ctx.quadraticCurveTo(-8, 25, 0, -45);
  ctx.stroke();

  // Emerald outer barb aura
  ctx.fillStyle = '#059669';
  ctx.beginPath();
  ctx.ellipse(0, -34, 24, 34, 0, 0, Math.PI * 2);
  ctx.fill();

  // Gold-amber ring
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.ellipse(0, -36, 17, 23, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cobalt sapphire eye
  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.ellipse(0, -37, 11, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  // Deep pupil notch
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(0, -36, 6, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Anime specular star highlight
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-3, -42, 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

// -------------------------------------------------------------
// 3b. Shree Krishna Vrindavan (Moonlit Yamuna, Bansuri Waves, Mor Pankh)
// -------------------------------------------------------------
function renderKrishnaVrindavan(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number) {
  const horizon = h * 0.62;
  const minDim = Math.min(w, h);

  // Deep peacock-indigo moonlit sky
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizon);
  skyGrad.addColorStop(0, '#04091e');
  skyGrad.addColorStop(0.45, '#0c234d');
  skyGrad.addColorStop(0.8, '#134e6f');
  skyGrad.addColorStop(1, '#2dd4bf');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, horizon);

  // Twinkling stars
  const rand = seededRandom(seed + 108);
  for (let i = 0; i < 65; i++) {
    const sx = rand() * w;
    const sy = rand() * horizon * 0.78;
    const twinkle = 0.4 + Math.sin(t * 3 + i) * 0.45;
    ctx.fillStyle = `rgba(254, 243, 199, ${Math.max(0.1, twinkle)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 1 + rand() * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Luminous full moon with divine aura
  const moonX = w * 0.5;
  const moonY = h * 0.30;
  const moonR = minDim * 0.17;
  const moonHalo = ctx.createRadialGradient(moonX, moonY, moonR * 0.3, moonX, moonY, moonR * 2.4);
  moonHalo.addColorStop(0, 'rgba(255, 251, 235, 0.95)');
  moonHalo.addColorStop(0.35, 'rgba(253, 224, 71, 0.35)');
  moonHalo.addColorStop(0.7, 'rgba(45, 212, 191, 0.14)');
  moonHalo.addColorStop(1, 'rgba(12, 35, 77, 0)');
  ctx.fillStyle = moonHalo;
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR * 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
  ctx.fill();

  // Vrindavan Kadamba & sacred grove silhouettes
  ctx.fillStyle = '#07152e';
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  for (let x = 0; x <= w; x += 18) {
    const hill = Math.sin(x * 0.008 + seed) * 28 + Math.cos(x * 0.02) * 14;
    ctx.lineTo(x, horizon - 20 - Math.abs(hill));
  }
  ctx.lineTo(w, horizon);
  ctx.closePath();
  ctx.fill();

  // Yamuna river surface & golden moonlight shimmer
  const riverGrad = ctx.createLinearGradient(0, horizon, 0, h);
  riverGrad.addColorStop(0, '#0f3f5c');
  riverGrad.addColorStop(0.5, '#07213d');
  riverGrad.addColorStop(1, '#020817');
  ctx.fillStyle = riverGrad;
  ctx.fillRect(0, horizon, w, h - horizon);

  for (let r = 0; r < 22; r++) {
    const ry = horizon + (r / 22) * (h - horizon);
    const waveW = (minDim * 0.35) * (0.4 + (r / 22) * 0.8);
    const waveX = moonX + Math.sin(t * 2.5 + r * 0.9) * 16;
    ctx.fillStyle = `rgba(253, 224, 71, ${0.32 - (r / 22) * 0.22})`;
    ctx.fillRect(waveX - waveW / 2, ry, waveW, 2.5);
  }

  // Cel-shaded Shree Krishna anime silhouette with crown & Bansuri flute
  const figX = w * 0.5;
  const figY = horizon + h * 0.04;
  const figScale = minDim / 540;

  ctx.save();
  ctx.translate(figX, figY);
  ctx.scale(figScale, figScale);

  // Subtle divine azure-gold rim glow behind silhouette
  const aura = ctx.createRadialGradient(0, -110, 10, 0, -110, 175);
  aura.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
  aura.addColorStop(0.6, 'rgba(251, 191, 36, 0.2)');
  aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, -110, 175, 0, Math.PI * 2);
  ctx.fill();

  // Flowing golden pitambara sash ribbon animated in breeze
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(14, -75);
  ctx.bezierCurveTo(60, -85 + Math.sin(t * 3) * 12, 95, -45 + Math.cos(t * 2.5) * 14, 130, -65 + Math.sin(t * 4) * 10);
  ctx.stroke();

  // Body & shoulders silhouette (dark sapphire cel tone + golden rim)
  ctx.fillStyle = '#091534';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-42, 40);
  ctx.quadraticCurveTo(-36, -65, -24, -102);
  ctx.lineTo(24, -102);
  ctx.quadraticCurveTo(38, -65, 42, 40);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Head & hair profile
  ctx.beginPath();
  ctx.arc(0, -126, 23, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Crown & Mor Pankh (peacock feather) gently swaying
  drawMorPankh(ctx, 8, -162, 0.68, -0.22 + Math.sin(t * 2) * 0.05);

  // Golden Bansuri flute held diagonally
  ctx.save();
  ctx.translate(10, -112);
  ctx.rotate(0.18);
  const fluteGrad = ctx.createLinearGradient(-55, 0, 80, 0);
  fluteGrad.addColorStop(0, '#f59e0b');
  fluteGrad.addColorStop(0.5, '#fef08a');
  fluteGrad.addColorStop(1, '#d97706');
  ctx.fillStyle = fluteGrad;
  ctx.fillRect(-55, -4, 135, 8);
  ctx.restore();

  ctx.restore();

  // Golden Bansuri musical energy ribbons flowing across screen
  for (let wIdx = 0; wIdx < 3; wIdx++) {
    ctx.strokeStyle = wIdx === 0 ? 'rgba(253, 224, 71, 0.7)' : 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = wIdx === 0 ? 2.5 : 1.5;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 20) {
      const y = h * (0.44 + wIdx * 0.04) + Math.sin(x * 0.012 - t * 3 + wIdx) * (22 + wIdx * 8);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Drifting golden fireflies & lotus lights
  for (let f = 0; f < 28; f++) {
    const fx = (rand() * w + Math.sin(t * 0.9 + f) * 45 + w) % w;
    const fy = h * 0.35 + ((rand() * h * 0.6 - t * 28) % (h * 0.6) + h * 0.6) % (h * 0.6);
    const alpha = 0.35 + 0.55 * Math.sin(t * 4 + f * 1.7);
    ctx.fillStyle = `rgba(254, 240, 138, ${Math.max(0.05, alpha)})`;
    ctx.beginPath();
    ctx.arc(fx, fy, 2 + (f % 3), 0, Math.PI * 2);
    ctx.fill();
  }
}

// -------------------------------------------------------------
// 3c. Kurukshetra & Spinning Sudarshan Chakra (Anime Sakuga Climax)
// -------------------------------------------------------------
function renderKrishnaChakra(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number) {
  const cx = w * 0.5;
  const cy = h * 0.48;
  const minDim = Math.min(w, h);

  // Stormy Kurukshetra indigo-crimson sky
  const stormGrad = ctx.createRadialGradient(cx, cy, minDim * 0.05, cx, cy, Math.max(w, h) * 0.75);
  stormGrad.addColorStop(0, '#7c2d12');
  stormGrad.addColorStop(0.38, '#3b0764');
  stormGrad.addColorStop(0.75, '#0f172a');
  stormGrad.addColorStop(1, '#020617');
  ctx.fillStyle = stormGrad;
  ctx.fillRect(0, 0, w, h);

  // Dynamic anime lightning forks on beat intervals (fast double-stroke cel glow)
  const flashPhase = (t * 2.4) % 1;
  if (flashPhase < 0.35) {
    const fade = 1 - flashPhase * 2.4;
    const boltSeed = Math.floor(t * 2.4) + seed;
    const randBolt = seededRandom(boltSeed);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let b = 0; b < 2; b++) {
      let bx = b === 0 ? w * 0.22 : w * 0.78;
      let by = 0;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      for (let s = 0; s < 6; s++) {
        bx += (randBolt() - 0.5) * 90;
        by += h * 0.14;
        ctx.lineTo(bx, by);
      }
      ctx.strokeStyle = `rgba(56, 189, 248, ${fade * 0.55})`;
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.strokeStyle = `rgba(224, 242, 254, ${fade})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  // High-velocity radial sakuga speed streaks
  ctx.save();
  ctx.translate(cx, cy);
  const streakCount = 54;
  for (let i = 0; i < streakCount; i++) {
    const angle = (i / streakCount) * Math.PI * 2 + t * 0.4;
    const inner = minDim * (0.28 + 0.1 * Math.sin(t * 9 + i));
    const outer = Math.max(w, h) * 0.85;
    ctx.save();
    ctx.rotate(angle);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(251, 191, 36, 0.55)' : 'rgba(248, 113, 113, 0.25)';
    ctx.beginPath();
    ctx.moveTo(-2, inner);
    ctx.lineTo(2, inner);
    ctx.lineTo(0, outer);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Spinning Fiery Sudarshan Chakra
  const chakraR = minDim * 0.27;
  const spin = t * 5.2;

  ctx.save();
  ctx.translate(cx, cy);

  // Outer divine fire halo
  const chakraGlow = ctx.createRadialGradient(0, 0, chakraR * 0.2, 0, 0, chakraR * 1.45);
  chakraGlow.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
  chakraGlow.addColorStop(0.45, 'rgba(245, 158, 11, 0.7)');
  chakraGlow.addColorStop(0.75, 'rgba(220, 38, 38, 0.35)');
  chakraGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = chakraGlow;
  ctx.beginPath();
  ctx.arc(0, 0, chakraR * 1.45, 0, Math.PI * 2);
  ctx.fill();

  // Rotating 24 serrated golden blades
  ctx.save();
  ctx.rotate(spin);
  const teeth = 24;
  ctx.fillStyle = '#fbbf24';
  ctx.strokeStyle = '#fffbeb';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a1 = (i / teeth) * Math.PI * 2;
    const aTip = a1 + (Math.PI / teeth) * 0.75;
    const a2 = ((i + 1) / teeth) * Math.PI * 2;
    const rBase = chakraR * 0.78;
    const rTip = chakraR * 1.06;
    if (i === 0) ctx.moveTo(Math.cos(a1) * rBase, Math.sin(a1) * rBase);
    ctx.lineTo(Math.cos(aTip) * rTip, Math.sin(aTip) * rTip);
    ctx.lineTo(Math.cos(a2) * rBase, Math.sin(a2) * rBase);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner sacred spokes
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, chakraR * 0.62, 0, Math.PI * 2);
  ctx.stroke();

  for (let s = 0; s < 12; s++) {
    const sa = (s / 12) * Math.PI * 2;
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(sa) * chakraR * 0.16, Math.sin(sa) * chakraR * 0.16);
    ctx.lineTo(Math.cos(sa) * chakraR * 0.62, Math.sin(sa) * chakraR * 0.62);
    ctx.stroke();
  }
  ctx.restore();

  // Glowing center solar core
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, chakraR * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Cinematic letterbox bars for sakuga impact
  const barH = h * 0.08;
  ctx.fillStyle = '#02040a';
  ctx.fillRect(0, 0, w, barH);
  ctx.fillRect(0, h - barH, w, barH);
}

// -------------------------------------------------------------
// 3d. Vishwaroopa Cosmic Awakening (Sacred Mandala, Orbiting Worlds, Golden Aura)
// -------------------------------------------------------------
function renderKrishnaVishwaroopa(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number) {
  const cx = w * 0.5;
  const cy = h * 0.5;
  const minDim = Math.min(w, h);

  // Deep cosmic sanctuary gradient
  const bg = ctx.createRadialGradient(cx, cy, minDim * 0.05, cx, cy, Math.max(w, h) * 0.78);
  bg.addColorStop(0, '#fef08a');
  bg.addColorStop(0.18, '#f59e0b');
  bg.addColorStop(0.45, '#312e81');
  bg.addColorStop(0.8, '#090d2c');
  bg.addColorStop(1, '#020410');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Rotating concentric sacred mandala rings
  for (let ring = 0; ring < 4; ring++) {
    const r = minDim * (0.18 + ring * 0.11);
    const dir = ring % 2 === 0 ? 1 : -1;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * dir * (0.28 + ring * 0.08));

    ctx.strokeStyle = ring % 2 === 0 ? 'rgba(254, 240, 138, 0.75)' : 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = ring === 0 ? 3 : 1.8;
    ctx.setLineDash(ring % 2 === 0 ? [14, 8] : [6, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Sacred lotus petals on ring
    const petals = 12 + ring * 4;
    for (let p = 0; p < petals; p++) {
      const a = (p / petals) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = ring % 2 === 0 ? 'rgba(251, 191, 36, 0.25)' : 'rgba(125, 211, 252, 0.2)';
      ctx.beginPath();
      ctx.ellipse(r, 0, 14, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // Radiant golden-blue divine silhouette inside cosmic halo
  ctx.save();
  ctx.translate(cx, cy + minDim * 0.04);
  const s = minDim / 520;
  ctx.scale(s, s);

  // Halo behind head
  ctx.strokeStyle = '#fef9c3';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, -110, 56, 0, Math.PI * 2);
  ctx.stroke();

  // Silhouette
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-48, 65);
  ctx.quadraticCurveTo(-36, -65, -24, -85);
  ctx.lineTo(24, -85);
  ctx.quadraticCurveTo(36, -65, 48, 65);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, -110, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  drawMorPankh(ctx, 0, -148, 0.72, Math.sin(t * 1.5) * 0.06);
  ctx.restore();

  // Ascending golden cosmos embers & stars
  const rand = seededRandom(seed + 42);
  for (let i = 0; i < 60; i++) {
    const ex = rand() * w;
    const ey = ((rand() * h - t * (35 + rand() * 55)) % h + h) % h;
    ctx.fillStyle = i % 3 === 0 ? '#bae6fd' : '#fef08a';
    ctx.beginPath();
    ctx.arc(ex, ey, 1.2 + rand() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cinematic letterbox bars
  const barH = h * 0.07;
  ctx.fillStyle = '#02040a';
  ctx.fillRect(0, 0, w, barH);
  ctx.fillRect(0, h - barH, w, barH);
}

// -------------------------------------------------------------
// 4. Ocean Sunset (Realistic Rolling Swells, Golden Hour Ray Reflections)
// -------------------------------------------------------------
function renderOceanSunset(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number, style: string) {
  const horizon = h * 0.58;

  // Sky Gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizon);
  skyGrad.addColorStop(0, '#2d112c');
  skyGrad.addColorStop(0.35, '#872341');
  skyGrad.addColorStop(0.65, '#be3144');
  skyGrad.addColorStop(0.9, '#f05941');
  skyGrad.addColorStop(1, '#ffc764');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, horizon);

  // Giant glowing sun dipping onto horizon
  const sunX = w * 0.5;
  const sunY = horizon - 20;
  const sunR = Math.min(w, h) * 0.16;

  const sunG = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 1.8);
  sunG.addColorStop(0, '#ffffff');
  sunG.addColorStop(0.2, '#fff176');
  sunG.addColorStop(0.5, '#ff8f00');
  sunG.addColorStop(1, 'rgba(255, 111, 0, 0)');
  ctx.fillStyle = sunG;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR * 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Ocean Water Base
  const oceanGrad = ctx.createLinearGradient(0, horizon, 0, h);
  oceanGrad.addColorStop(0, '#421427');
  oceanGrad.addColorStop(0.3, '#2a1120');
  oceanGrad.addColorStop(1, '#0e0511');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, horizon, w, h - horizon);

  // Solar Glitter Reflection Track on Water
  ctx.save();
  for (let y = horizon; y < h; y += 4) {
    const depth = (y - horizon) / (h - horizon);
    const bandWidth = (depth * 0.6 + 0.15) * w;
    const waveOffset = Math.sin(y * 0.08 + t * 4) * 15;
    const alpha = (1 - depth * 0.6) * (Math.sin(y * 0.2 + t * 5) * 0.4 + 0.6);

    ctx.fillStyle = `rgba(255, 230, 140, ${alpha * 0.75})`;
    ctx.fillRect(sunX - bandWidth / 2 + waveOffset, y, bandWidth, 2.5);
  }
  ctx.restore();

  // Gentle swell waves rolling
  for (let i = 0; i < 7; i++) {
    const wy = horizon + (i / 7) * (h - horizon);
    ctx.strokeStyle = `rgba(255, 180, 100, ${(1 - i / 7) * 0.4})`;
    ctx.lineWidth = 1 + i * 0.5;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 10) {
      const dy = Math.sin(x * 0.02 + t * 2 + i) * (2 + i * 1.5);
      if (x === 0) ctx.moveTo(x, wy + dy);
      else ctx.lineTo(x, wy + dy);
    }
    ctx.stroke();
  }
}

// -------------------------------------------------------------
// 5. Space Nebula (Deep Cosmic Starfield, Orbital Accretion Disc)
// -------------------------------------------------------------
function renderSpaceNebula(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number, style: string) {
  // Deep vacuum of space
  ctx.fillStyle = '#030209';
  ctx.fillRect(0, 0, w, h);

  // Multi-color nebula cloud gases
  const clouds = [
    { x: w * 0.4 + Math.sin(t * 0.2) * 40, y: h * 0.4, r: w * 0.45, c1: '#4a00e0', c2: 'transparent' },
    { x: w * 0.65 + Math.cos(t * 0.3) * 30, y: h * 0.55, r: w * 0.5, c1: '#8e2de2', c2: 'transparent' },
    { x: w * 0.5, y: h * 0.45, r: w * 0.3, c1: '#00f2fe', c2: 'transparent' },
    { x: w * 0.3, y: h * 0.6, r: w * 0.35, c1: '#f80759', c2: 'transparent' },
  ];

  clouds.forEach((cl) => {
    const nGrad = ctx.createRadialGradient(cl.x, cl.y, 10, cl.x, cl.y, cl.r);
    nGrad.addColorStop(0, cl.c1);
    nGrad.addColorStop(1, cl.c2);
    ctx.fillStyle = nGrad;
    ctx.fillRect(0, 0, w, h);
  });

  // Twinkling Multi-Plane Stars (Parallax layers)
  const rand = seededRandom(seed);
  for (let s = 0; s < 180; s++) {
    const sx = rand() * w;
    const sy = rand() * h;
    const starR = rand() * 1.8 + 0.4;
    const twinkle = Math.sin(t * (2 + rand() * 5) + s) * 0.4 + 0.6;
    ctx.fillStyle = `rgba(255, 255, 255, ${twinkle})`;
    ctx.beginPath();
    ctx.arc(sx, sy, starR, 0, Math.PI * 2);
    ctx.fill();

    // Occasional bright flare star
    if (s % 35 === 0) {
      ctx.strokeStyle = `rgba(180, 240, 255, ${twinkle * 0.6})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx - 10, sy);
      ctx.lineTo(sx + 10, sy);
      ctx.moveTo(sx, sy - 10);
      ctx.lineTo(sx, sy + 10);
      ctx.stroke();
    }
  }
}

// -------------------------------------------------------------
// 6. Claymation / Stop-Motion Style (Stepped 12fps tactile aesthetic)
// -------------------------------------------------------------
function renderClaymation(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number, style: string) {
  // Quantize time to 12fps for signature stop-motion jitter
  const steppedT = Math.floor(t * 12) / 12;

  // Studio clay backdrop with tabletop gradient
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#f2d6c9');
  bg.addColorStop(0.65, '#deaa97');
  bg.addColorStop(1, '#b57c6a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Playful Clay Character / Creature
  const cx = w * 0.5 + Math.sin(steppedT * 3) * 40;
  const cy = h * 0.55 + Math.cos(steppedT * 4) * 20;
  const bounceY = Math.abs(Math.sin(steppedT * 5)) * 30;

  // Soft clay shadow on table
  ctx.fillStyle = 'rgba(70, 30, 20, 0.25)';
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.75, 90 + bounceY * 0.5, 25, 0, 0, Math.PI * 2);
  ctx.fill();

  // Clay Body (Sculpted ball with fingerprint organic bumps)
  ctx.save();
  ctx.translate(cx, cy - bounceY);

  // Clay material gradient with soft studio light
  const clayGrad = ctx.createRadialGradient(-30, -35, 10, 0, 0, 85);
  clayGrad.addColorStop(0, '#ff9a76');
  clayGrad.addColorStop(0.6, '#e85a4f');
  clayGrad.addColorStop(1, '#9e2a2b');
  ctx.fillStyle = clayGrad;

  ctx.beginPath();
  ctx.ellipse(0, 0, 80 + Math.sin(steppedT * 6) * 4, 75 + Math.cos(steppedT * 6) * 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Googly Eyes (Classic claymation eyes)
  const eyeOffset = 26;
  const eyeY = -15;

  [-1, 1].forEach((dir) => {
    // Eye white
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(dir * eyeOffset, eyeY, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#4a2828';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Pupil
    const pupilLook = Math.sin(steppedT * 2) * 5;
    ctx.fillStyle = '#1c1c1c';
    ctx.beginPath();
    ctx.arc(dir * eyeOffset + pupilLook, eyeY + 2, 7, 0, Math.PI * 2);
    ctx.fill();

    // Specular highlight
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(dir * eyeOffset + pupilLook - 2, eyeY, 2.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // Sculpted smile
  ctx.strokeStyle = '#4a2828';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 18, 22, 0.2, Math.PI - 0.2);
  ctx.stroke();

  ctx.restore();
}

// -------------------------------------------------------------
// 7. Origami / Papercraft Unfolding (Minimal Japanese aesthetic)
// -------------------------------------------------------------
function renderOrigami(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number, style: string) {
  // Textured washi paper background
  ctx.fillStyle = '#f7f4ea';
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.5;
  const foldPhase = (t * 0.8) % (Math.PI * 2);

  // Geometric folding crane/geometric facets
  const facets = [
    { p: [[0, 0], [120, -80], [60, 60]], c: '#e63946' },
    { p: [[0, 0], [-120, -80], [-60, 60]], c: '#d62828' },
    { p: [[0, 0], [0, -150], [120, -80]], c: '#f1faee' },
    { p: [[0, 0], [0, -150], [-120, -80]], c: '#e0ece4' },
    { p: [[0, 0], [60, 60], [0, 130]], c: '#457b9d' },
    { p: [[0, 0], [-60, 60], [0, 130]], c: '#1d3557' },
  ];

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.sin(foldPhase) * 0.2);
  ctx.scale(1 + Math.sin(foldPhase * 2) * 0.1, 1 + Math.sin(foldPhase * 2) * 0.1);

  // Paper drop shadow
  ctx.shadowColor = 'rgba(40, 30, 20, 0.18)';
  ctx.shadowBlur = 25;
  ctx.shadowOffsetY = 15;

  facets.forEach((f) => {
    ctx.fillStyle = f.c;
    ctx.beginPath();
    ctx.moveTo(f.p[0][0], f.p[0][1]);
    ctx.lineTo(f.p[1][0], f.p[1][1]);
    ctx.lineTo(f.p[2][0], f.p[2][1]);
    ctx.closePath();
    ctx.fill();

    // Crease line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  ctx.restore();
}

// -------------------------------------------------------------
// 8. Pixel Retro (16-Bit Arcade Parallax & CRT Aesthetic)
// -------------------------------------------------------------
function renderPixelRetro(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number, style: string) {
  // Low-resolution pixelation effect by snapping to block grid
  const pixelSize = Math.max(4, Math.floor(Math.min(w, h) / 100));

  // Retro Sunset Sky
  const skyColors = ['#1a052b', '#3b0d4f', '#6c1b69', '#a82c66', '#e04f5f', '#f98c47', '#fed55f'];
  const sliceH = (h * 0.6) / skyColors.length;
  skyColors.forEach((color, idx) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, idx * sliceH, w, sliceH + 1);
  });

  // Big 16-bit sun
  const sunX = Math.floor(w * 0.5 / pixelSize) * pixelSize;
  const sunY = Math.floor(h * 0.35 / pixelSize) * pixelSize;
  const sunR = Math.floor(Math.min(w, h) * 0.18 / pixelSize) * pixelSize;
  ctx.fillStyle = '#ffe066';
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.fill();

  // Pixel mountain silhouette
  const horizon = Math.floor(h * 0.6 / pixelSize) * pixelSize;
  ctx.fillStyle = '#140c24';
  for (let px = 0; px < w; px += pixelSize) {
    const mh = Math.floor((Math.sin((px + t * 40) * 0.01) * 0.5 + 0.5) * (h * 0.25) / pixelSize) * pixelSize;
    ctx.fillRect(px, horizon - mh, pixelSize, mh + (h - horizon));
  }

  // CRT Scanlines
  ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
  for (let y = 0; y < h; y += 4) {
    ctx.fillRect(0, y, w, 2);
  }
}

// -------------------------------------------------------------
// 9. Kinetic Typography Burst & Motion Graphics
// -------------------------------------------------------------
function renderTypographyBurst(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number, style: string) {
  // Bold contrast editorial canvas
  ctx.fillStyle = '#0a0a0c';
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.5;

  // Concentric kinetic geometric rings
  for (let r = 0; r < 5; r++) {
    const radius = (r + 1) * Math.min(w, h) * 0.12;
    ctx.strokeStyle = r % 2 === 0 ? '#ff0055' : '#00ffff';
    ctx.lineWidth = 2 + r;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, t * (r % 2 === 0 ? 1 : -1), t * (r % 2 === 0 ? 1 : -1) + Math.PI * 1.5);
    ctx.stroke();
  }

  // Kinetic typography headline
  ctx.save();
  ctx.font = `800 ${Math.min(w, h) * 0.1}px 'Plus Jakarta Sans', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('CINEMATIC AI', cx, cy - 20);

  ctx.font = `600 ${Math.min(w, h) * 0.04}px 'Plus Jakarta Sans', sans-serif`;
  ctx.fillStyle = '#00ffff';
  ctx.fillText('NEXT GENERATION VIDEO SYNTHESIS', cx, cy + 40);
  ctx.restore();
}

// -------------------------------------------------------------
// 10. Particle Vortex (1000+ physics particles in 3D orbit)
// -------------------------------------------------------------
function renderParticleVortex(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number, style: string) {
  ctx.fillStyle = 'rgba(5, 5, 10, 0.35)'; // trails
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.5;
  const numParticles = 400;
  const rand = seededRandom(seed);

  for (let i = 0; i < numParticles; i++) {
    const angle = i * 0.1 + t * 1.5;
    const dist = (i / numParticles) * Math.min(w, h) * 0.45;
    const px = cx + Math.cos(angle) * dist;
    const py = cy + Math.sin(angle) * dist * 0.6; // tilted perspective
    const pSize = 1.5 + (i / numParticles) * 3;

    const hue = (i * 0.8 + t * 40) % 360;
    ctx.fillStyle = `hsl(${hue}, 95%, 65%)`;
    ctx.beginPath();
    ctx.arc(px, py, pSize, 0, Math.PI * 2);
    ctx.fill();
  }
}

// -------------------------------------------------------------
// 11. Procedural Fluid Gradient Dynamics
// -------------------------------------------------------------
function renderProceduralFluid(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, seed: number, style: string) {
  const g = ctx.createRadialGradient(
    w * 0.5 + Math.sin(t * 0.7) * (w * 0.3),
    h * 0.5 + Math.cos(t * 0.9) * (h * 0.3),
    w * 0.1,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.8
  );

  g.addColorStop(0, '#ff416c');
  g.addColorStop(0.35, '#8a2387');
  g.addColorStop(0.7, '#e94057');
  g.addColorStop(1, '#f27121');

  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Iridescent swirling overlay
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const g2 = ctx.createLinearGradient(0, 0, w, h);
  g2.addColorStop(0, 'rgba(0, 255, 240, 0.4)');
  g2.addColorStop(0.5, 'rgba(255, 0, 150, 0.3)');
  g2.addColorStop(1, 'rgba(255, 255, 255, 0.2)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

// -------------------------------------------------------------
// Post-Processing Overlays: Vignette & Film Grain
// -------------------------------------------------------------
function renderVignette(ctx: CanvasRenderingContext2D, w: number, h: number, intensity: number) {
  const radius = Math.max(w, h) * 0.75;
  const vig = ctx.createRadialGradient(w / 2, h / 2, radius * 0.45, w / 2, h / 2, radius);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, `rgba(0, 0, 0, ${Math.min(1, intensity * 0.85)})`);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}

function renderFilmGrain(ctx: CanvasRenderingContext2D, w: number, h: number, intensity: number, t: number) {
  const tile = getGrainTileCanvas();
  if (!tile) return;
  const ox = Math.floor((Math.sin(t * 43.7) * 0.5 + 0.5) * 128);
  const oy = Math.floor((Math.cos(t * 31.3) * 0.5 + 0.5) * 128);
  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(0.65, intensity * 0.45));
  const pattern = ctx.createPattern(tile, 'repeat');
  if (pattern) {
    ctx.translate(-ox, -oy);
    ctx.fillStyle = pattern;
    ctx.fillRect(ox, oy, w, h);
  }
  ctx.restore();
}

/**
 * Render custom Transitions between two clip canvases
 */
export function renderTransition(
  mainCtx: CanvasRenderingContext2D,
  fromCanvas: HTMLCanvasElement,
  toCanvas: HTMLCanvasElement,
  progress: number, // 0 to 1
  type: TransitionType,
  width: number,
  height: number
) {
  const p = Math.max(0, Math.min(1, progress));

  switch (type) {
    case 'dissolve': {
      mainCtx.drawImage(fromCanvas, 0, 0);
      mainCtx.save();
      mainCtx.globalAlpha = p;
      mainCtx.drawImage(toCanvas, 0, 0);
      mainCtx.restore();
      break;
    }
    case 'whip_pan': {
      const offset = p * width;
      mainCtx.drawImage(fromCanvas, -offset, 0);
      mainCtx.drawImage(toCanvas, width - offset, 0);

      // Whip motion blur streak
      mainCtx.fillStyle = `rgba(255, 255, 255, ${Math.sin(p * Math.PI) * 0.25})`;
      mainCtx.fillRect(0, 0, width, height);
      break;
    }
    case 'zoom_blur': {
      const scaleFrom = 1 + p * 1.5;
      const scaleTo = 0.5 + p * 0.5;

      mainCtx.save();
      mainCtx.globalAlpha = 1 - p;
      mainCtx.translate(width / 2, height / 2);
      mainCtx.scale(scaleFrom, scaleFrom);
      mainCtx.drawImage(fromCanvas, -width / 2, -height / 2);
      mainCtx.restore();

      mainCtx.save();
      mainCtx.globalAlpha = p;
      mainCtx.translate(width / 2, height / 2);
      mainCtx.scale(scaleTo, scaleTo);
      mainCtx.drawImage(toCanvas, -width / 2, -height / 2);
      mainCtx.restore();
      break;
    }
    case 'wipe_left': {
      const cutX = (1 - p) * width;
      mainCtx.drawImage(toCanvas, 0, 0);
      mainCtx.save();
      mainCtx.beginPath();
      mainCtx.rect(0, 0, cutX, height);
      mainCtx.clip();
      mainCtx.drawImage(fromCanvas, 0, 0);
      mainCtx.restore();
      break;
    }
    case 'wipe_circle': {
      const maxRadius = Math.hypot(width, height) / 2;
      const currentRadius = p * maxRadius;

      mainCtx.drawImage(fromCanvas, 0, 0);
      mainCtx.save();
      mainCtx.beginPath();
      mainCtx.arc(width / 2, height / 2, currentRadius, 0, Math.PI * 2);
      mainCtx.clip();
      mainCtx.drawImage(toCanvas, 0, 0);
      mainCtx.restore();
      break;
    }
    case 'glitch': {
      // Deterministic frame-repeatable glitch transition (no Math.random flicker)
      const rand = seededRandom(Math.floor(p * 30) * 97 + 13);
      if (rand() < 0.5) {
        mainCtx.drawImage(fromCanvas, (rand() - 0.5) * 40 * p, 0);
      } else {
        mainCtx.drawImage(toCanvas, (rand() - 0.5) * 40 * (1 - p), 0);
      }
      const sliceY = rand() * height;
      const sliceH = rand() * 50 + 10;
      mainCtx.fillStyle = 'rgba(0, 255, 255, 0.38)';
      mainCtx.fillRect(0, sliceY, width, sliceH);
      break;
    }
    case 'light_leak': {
      mainCtx.drawImage(fromCanvas, 0, 0);
      mainCtx.save();
      mainCtx.globalAlpha = p;
      mainCtx.drawImage(toCanvas, 0, 0);
      mainCtx.restore();

      // Golden anamorphic light leak flare
      const flareAlpha = Math.sin(p * Math.PI);
      const flareGrad = ctxLinearGradient(mainCtx, 0, 0, width, height, flareAlpha);
      mainCtx.fillStyle = flareGrad;
      mainCtx.fillRect(0, 0, width, height);
      break;
    }
    case 'none':
    default: {
      if (p < 0.5) {
        mainCtx.drawImage(fromCanvas, 0, 0);
      } else {
        mainCtx.drawImage(toCanvas, 0, 0);
      }
      break;
    }
  }
}

function ctxLinearGradient(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, alpha: number) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, `rgba(255, 170, 50, ${alpha * 0.8})`);
  g.addColorStop(0.5, `rgba(255, 255, 220, ${alpha * 0.95})`);
  g.addColorStop(1, `rgba(50, 200, 255, ${alpha * 0.7})`);
  return g;
}

/**
 * Render text overlay layer clip with animated typography
 */
export function renderTextOverlay(
  ctx: CanvasRenderingContext2D,
  clip: TextOverlayClip,
  relativeTime: number,
  width: number,
  height: number
) {
  if (relativeTime < 0 || relativeTime > clip.duration) return;

  ctx.save();
  const posX = (clip.position.x / 100) * width;
  const posY = (clip.position.y / 100) * height;

  ctx.font = `${clip.fontSize}px '${clip.fontFamily || 'Plus Jakarta Sans'}', sans-serif`;
  ctx.textAlign = clip.alignment || 'center';
  ctx.textBaseline = 'middle';

  let textToRender = clip.text;
  let opacity = 1;
  let scale = 1;
  let offsetY = 0;

  switch (clip.animation) {
    case 'typewriter': {
      const chars = clip.text.length;
      const revealProgress = Math.min(1, relativeTime / (clip.duration * 0.6));
      const visibleCount = Math.floor(revealProgress * chars);
      textToRender = clip.text.slice(0, visibleCount);
      break;
    }
    case 'fade': {
      const fadeIn = Math.min(1, relativeTime / 0.5);
      const fadeOut = Math.min(1, (clip.duration - relativeTime) / 0.5);
      opacity = Math.min(fadeIn, fadeOut);
      break;
    }
    case 'bounce': {
      if (relativeTime < 0.6) {
        const bounceP = relativeTime / 0.6;
        scale = 0.5 + Math.sin(bounceP * Math.PI * 1.5) * 0.6;
      }
      break;
    }
    case 'slide_up': {
      if (relativeTime < 0.5) {
        const p = relativeTime / 0.5;
        offsetY = (1 - applyEasing(p, 'easeOut')) * 40;
        opacity = p;
      }
      break;
    }
    case 'glow_pulse': {
      const pulse = Math.sin(relativeTime * 4) * 0.3 + 0.7;
      ctx.shadowColor = clip.color;
      ctx.shadowBlur = 20 * pulse;
      break;
    }
    case 'kinetic_zoom': {
      const zoomP = relativeTime / clip.duration;
      scale = 1 + zoomP * 0.25;
      break;
    }
    case 'none':
    default:
      break;
  }

  ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
  ctx.translate(posX, posY + offsetY);
  ctx.scale(scale, scale);

  // Measure text for background pill/box if specified
  const metrics = ctx.measureText(textToRender);
  const textWidth = metrics.width;
  const textHeight = clip.fontSize * 1.2;

  if (clip.backgroundColor && clip.backgroundColor !== 'transparent') {
    ctx.fillStyle = clip.backgroundColor;
    let boxX = -textWidth / 2 - 16;
    if (clip.alignment === 'left') boxX = -16;
    if (clip.alignment === 'right') boxX = -textWidth - 16;

    ctx.fillRect(boxX, -textHeight / 2, textWidth + 32, textHeight);
  }

  // Text stroke outline
  if (clip.outlineColor && clip.outlineWidth && clip.outlineWidth > 0) {
    ctx.strokeStyle = clip.outlineColor;
    ctx.lineWidth = clip.outlineWidth;
    ctx.strokeText(textToRender, 0, 0);
  }

  // Text fill
  ctx.fillStyle = clip.color;
  ctx.fillText(textToRender, 0, 0);

  ctx.restore();
}

/**
 * Render visual effect overlay layer (VHS glitch, RGB split, light leaks, film grain)
 */
export function renderEffectOverlay(
  ctx: CanvasRenderingContext2D,
  effect: EffectOverlayClip,
  relativeTime: number,
  width: number,
  height: number
) {
  if (relativeTime < 0 || relativeTime > effect.duration) return;

  ctx.save();
  const intensity = effect.intensity ?? 0.5;

  switch (effect.effectType) {
    case 'vhs_glitch': {
      // Horizontal tracking glitch bands
      const bandY = (relativeTime * 200) % height;
      ctx.fillStyle = `rgba(255, 255, 255, ${intensity * 0.2})`;
      ctx.fillRect(0, bandY, width, 12);

      // Chromatic scanlines
      ctx.fillStyle = `rgba(0, 0, 0, ${intensity * 0.25})`;
      for (let y = 0; y < height; y += 4) {
        ctx.fillRect(0, y, width, 1.5);
      }
      break;
    }
    case 'anamorphic_flare': {
      const flareY = height * 0.45;
      const g = ctx.createLinearGradient(0, flareY - 40, 0, flareY + 40);
      g.addColorStop(0, 'rgba(0, 200, 255, 0)');
      g.addColorStop(0.5, `rgba(180, 240, 255, ${intensity * 0.6})`);
      g.addColorStop(1, 'rgba(0, 200, 255, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, flareY - 40, width, 80);
      break;
    }
    case 'matrix_code': {
      ctx.fillStyle = `rgba(0, 255, 70, ${intensity * 0.7})`;
      ctx.font = '14px monospace';
      for (let x = 20; x < width; x += 30) {
        const streamY = ((relativeTime * 120 + x * 4) % (height + 100)) - 50;
        const char = String.fromCharCode(0x30a0 + Math.floor(Math.random() * 96));
        ctx.fillText(char, x, streamY);
      }
      break;
    }
    case 'rain_drops': {
      ctx.strokeStyle = `rgba(200, 220, 255, ${intensity * 0.4})`;
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 40; i++) {
        const rx = (i * 47 + relativeTime * 100) % width;
        const ry = (i * 91 + relativeTime * 800) % height;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 4, ry + 25);
        ctx.stroke();
      }
      break;
    }
    default:
      break;
  }

  ctx.restore();
}
