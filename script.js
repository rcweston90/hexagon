const canvas = document.getElementById('hexCanvas');
const ctx = canvas.getContext('2d');

// Mouse tracking
let mouse = { x: -9999, y: -9999 };
let lastMousePos = { x: -9999, y: -9999 };
let mouseStationaryStart = null;
let mouseMoveThreshold = 5; // pixels to consider mouse "moving"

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
  canvas.height = window.innerHeight;
  needsRedraw = true;
}

function draw() {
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

function drawHex(cx, cy) {
  const distance = Math.hypot(mouse.x - cx, mouse.y - cy);
  const { fill, stroke, lineWidth } = look.paint(distance);

  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = Math.PI / 3 * i;
    const x = cx + look.radius * Math.cos(angle);
    const y = cy + look.radius * Math.sin(angle);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  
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
  resetGlow();
  needsRedraw = true;
}

switcher.addEventListener('change', (e) => {
  history.replaceState(null, '', `#${e.target.value}`);
  applyLookFromUrl();
});
window.addEventListener('hashchange', applyLookFromUrl);

// Initialize
applyLookFromUrl();
resize();
animate();
