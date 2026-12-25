// 50 ГЕРЦ: Економіка дефіциту (v2.8.0) — 30° Elevated Isometric Living City Map
'use strict';

(function () {
  function hash(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  // Cached offscreen procedural terrain (noise grain, river, roads, parks, concrete pads)
  let terrainCache = { w: 0, h: 0, canvas: null };

  function buildTerrain(w, h) {
    const off = document.createElement('canvas');
    off.width = Math.max(1, Math.round(w));
    off.height = Math.max(1, Math.round(h));
    const g = off.getContext('2d');

    // Base earthy dark terrain gradient (30° elevated aerial view)
    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#131d29');
    bg.addColorStop(0.45, '#15222d');
    bg.addColorStop(1, '#101a24');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);

    // Subtle organic terrain grain (breaks flat vector look)
    for (let i = 0; i < 650; i++) {
      const gx = hash(i * 3.7) * w;
      const gy = hash(i * 9.1) * h;
      const gs = 1 + hash(i * 5.3) * 3.5;
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.08)';
      g.fillRect(gx, gy, gs, gs * 0.7);
    }

    // Soft green park / vegetation patches
    const parks = [
      { x: w * 0.56, y: h * 0.22, rx: 32, ry: 15 },
      { x: w * 0.78, y: h * 0.44, rx: 28, ry: 14 },
      { x: w * 0.58, y: h * 0.80, rx: 34, ry: 16 },
      { x: w * 0.14, y: h * 0.84, rx: 30, ry: 13 }
    ];
    parks.forEach(p => {
      const pg = g.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.rx);
      pg.addColorStop(0, 'rgba(22, 54, 46, 0.55)');
      pg.addColorStop(1, 'rgba(22, 54, 46, 0)');
      g.fillStyle = pg;
      g.beginPath(); g.ellipse(p.x, p.y, p.rx, p.ry, -0.15, 0, Math.PI * 2); g.fill();
    });

    // Concrete industrial pads on the left (АЕС, ТЕЦ, ГПУ)
    const drawPad = (px, py, rw, rh) => {
      g.fillStyle = 'rgba(30, 41, 56, 0.72)';
      g.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(px, py - rh);
      g.lineTo(px + rw, py);
      g.lineTo(px, py + rh);
      g.lineTo(px - rw, py);
      g.closePath();
      g.fill(); g.stroke();
    };
    drawPad(w * 0.12, h * 0.24, 34, 17);
    drawPad(w * 0.14, h * 0.54, 36, 18);
    drawPad(w * 0.18, h * 0.80, 26, 13);

    // Winding River separating Північ (upper bank) and Південь (lower bank)
    g.save();
    g.lineCap = 'round';
    // Riverbank shadow/shore
    g.strokeStyle = 'rgba(6, 12, 22, 0.75)';
    g.lineWidth = 26;
    g.beginPath();
    g.moveTo(w * 0.24, -8);
    g.bezierCurveTo(w * 0.30, h * 0.34, w * 0.52, h * 0.44, w + 10, h * 0.56);
    g.stroke();

    // River water body
    const rivG = g.createLinearGradient(0, 0, w, h);
    rivG.addColorStop(0, '#0a1f38');
    rivG.addColorStop(0.5, '#0c2644');
    rivG.addColorStop(1, '#081a30');
    g.strokeStyle = rivG;
    g.lineWidth = 20;
    g.beginPath();
    g.moveTo(w * 0.24, -8);
    g.bezierCurveTo(w * 0.30, h * 0.34, w * 0.52, h * 0.44, w + 10, h * 0.56);
    g.stroke();

    // Subtle water highlights
    g.strokeStyle = 'rgba(56, 189, 248, 0.12)';
    g.lineWidth = 3;
    g.setLineDash([12, 16]);
    g.beginPath();
    g.moveTo(w * 0.24, -4);
    g.bezierCurveTo(w * 0.30, h * 0.34, w * 0.52, h * 0.44, w + 10, h * 0.56);
    g.stroke();
    g.setLineDash([]);
    g.restore();

    // Isometric City Road Network (avenues + bridge over river)
    const drawRoad = (x1, y1, x2, y2, rw) => {
      g.strokeStyle = '#1b2432';
      g.lineWidth = rw;
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      g.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      g.lineWidth = 0.8;
      g.setLineDash([4, 5]);
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      g.setLineDash([]);
    };
    // Main North avenue
    drawRoad(w * 0.36, h * 0.18, w * 0.96, h * 0.36, 7);
    // Main South avenue
    drawRoad(w * 0.32, h * 0.72, w * 0.96, h * 0.86, 7);
    // Cross-city avenue & bridge
    drawRoad(w * 0.62, h * 0.06, w * 0.54, h * 0.96, 8);
    // Bridge parapet highlights
    g.strokeStyle = 'rgba(203, 213, 225, 0.25)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(w * 0.59 - 4, h * 0.39); g.lineTo(w * 0.57 - 4, h * 0.54);
    g.moveTo(w * 0.59 + 4, h * 0.39); g.lineTo(w * 0.57 + 4, h * 0.54);
    g.stroke();

    // Small painterly tree clusters around parks & roads
    for (let i = 0; i < 42; i++) {
      const tx = w * (0.34 + hash(i * 17.3) * 0.62);
      const ty = h * (0.10 + hash(i * 29.7) * 0.84);
      // Avoid placing trees right in the middle of the river
      const riverY = lerp(h * 0.28, h * 0.56, clamp((tx - w * 0.24) / (w * 0.76), 0, 1));
      if (Math.abs(ty - riverY) < 16) continue;
      const tr = 2.0 + hash(i * 7.7) * 2.2;
      g.fillStyle = 'rgba(0, 0, 0, 0.32)';
      g.beginPath(); g.ellipse(tx + 1.5, ty + 1.5, tr * 1.1, tr * 0.65, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = i % 3 === 0 ? '#1b4332' : '#234f3d';
      g.beginPath(); g.arc(tx, ty, tr, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(134, 239, 172, 0.14)';
      g.beginPath(); g.arc(tx - tr * 0.3, ty - tr * 0.3, tr * 0.5, 0, Math.PI * 2); g.fill();
    }

    terrainCache = { w, h, canvas: off };
    return off;
  }

  // Draw a realistic 3D extruded isometric building box (top, left lit face, right shaded face + drop shadow)
  function drawIsoBox(c, cx, cy, rx, ry, bh, cols, opts) {
    const o = opts || {};
    // Ground ambient shadow cast down-right
    c.fillStyle = 'rgba(2, 6, 14, 0.44)';
    c.beginPath();
    c.moveTo(cx + rx, cy);
    c.lineTo(cx + rx + bh * 0.42, cy + bh * 0.22);
    c.lineTo(cx + bh * 0.42, cy + ry + bh * 0.22);
    c.lineTo(cx - rx, cy);
    c.lineTo(cx, cy + ry);
    c.closePath();
    c.fill();

    // Left wall (slightly warmer/sky-lit)
    const lGrad = c.createLinearGradient(cx - rx, cy - bh, cx, cy + ry);
    lGrad.addColorStop(0, cols.leftTop || cols.left);
    lGrad.addColorStop(1, cols.left);
    c.fillStyle = lGrad;
    c.beginPath();
    c.moveTo(cx - rx, cy);
    c.lineTo(cx, cy + ry);
    c.lineTo(cx, cy + ry - bh);
    c.lineTo(cx - rx, cy - bh);
    c.closePath();
    c.fill();

    // Right wall (deeper shadow)
    const rGrad = c.createLinearGradient(cx, cy - bh, cx + rx, cy);
    rGrad.addColorStop(0, cols.rightTop || cols.right);
    rGrad.addColorStop(1, cols.right);
    c.fillStyle = rGrad;
    c.beginPath();
    c.moveTo(cx, cy + ry);
    c.lineTo(cx + rx, cy);
    c.lineTo(cx + rx, cy - bh);
    c.lineTo(cx, cy + ry - bh);
    c.closePath();
    c.fill();

    // Roof face (30° diamond)
    c.fillStyle = cols.roof;
    c.beginPath();
    c.moveTo(cx, cy - ry - bh);
    c.lineTo(cx + rx, cy - bh);
    c.lineTo(cx, cy + ry - bh);
    c.lineTo(cx - rx, cy - bh);
    c.closePath();
    c.fill();

    // Crisp roof parapet rim highlight
    c.strokeStyle = o.rim || 'rgba(226, 232, 240, 0.16)';
    c.lineWidth = o.hl ? 1.5 : 0.75;
    c.stroke();

    // Recessed isometric windows on both faces
    if (o.windows) {
      const rows = Math.max(1, Math.floor((bh - 4) / 5.2));
      const colsN = Math.max(2, Math.floor(rx / 4.2));
      for (let r = 0; r < rows; r++) {
        const z = bh - 4.2 - r * 5.0;
        for (let k = 0; k < colsN; k++) {
          const u = (k + 0.5) / colsN;
          const seedL = hash(o.seed * 73 + r * 19 + k * 11);
          const seedR = hash(o.seed * 97 + r * 23 + k * 13);

          // Left face window
          const lx = lerp(cx - rx + 1.5, cx - 1.5, u);
          const ly = lerp(cy, cy + ry, u) - z;
          if (o.lit && (!o.partial || r % 2 === 0) && seedL > 0.22) {
            c.fillStyle = o.winCol || (seedL > 0.82 ? '#e0f2fe' : '#fde68a');
          } else if (o.candle && seedL > 0.89) {
            c.fillStyle = `rgba(251, 146, 60, ${(0.4 + 0.3 * Math.sin(o.phase * 4 + seedL * 15)).toFixed(2)})`;
          } else {
            c.fillStyle = 'rgba(4, 8, 16, 0.75)';
          }
          c.fillRect(lx - 1, ly - 1, 2.2, 2.6);

          // Right face window
          const rxp = lerp(cx + 1.5, cx + rx - 1.5, u);
          const ryp = lerp(cy + ry, cy, u) - z;
          if (o.lit && (!o.partial || r % 2 === 0) && seedR > 0.26) {
            c.fillStyle = o.winColR || (seedR > 0.82 ? '#bae6fd' : '#fbbf24');
          } else if (o.candle && seedR > 0.90) {
            c.fillStyle = `rgba(251, 146, 60, ${(0.35 + 0.25 * Math.sin(o.phase * 4 + seedR * 15)).toFixed(2)})`;
          } else {
            c.fillStyle = 'rgba(3, 6, 12, 0.82)';
          }
          c.fillRect(rxp - 1, ryp - 1, 2.2, 2.6);
        }
      }
    }

    // Small rooftop HVAC detail
    if (o.hvac && rx >= 8) {
      c.fillStyle = 'rgba(148, 163, 184, 0.22)';
      c.fillRect(cx - 2.5, cy - bh - 2.2, 4.5, 2.5);
    }
  }

  function drawGlowPool(c, x, y, r, rgba0) {
    const g = c.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, rgba0);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath(); c.ellipse(x, y, r, r * 0.55, 0, 0, Math.PI * 2); c.fill();
  }

  function drawSmoke(c, x, y, phase, count, isDark, scale) {
    const s = scale || 1;
    for (let i = 0; i < count; i++) {
      const t = (phase * 0.42 + i / count) % 1;
      const px = x + t * 18 * s + Math.sin(phase * 1.6 + i * 2.1) * 3 * t;
      const py = y - t * 28 * s;
      const r = (2.4 + t * 5.8) * s;
      const a = (1 - t) * (isDark ? 0.58 : 0.36);
      c.fillStyle = isDark ? `rgba(34, 40, 52, ${a.toFixed(2)})` : `rgba(220, 232, 248, ${a.toFixed(2)})`;
      c.beginPath(); c.arc(px, py, r, 0, Math.PI * 2); c.fill();
    }
  }

  function drawFire(c, x, y, phase, scale) {
    const s = scale || 1;
    drawGlowPool(c, x, y + 4, 28 * s, 'rgba(239, 68, 68, 0.45)');
    const layers = [
      { col: '#ef4444', h: 13, w: 5.5, off: 0 },
      { col: '#f97316', h: 10, w: 3.8, off: 1.9 },
      { col: '#fde047', h: 6.2, w: 2.2, off: 3.4 }
    ];
    layers.forEach((L, idx) => {
      const flick = Math.sin(phase * 12 + L.off) * 2.2 * s;
      const sway = Math.cos(phase * 8 + idx * 2) * 1.5 * s;
      c.fillStyle = L.col;
      c.beginPath();
      c.moveTo(x - L.w * s, y);
      c.quadraticCurveTo(x - L.w * 0.4 * s, y - L.h * 0.55 * s, x + sway, y - L.h * s + flick);
      c.quadraticCurveTo(x + L.w * 0.4 * s, y - L.h * 0.55 * s, x + L.w * s, y);
      c.closePath();
      c.fill();
    });
  }

  function drawWire(c, x1, y1, x2, y2, col, active, phase, seed) {
    const mx = (x1 + x2) * 0.5;
    const my = (y1 + y2) * 0.5 + 7;
    c.strokeStyle = col;
    c.lineWidth = active ? 1.1 : 0.7;
    c.beginPath();
    c.moveTo(x1, y1);
    c.quadraticCurveTo(mx, my, x2, y2);
    c.stroke();
    if (active) {
      const t = (phase * 0.55 + seed) % 1;
      const omt = 1 - t;
      const px = omt * omt * x1 + 2 * omt * t * mx + t * t * x2;
      const py = omt * omt * y1 + 2 * omt * t * my + t * t * y2;
      c.fillStyle = '#fef08a';
      c.beginPath(); c.arc(px, py, 1.5, 0, Math.PI * 2); c.fill();
    }
  }

  function drawCityDiorama(c, w, h, st, phase, highlightedId, refs) {
    if (!terrainCache.canvas || terrainCache.w !== Math.round(w) || terrainCache.h !== Math.round(h)) {
      buildTerrain(w, h);
    }

    const isBlackout = st.blackoutRealLeft > 0;
    const hr = ((st.hour % 24) + 24) % 24;
    const isNight = hr >= 20 || hr < 5.5;
    const isSunset = (hr >= 17.5 && hr < 20) || (hr >= 5.5 && hr < 7.5);
    const baseAvail = getAvailableBaseBreakdown();
    const tesMaxInst = Math.round(getTesMaxMW());

    // 1. Draw cached textured 30° aerial terrain
    c.drawImage(terrainCache.canvas, 0, 0, w, h);

    // 2. Animated river shimmer & tiny moving cars along the main bridge/avenues
    if (!isBlackout) {
      for (let i = 0; i < 6; i++) {
        const t = (phase * 0.14 + i / 6) % 1;
        // Bridge / cross-avenue traffic
        const cx = lerp(w * 0.62, w * 0.54, t);
        const cy = lerp(h * 0.06, h * 0.96, t);
        c.fillStyle = i % 2 === 0 ? 'rgba(254, 240, 138, 0.75)' : 'rgba(248, 113, 113, 0.70)';
        c.fillRect(cx + (i % 2 === 0 ? -2 : 2), cy, 2.2, 1.6);
      }
      for (let i = 0; i < 5; i++) {
        const t = (phase * 0.12 + i / 5 + 0.3) % 1;
        const ax = lerp(w * 0.38, w * 0.94, t);
        const ay = lerp(h * 0.19, h * 0.35, t);
        c.fillStyle = 'rgba(254, 240, 138, 0.65)';
        c.fillRect(ax, ay, 2.2, 1.4);
      }
    }

    // 3. Collect all 3D entities to Y-sort (Painter's Algorithm for true 30° depth!)
    const drawList = [];

    // Power Plant Positions on Left Industrial Terrace
    const aesPos = { x: w * 0.11, y: h * 0.25 };
    const tesPos = { x: w * 0.14, y: h * 0.55 };
    const gesPos = { x: w * 0.26, y: h * 0.22 };
    const gpuPos = { x: w * 0.18, y: h * 0.81 };
    const pnPos  = { x: w * 0.39, y: h * 0.30 };
    const pdPos  = { x: w * 0.37, y: h * 0.68 };

    refs.hitPlants = [
      { id: 'aes', x: aesPos.x, y: aesPos.y - 10 },
      { id: 'tes', x: tesPos.x, y: tesPos.y - 10 },
      { id: 'ges', x: gesPos.x, y: gesPos.y - 6 },
      { id: 'gpu', x: gpuPos.x, y: gpuPos.y - 6 }
    ];
    refs.hitHubs = [
      { key: 'N', x: pnPos.x, y: pnPos.y - 10 },
      { key: 'S', x: pdPos.x, y: pdPos.y - 10 }
    ];

    const aesBuilt = st.aesBlocks.some(b => b.built);
    const aesBuilding = st.aesBlocks.some(b => !b.built && b.buildLeftH > 0);
    const aesFault = st.aesBlocks.some(b => b.built && (b.pprLeftH > 0 || b.lockoutH > 0 || b.blackStartLeftH > 0));
    const tesFault = st.tes.maintLeftH > 0 || st.tes.emergency || hasEmergency('tes_fire');
    const tesFire = hasEmergency('tes_fire') || st.tes.emergency;
    const gesFault = hasEmergency('hydro_drop') || (typeof st.ges.reservoirPct === 'number' && st.ges.reservoirPct < 15);
    const gpuFault = hasEmergency('gas_pipe');

    // Overhead transmission lines (drawn slightly below tall roofs)
    drawWire(c, tesPos.x + 14, tesPos.y - 18, pnPos.x, pnPos.y - 22, 'rgba(251,146,60,0.45)', baseAvail.tes > 0.2 && !isBlackout, phase, 0.1);
    drawWire(c, gesPos.x + 8, gesPos.y - 10, pnPos.x, pnPos.y - 22, 'rgba(6,182,212,0.42)', baseAvail.ges > 0.2 && !isBlackout, phase, 0.4);
    drawWire(c, gpuPos.x + 10, gpuPos.y - 10, pdPos.x, pdPos.y - 20, 'rgba(168,85,247,0.42)', st.gpuMW > 0.2 && !isBlackout, phase, 0.7);
    drawWire(c, pnPos.x, pnPos.y - 22, pdPos.x, pdPos.y - 20, 'rgba(56,189,248,0.55)', !isBlackout, phase, 0.25);

    // --- АЕС (3D Shaded Cooling Towers + Reactor Dome) ---
    drawList.push({
      y: aesPos.y,
      draw: () => {
        const { x, y } = aesPos;
        const drawCoolingTower = (tx, ty, rBot, rTop, th) => {
          const tg = c.createLinearGradient(tx - rBot, ty, tx + rBot, ty);
          tg.addColorStop(0, '#3b4c63');
          tg.addColorStop(0.45, '#263447');
          tg.addColorStop(1, '#141d2b');
          c.fillStyle = tg;
          c.beginPath();
          c.moveTo(tx - rBot, ty);
          c.quadraticCurveTo(tx - rBot * 0.62, ty - th * 0.55, tx - rTop, ty - th);
          c.lineTo(tx + rTop, ty - th);
          c.quadraticCurveTo(tx + rBot * 0.62, ty - th * 0.55, tx + rBot, ty);
          c.closePath();
          c.fill();
          // Top oval opening (30° perspective!)
          c.fillStyle = '#0a0f18';
          c.strokeStyle = 'rgba(203, 213, 225, 0.35)';
          c.lineWidth = 0.8;
          c.beginPath(); c.ellipse(tx, ty - th, rTop, rTop * 0.45, 0, 0, Math.PI * 2); c.fill(); c.stroke();
        };

        if (aesBuilt) {
          if (baseAvail.aes > 0.2 && !isBlackout) drawGlowPool(c, x, y + 2, 26, 'rgba(245, 158, 11, 0.22)');
          drawCoolingTower(x - 10, y + 2, 9, 6.2, 26);
          drawCoolingTower(x + 9, y - 2, 8, 5.5, 22);
          // 3D Reactor dome
          const dg = c.createRadialGradient(x - 3, y - 6, 1, x, y - 3, 9);
          dg.addColorStop(0, '#475569'); dg.addColorStop(1, '#1e293b');
          c.fillStyle = dg;
          c.beginPath(); c.arc(x, y + 4, 7.5, Math.PI, 0); c.fill();
          if (baseAvail.aes > 0.2 && !isBlackout) {
            drawSmoke(c, x - 10, y - 25, phase, 4, false, 0.9);
            drawSmoke(c, x + 9, y - 25, phase + 0.5, 3, false, 0.8);
          }
          if (aesFault) drawFire(c, x, y - 2, phase, 0.7);
        } else {
          c.strokeStyle = aesBuilding ? 'rgba(56,189,248,0.65)' : 'rgba(148,163,184,0.24)';
          c.setLineDash([2.5, 2.5]); c.lineWidth = 1;
          c.beginPath(); c.ellipse(x - 9, y + 2, 8, 4, 0, 0, Math.PI * 2); c.stroke();
          c.beginPath(); c.ellipse(x + 8, y - 2, 7, 3.5, 0, 0, Math.PI * 2); c.stroke();
          c.setLineDash([]);
        }
        c.fillStyle = aesFault ? '#fca5a5' : aesBuilt ? '#fcd34d' : 'rgba(148,163,184,0.55)';
        c.font = '800 7.5px monospace'; c.textAlign = 'center';
        c.fillText(aesBuilt ? `АЕС ${Math.round(baseAvail.aes)}` : (aesBuilding ? 'АЕС БУД' : 'АЕС'), x, y + 14);
      }
    });

    // --- ГЕС (3D Concrete Hydro Dam spanning the River) ---
    drawList.push({
      y: gesPos.y,
      draw: () => {
        const { x, y } = gesPos;
        const activeGes = baseAvail.ges > 0.2 && !isBlackout;
        drawIsoBox(c, x, y, 13, 6, 11, { left: '#2c3d52', leftTop: '#3e536e', right: '#1b2738', roof: '#475569' }, { rim: gesFault ? '#ef4444' : 'rgba(103,232,249,0.45)' });
        if (activeGes) {
          drawGlowPool(c, x + 4, y + 8, 16, 'rgba(6, 182, 212, 0.30)');
          for (let i = 0; i < 4; i++) {
            const drop = (phase * 16 + i * 4) % 10;
            c.fillStyle = 'rgba(224, 242, 254, 0.80)';
            c.fillRect(x - 3 + i * 3, y + 1 + drop * 0.5, 2.0, 3.0);
          }
        }
        c.fillStyle = gesFault ? '#fca5a5' : '#67e8f9';
        c.font = '800 7.5px monospace'; c.textAlign = 'center';
        c.fillText(`ГЕС ${Math.round(baseAvail.ges)}`, x, y + 15);
      }
    });

    // --- ТЕЦ (3D Turbine Hall + Cylindrical Striped Chimneys + Fire/Smoke) ---
    drawList.push({
      y: tesPos.y,
      draw: () => {
        const { x, y } = tesPos;
        const activeTes = baseAvail.tes > 0.2 && !isBlackout;
        if (activeTes && !tesFire) drawGlowPool(c, x, y + 4, 28, 'rgba(251, 146, 60, 0.25)');
        drawIsoBox(c, x, y + 2, 18, 9, 14, {
          left: tesFault ? '#4a1d24' : '#2d3a4f',
          leftTop: tesFault ? '#632630' : '#3d4d66',
          right: tesFault ? '#2e1116' : '#1b2434',
          roof: tesFault ? '#5c232d' : '#38465c'
        }, { windows: true, lit: activeTes, seed: 3, winCol: '#fb923c', winColR: '#ea580c', rim: tesFault ? '#ef4444' : 'rgba(251,146,60,0.45)' });

        // Twin cylindrical red-white smokestacks
        [x - 8, x + 6].forEach((sx, si) => {
          const sh = si === 0 ? 32 : 27;
          const sy = y - 10;
          const sg = c.createLinearGradient(sx - 2.5, sy, sx + 2.5, sy);
          sg.addColorStop(0, '#64748b'); sg.addColorStop(1, '#1e293b');
          c.fillStyle = sg;
          c.fillRect(sx - 2.2, sy - sh, 4.4, sh);
          c.fillStyle = '#dc2626';
          c.fillRect(sx - 2.2, sy - sh + 2, 4.4, 3);
          c.fillRect(sx - 2.2, sy - sh + 8, 4.4, 3);
          if (activeTes && !tesFire) drawSmoke(c, sx, sy - sh - 1, phase + si * 0.5, 4, false, 0.85);
        });

        if (tesFire) {
          drawSmoke(c, x, y - 18, phase * 1.4, 5, true, 1.15);
          drawFire(c, x, y - 8, phase, 1.05);
        }
        c.fillStyle = tesFault ? '#fca5a5' : activeTes ? '#fdba74' : '#64748b';
        c.font = '800 7.5px monospace'; c.textAlign = 'center';
        c.fillText(tesMaxInst > 0 ? `ТЕЦ ${Math.round(baseAvail.tes)}/${tesMaxInst}` : 'ТЕЦ —', x, y + 17);
      }
    });

    // --- ГПУ (3D Gas Turbine Enclosures) ---
    drawList.push({
      y: gpuPos.y,
      draw: () => {
        const { x, y } = gpuPos;
        const activeGpu = st.gpuMW > 0.2 && !isBlackout;
        if (activeGpu) drawGlowPool(c, x, y + 2, 20, 'rgba(168, 85, 247, 0.28)');
        drawIsoBox(c, x - 6, y, 8, 4, 9, { left: '#2a2442', right: '#19152b', roof: '#3b335c' }, { rim: gpuFault ? '#ef4444' : activeGpu ? '#c084fc' : 'rgba(148,163,184,0.22)' });
        drawIsoBox(c, x + 7, y + 2, 8, 4, 9, { left: '#2a2442', right: '#19152b', roof: '#3b335c' }, { rim: gpuFault ? '#ef4444' : activeGpu ? '#c084fc' : 'rgba(148,163,184,0.22)' });
        c.fillStyle = gpuFault ? '#fca5a5' : activeGpu ? '#d8b4fe' : '#64748b';
        c.font = '800 7.5px monospace'; c.textAlign = 'center';
        c.fillText(`ГПУ ${Math.round(st.gpuMW)}`, x, y + 14);
      }
    });

    // --- Substations Пн & Пд (3D Transformer Yards + Pylons) ---
    const addSubstation = (key, pos, col) => {
      const ratio = st.hubs[key].loadMW / Math.max(1, getEffectiveHubLimit(key));
      const over = ratio >= 0.88 || st.hubs[key].tripLeftH > 0;
      drawList.push({
        y: pos.y,
        draw: () => {
          const { x, y } = pos;
          drawGlowPool(c, x, y, 18, over ? 'rgba(239,68,68,0.34)' : (key === 'N' ? 'rgba(6,182,212,0.24)' : 'rgba(168,85,247,0.24)'));
          drawIsoBox(c, x, y, 10, 5, 7, { left: '#1f2e42', right: '#121b28', roof: '#2a3d54' }, { rim: over ? '#ef4444' : col });
          // Lattice pylon rising from substation
          c.strokeStyle = over ? '#f87171' : 'rgba(203,213,225,0.6)';
          c.lineWidth = 1.0;
          c.beginPath();
          c.moveTo(x - 4, y - 7); c.lineTo(x, y - 24); c.lineTo(x + 4, y - 7);
          c.moveTo(x - 6, y - 19); c.lineTo(x + 6, y - 19);
          c.stroke();
          c.fillStyle = over ? '#ef4444' : col;
          c.beginPath(); c.arc(x, y - 25, 2.3, 0, Math.PI * 2); c.fill();
          c.font = '800 7.5px monospace'; c.textAlign = 'center';
          c.fillText(key === 'N' ? 'Пн' : 'Пд', x, y + 12);
        }
      });
    };
    addSubstation('N', pnPos, '#06b6d4');
    addSubstation('S', pdPos, '#a855f7');

    // --- City Districts & Factories (Mapped spatially to North Bank / South Bank!) ---
    const feeders = st.feeders || [];
    const offQs = getOffQueues();
    refs.hitNodes = [];
    let highlightLabel = null;

    // Clean spatial map slots so 6..14 buildings sit naturally on North & South banks without colliding
    const northSlots = [
      { x: 0.52, y: 0.22 }, { x: 0.68, y: 0.19 }, { x: 0.84, y: 0.25 },
      { x: 0.58, y: 0.34 }, { x: 0.74, y: 0.34 }, { x: 0.90, y: 0.38 },
      { x: 0.48, y: 0.14 }
    ];
    const southSlots = [
      { x: 0.50, y: 0.68 }, { x: 0.66, y: 0.66 }, { x: 0.84, y: 0.70 },
      { x: 0.58, y: 0.84 }, { x: 0.74, y: 0.84 }, { x: 0.90, y: 0.82 },
      { x: 0.44, y: 0.84 }
    ];
    let nIdx = 0, sIdx = 0;

    feeders.forEach((f, idx) => {
      const slot = f.hub === 'N'
        ? northSlots[nIdx++ % northSlots.length]
        : southSlots[sIdx++ % southSlots.length];
      const bx = w * slot.x;
      const by = h * slot.y;

      const isConstructing = !!f.constructing;
      const hubTripped = st.hubs[f.hub].tripLeftH > 0;
      const isOut = !isConstructing && (f.outageLeftH > 0 || hubTripped);
      const isPartial = isOut && f.outagePartial;
      const isMicro = !isConstructing && f.microOutageLeftH > 0 && !isOut;
      const isPlannedGpv = !isConstructing && !f.on && !isOut && !isMicro && getFeederQueues(f).length > 0 && isFeederInQueues(f, offQs) && f.manualOverride === null;
      const isOvertime = !isConstructing && f.on && (!isOut || isPartial) && !isMicro && f.overtime && f.overtime.active && f.overtime.currentBonus > 0.02;
      const isDr = !isConstructing && f.drLeftH > 0;
      const isFrost = !isConstructing && f.freezeH > 0.5;
      const lit = !isConstructing && !isBlackout && f.on && (!isOut || isPartial) && !isMicro;
      const isHl = highlightedId === f.id;

      refs.hitNodes.push({ id: f.id, x: bx, y: by - 12 });

      if (isHl) {
        highlightLabel = {
          x: clamp(bx, 54, w - 54),
          y: Math.max(16, by - 36),
          text: `${f.name} • ${isConstructing ? 'БУД' : isOut ? 'АВАРІЯ' : lit ? f.actualMW.toFixed(0) + ' МВт' : isPlannedGpv ? 'ГПВ' : 'ВИМК'}`
        };
      }

      drawList.push({
        y: by,
        draw: () => {
          // Warm ground light pool when powered (at dusk/night it looks super atmospheric!)
          if (lit) {
            const glowCol = isDr ? 'rgba(6, 182, 212, 0.26)'
              : isOvertime ? 'rgba(168, 85, 247, 0.28)'
              : f.id === 'hosp' ? 'rgba(125, 211, 252, 0.26)'
              : 'rgba(251, 191, 36, 0.24)';
            drawGlowPool(c, bx, by + 2, 24, glowCol);
          }

          if (isConstructing) {
            // 3D Foundation slab + rising concrete core + tower crane
            drawIsoBox(c, bx, by, 13, 6.5, 7, { left: '#283548', right: '#1a2332', roof: '#334155' }, { rim: 'rgba(56,189,248,0.6)' });
            c.strokeStyle = '#f59e0b'; c.lineWidth = 1.3;
            c.beginPath();
            c.moveTo(bx + 5, by - 7); c.lineTo(bx + 5, by - 26);
            c.moveTo(bx - 8, by - 24); c.lineTo(bx + 14, by - 24);
            c.stroke();
            if (Math.sin(phase * 5 + idx) > 0) {
              c.fillStyle = '#ef4444';
              c.beginPath(); c.arc(bx + 5, by - 26, 2, 0, Math.PI * 2); c.fill();
            }
          } else if (f.id === 'hosp') {
            // 3D Hospital Campus with red cross on roof
            drawIsoBox(c, bx, by, 14, 7, 16, {
              left: lit ? '#3a4b63' : '#1b2432', leftTop: lit ? '#4b607d' : '#232e40',
              right: lit ? '#243144' : '#111722', roof: lit ? '#526782' : '#263244'
            }, { windows: true, lit, seed: idx + 11, winCol: '#bae6fd', winColR: '#7dd3fc', hl: isHl, rim: isHl ? '#38bdf8' : 'rgba(226,232,240,0.3)' });
            // Glowing red medical cross on roof
            c.fillStyle = lit ? '#ef4444' : '#7f1d1d';
            c.fillRect(bx - 1.4, by - 19, 2.8, 6.5);
            c.fillRect(bx - 3.6, by - 17, 7.2, 2.4);
          } else if (f.id === 'water') {
            // 3D Pumping house + spherical water tower
            drawIsoBox(c, bx - 4, by + 2, 10, 5, 10, { left: '#2a3d54', right: '#192636', roof: '#37506c' }, { windows: true, lit, seed: idx + 19, winCol: '#67e8f9', hl: isHl });
            c.fillStyle = '#334155'; c.fillRect(bx + 5, by - 14, 3, 14);
            const wg = c.createRadialGradient(bx + 5, by - 18, 1, bx + 6.5, by - 17, 6.5);
            wg.addColorStop(0, lit ? '#38bdf8' : '#334155'); wg.addColorStop(1, '#0f172a');
            c.fillStyle = wg;
            c.beginPath(); c.arc(bx + 6.5, by - 17, 6.2, 0, Math.PI * 2); c.fill();
          } else if (f.type === 'contract' || f.type === 'biz') {
            // 3D Industrial Factory Complex (main hall + annex + stack)
            drawIsoBox(c, bx - 3, by + 2, 16, 8, 13, {
              left: lit ? '#2d374c' : '#161c28', leftTop: lit ? '#3c4964' : '#1d2534',
              right: lit ? '#1c2333' : '#0f141e', roof: isDr ? '#164e63' : isOvertime ? '#3b1d5e' : '#334155'
            }, { windows: true, lit, seed: idx + 31, winCol: isDr ? '#67e8f9' : isOvertime ? '#d8b4fe' : '#fde68a', hvac: true, hl: isHl, rim: isHl ? '#38bdf8' : isDr ? '#06b6d4' : undefined });
            // Industrial chimney
            c.fillStyle = '#475569';
            c.fillRect(bx + 8, by - 22, 3.2, 16);
            if (lit) drawSmoke(c, bx + 9.5, by - 23, phase + idx, 3, false, 0.55);
          } else {
            // 3D Multi-Tower Residential Complex (ЖК: 2 staggered isometric towers!)
            const h1 = 22 + Math.round(hash(idx * 13) * 10);
            const h2 = 15 + Math.round(hash(idx * 29) * 8);
            const baseCol = {
              left: lit ? '#2b394e' : '#141b28', leftTop: lit ? '#384a63' : '#1a2333',
              right: lit ? '#1a2434' : '#0c111b', roof: isFrost ? '#38bdf8' : (lit ? '#3e5069' : '#1f293a')
            };
            // Back tower
            drawIsoBox(c, bx - 5, by - 2, 10, 5, h1, baseCol, {
              windows: true, lit, partial: isPartial, candle: !isBlackout && !lit && f.type === 'res',
              phase, seed: idx * 7 + 1, hvac: true, hl: isHl, rim: isHl ? '#38bdf8' : undefined
            });
            // Front shorter tower
            drawIsoBox(c, bx + 6, by + 3, 9, 4.5, h2, baseCol, {
              windows: true, lit, partial: isPartial, candle: !isBlackout && !lit && f.type === 'res',
              phase, seed: idx * 7 + 5, hl: isHl, rim: isHl ? '#38bdf8' : undefined
            });
          }

          // Outage / Repair Fire & Sparks
          if (isOut || isMicro) {
            drawSmoke(c, bx, by - 18, phase + idx, 4, true, 0.85);
            drawFire(c, bx, by - 10, phase + idx, isPartial ? 0.65 : 0.9);
          }
        }
      });
    });

    // Sort all 3D buildings by ground Y so closer buildings overlap farther ones naturally
    drawList.sort((a, b) => a.y - b.y);
    for (let i = 0; i < drawList.length; i++) drawList[i].draw();

    // 4. Atmospheric Day / Sunset / Night Lighting Overlay
    if (isBlackout) {
      c.fillStyle = 'rgba(3, 6, 14, 0.52)';
      c.fillRect(0, 0, w, h);
    } else if (isNight) {
      c.fillStyle = 'rgba(4, 9, 24, 0.34)';
      c.fillRect(0, 0, w, h);
    } else if (isSunset) {
      const sg = c.createLinearGradient(0, 0, w, h);
      sg.addColorStop(0, 'rgba(245, 158, 11, 0.14)');
      sg.addColorStop(1, 'rgba(88, 28, 135, 0.14)');
      c.fillStyle = sg;
      c.fillRect(0, 0, w, h);
    } else if (st.weatherIdx === 0) {
      const dg = c.createLinearGradient(0, 0, w, h);
      dg.addColorStop(0, 'rgba(254, 240, 138, 0.06)');
      dg.addColorStop(1, 'rgba(56, 189, 248, 0.04)');
      c.fillStyle = dg;
      c.fillRect(0, 0, w, h);
    }

    // 5. Weather Precipitation (Snow in Winter / Rain in Storm)
    if (st.temp < 0 || st.seasonIdx === 3) {
      c.fillStyle = 'rgba(226, 232, 240, 0.68)';
      for (let i = 0; i < 28; i++) {
        const sx = ((hash(i * 17) * w + phase * 10 + Math.sin(phase + i) * 6) % w + w) % w;
        const sy = (hash(i * 23) * h + phase * 18) % h;
        c.beginPath(); c.arc(sx, sy, 1.3, 0, Math.PI * 2); c.fill();
      }
    } else if (st.weatherIdx === 2) {
      c.strokeStyle = 'rgba(148, 163, 184, 0.34)';
      c.lineWidth = 0.9;
      for (let i = 0; i < 26; i++) {
        const rx = ((hash(i * 13) * w - phase * 22) % w + w) % w;
        const ry = (hash(i * 29) * h + phase * 65) % h;
        c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx - 3, ry + 8); c.stroke();
      }
    }

    // 6. Clean Floating Pill ONLY for the Highlighted Building
    if (highlightLabel) {
      c.font = '700 8.5px sans-serif';
      const tw = c.measureText(highlightLabel.text).width + 14;
      c.fillStyle = 'rgba(7, 11, 18, 0.92)';
      c.strokeStyle = 'rgba(56, 189, 248, 0.78)';
      c.lineWidth = 1.1;
      c.beginPath();
      if (c.roundRect) c.roundRect(highlightLabel.x - tw / 2, highlightLabel.y - 8, tw, 16, 6);
      else c.rect(highlightLabel.x - tw / 2, highlightLabel.y - 8, tw, 16);
      c.fill(); c.stroke();
      c.fillStyle = '#e0f2fe';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(highlightLabel.text, highlightLabel.x, highlightLabel.y + 0.5);
    }

    // 7. Blackout Banner
    if (isBlackout) {
      c.fillStyle = 'rgba(127, 29, 29, 0.80)';
      c.fillRect(w * 0.5 - 56, 10, 112, 18);
      c.fillStyle = '#fecaca';
      c.font = '800 8.5px monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('⚡ БЛЕКАУТ • 0 МВт', w * 0.5, 19);
    }
  }

  window.CityDiorama = { draw: drawCityDiorama };
})();
