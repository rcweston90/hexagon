const canvas = document.getElementById('hexCanvas');
const ctx = canvas.getContext('2d');

// Mouse tracking
let mouse = { x: -9999, y: -9999 };
let lastMousePos = { x: -9999, y: -9999 };
let mouseStationaryStart = null;
let mouseMoveThreshold = 5; // pixels to consider mouse "moving"

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
reducedMotion.addEventListener('change', () => { needsRedraw = true; });

// Each look: hexagon size, draw order, fill for a given cursor distance, and optional outline
const BASE = [40, 120, 200];
const rgb = (channels) => `rgb(${channels.join(', ')})`;
const lighten = (distance, reach) => {
  const factor = Math.max(0, 1 - distance / reach);
  return BASE.map((c) => Math.min(255, Math.round(c + factor * (255 - c))));
};

const LOOKS = {
  outlined: {
    radius: 50,
    glowGrows: true, // the glow spreads while the cursor stays still
    clearOnLeave: true,
    paint(distance) {
      const fill = lighten(distance, currentMaxDist);
      return { fill: rgb(fill), stroke: rgb(fill.map((c) => Math.round(c * 0.6))), lineWidth: 1.5 };
    },
  },
  original: {
    radius: 50,
    paint: (distance) => ({ fill: rgb(lighten(distance, 150)) }),
  },
  dark: {
    radius: 30,
    rowsFirst: true,
    clearOnLeave: true,
    paint(distance) {
      const brightness = Math.max(0.2, 1 - distance / 200);
      return { fill: `hsl(200, 50%, ${brightness * 40}%)`, stroke: 'rgba(255, 255, 255, 0.1)', lineWidth: 1 };
    },
  },
  // An overlapping hexagon grid drawn four screens tall. CSS squashes it back to
  // one screen, which flattens the outlines into flickering CRT-style scan lines.
  crt: {
    radius: 40,
    stretch: 4,
    clearOnLeave: true,
    drawScene: drawCrt,
  },
};
const DEFAULT_LOOK = 'outlined';
let look = LOOKS[DEFAULT_LOOK];

// Dynamic radius settings
const baseMaxDist = 150;
const maxMaxDist = 400;
const radiusGrowthRate = 50; // pixels per second, so about 5 seconds to full size
let currentMaxDist = baseMaxDist;
let targetMaxDist = baseMaxDist;

// Animation state
let needsRedraw = true;
let animationFrameId = null;

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight * (look.stretch || 1);
  needsRedraw = true;
}

function draw() {
  if (look.drawScene) {
    look.drawScene();
    needsRedraw = !reducedMotion.matches;
    return;
  }

  const now = performance.now();
  
  // Update dynamic radius based on mouse stationary time
  const glowActive = look.glowGrows && mouse.x !== -9999;
  if (glowActive) updateDynamicRadius(now);
  
  // Clear canvas
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  
  // Draw hexagon grid
  const hexHeight = Math.sqrt(3) * look.radius;
  const cols = Math.ceil(canvas.width / (look.radius * 1.5)) + 1;
  const rows = Math.ceil(canvas.height / hexHeight) + 1;
  const [outer, inner] = look.rowsFirst ? [rows, cols] : [cols, rows];
  for (let i = 0; i < outer; i++) {
    for (let j = 0; j < inner; j++) {
      const [col, row] = look.rowsFirst ? [j, i] : [i, j];
      const cx = col * look.radius * 1.5;
      const cy = row * hexHeight + (col % 2) * (hexHeight / 2);
      drawHex(cx, cy);
    }
  }
  
  // Keep animating until the glow reaches full size
  needsRedraw = glowActive && maxMaxDist - currentMaxDist > 0.5;
}

// Each hexagon pulses on its own random offset, kept between frames
let crtPulses = [];

function drawCrt() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const time = reducedMotion.matches ? 0 : Date.now() / 1000;
  const size = look.radius;
  const colStep = size * 1.5;
  const rowStep = (size * Math.sqrt(3)) / 2;
  const cols = Math.ceil(canvas.width / colStep) + 1;
  const rows = Math.ceil(canvas.height / rowStep) + 1;
  while (crtPulses.length < rows * cols) crtPulses.push(Math.random() * Math.PI * 2);

  ctx.lineWidth = 1.5;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const pulse = crtPulses[row * cols + col];
      const cx = col * colStep + (row % 2 ? colStep / 2 : 0);
      const cy = row * rowStep;
      const lit = Math.hypot(cx - mouse.x, cy - mouse.y * look.stretch) < size * 2;
      const alpha = lit ? 0.8 : 0.3 + Math.sin(time * 0.5 + pulse) * 0.1;
      ctx.strokeStyle = lit ? `rgba(255, 255, 255, ${alpha})` : `rgba(153, 153, 153, ${alpha})`;
      traceHex(cx, cy, size * (1 + Math.sin(time + pulse) * 0.1));
      ctx.stroke();
    }
  }
}

function resetGlow() {
  mouseStationaryStart = null;
  currentMaxDist = baseMaxDist;
  targetMaxDist = baseMaxDist;
}

function updateDynamicRadius(now) {
  // Check if mouse has moved significantly
  const distanceMoved = Math.hypot(mouse.x - lastMousePos.x, mouse.y - lastMousePos.y);
  
  if (distanceMoved > mouseMoveThreshold) {
    // Mouse moved, reset stationary tracking
    mouseStationaryStart = null;
    targetMaxDist = baseMaxDist;
    lastMousePos = { x: mouse.x, y: mouse.y };
  } else {
    // Mouse is stationary
    if (mouseStationaryStart === null) {
      mouseStationaryStart = now;
    }
    
    // Calculate how long mouse has been stationary (in seconds)
    const stationaryDuration = (now - mouseStationaryStart) / 1000;
    
    // Calculate target radius based on stationary time
    const additionalRadius = Math.min(
      stationaryDuration * radiusGrowthRate,
      maxMaxDist - baseMaxDist
    );
    targetMaxDist = baseMaxDist + additionalRadius;
  }
  
  // Smoothly interpolate current radius towards target
  const radiusChangeSpeed = 0.1;
  currentMaxDist += (targetMaxDist - currentMaxDist) * radiusChangeSpeed;
}

function traceHex(cx, cy, radius) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = Math.PI / 3 * i;
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawHex(cx, cy) {
  const distance = Math.hypot(mouse.x - cx, mouse.y - cy);
  const { fill, stroke, lineWidth } = look.paint(distance);

  traceHex(cx, cy, look.radius);
  
  ctx.fillStyle = fill;
  ctx.fill();

  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function animate() {
  if (needsRedraw) {
    draw();
  }
  animationFrameId = requestAnimationFrame(animate);
}

// Mouse move handler
window.addEventListener('mousemove', (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  needsRedraw = true;
});

document.documentElement.addEventListener('mouseleave', () => {
  if (!look.clearOnLeave) return;
  mouse.x = -9999;
  mouse.y = -9999;
  resetGlow();
  needsRedraw = true;
});

window.addEventListener('resize', resize);

// Switcher: the chosen look is kept in the URL (e.g. #dark) so it can be linked to
const switcher = document.getElementById('lookSwitcher');

function applyLookFromUrl() {
  const hash = location.hash.slice(1);
  const name = Object.hasOwn(LOOKS, hash) ? hash : DEFAULT_LOOK;
  look = LOOKS[name];
  switcher.elements.look.value = name;
  document.documentElement.dataset.look = name;
  resetGlow();
  resize();
}

switcher.addEventListener('change', (e) => {
  history.replaceState(null, '', `#${e.target.value}`);
  applyLookFromUrl();
});
window.addEventListener('hashchange', applyLookFromUrl);

// Initialize
applyLookFromUrl();
animate();
