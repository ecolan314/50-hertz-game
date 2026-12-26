// 50 ГЕРЦ: Економіка дефіциту (v2.9.0) — Illustrated Isometric City Engine (Terrain + 14 SVG Assets + Dynamic FX)
'use strict';

(function () {
  function hash(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  // Preload all 15 visual assets from ./assets/
  const ASSET_FILES = {
    terrain:       './assets/city_terrain.jpg',
    aes:           './assets/plant_aes.svg',
    aes_blueprint: './assets/plant_aes_blueprint.svg',
    tes:           './assets/plant_tes.svg',
    ges:           './assets/plant_ges.svg',
    gpu:           './assets/plant_gpu.svg',
    substation:    './assets/substation.svg',
    pylon_relay:   './assets/pylon_relay.svg',
    hospital:      './assets/bldg_hospital.svg',
    water:         './assets/bldg_water.svg',
    heat:          './assets/bldg_heat.svg',
    factory:       './assets/bldg_factory.svg',
    residential:   './assets/bldg_residential.svg',
    construction:  './assets/bldg_construction.svg',
    transport:     './assets/bldg_transport.svg'
  };

  const imgs = Object.create(null);
  Object.keys(ASSET_FILES).forEach(k => {
    const im = new Image();
    im.decoding = 'async';
    im.src = ASSET_FILES[k];
    imgs[k] = im;
  });

  function isReady(im) {
    return im && im.complete && im.naturalWidth > 0;
  }

  function drawGlow(c, x, y, rx, ry, rgba0) {
    c.save();
    c.translate(x, y);
    c.scale(1, ry / Math.max(1, rx));
    const g = c.createRadialGradient(0, 0, 1, 0, 0, rx);
    g.addColorStop(0, rgba0);
    g.addColorStop(0.55, rgba0.replace(/[\d.]+\)$/, m => (parseFloat(m) * 0.35).toFixed(3) + ')'));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, rx, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  function drawVolumetricPlume(c, x, y, phase, count, opts) {
    const o = opts || {};
    const sc = o.scale || 1;
    const isDark = !!o.dark;
    const isSteam = !!o.steam;
    for (let i = 0; i < count; i++) {
      const t = (phase * (o.speed || 0.38) + i / count) % 1;
      const wind = (t * t * 22 + t * 8) * sc;
      const turb = Math.sin(phase * 1.9 + i * 2.3) * 2.8 * t * sc;
      const px = x + wind + turb;
      const py = y - t * (o.rise || 30) * sc;
      const r = (2.2 + t * (o.spread || 6.8)) * sc;
      const fade = Math.sin(t * Math.PI) * (1 - t * 0.35);
      const alpha = clamp(fade * (isDark ? 0.62 : isSteam ? 0.46 : 0.34), 0, 0.75);
      c.fillStyle = isDark
        ? `rgba(26, 30, 40, ${alpha.toFixed(3)})`
        : isSteam
        ? `rgba(238, 246, 255, ${alpha.toFixed(3)})`
        : `rgba(195, 210, 228, ${alpha.toFixed(3)})`;
      c.beginPath(); c.arc(px, py, r, 0, Math.PI * 2); c.fill();
    }
  }

  function drawFireFX(c, x, y, phase, scale) {
    const s = scale || 1;
    drawGlow(c, x, y + 4 * s, 30 * s, 16 * s, 'rgba(239, 68, 68, 0.52)');
    // Tongues of flame
    const layers = [
      { col: 'rgba(220, 38, 38, 0.92)', h: 16, w: 6.8, off: 0 },
      { col: 'rgba(249, 115, 22, 0.95)', h: 12, w: 4.8, off: 1.7 },
      { col: 'rgba(254, 240, 138, 0.95)', h: 7.5, w: 2.6, off: 3.3 }
    ];
    layers.forEach((L, idx) => {
      const flick = Math.sin(phase * 13 + L.off) * 2.6 * s;
      const sway = Math.cos(phase * 9 + idx * 2.1) * 1.9 * s;
      c.fillStyle = L.col;
      c.beginPath();
      c.moveTo(x - L.w * s, y);
      c.quadraticCurveTo(x - L.w * 0.45 * s, y - L.h * 0.55 * s, x + sway, y - L.h * s + flick);
      c.quadraticCurveTo(x + L.w * 0.45 * s, y - L.h * 0.55 * s, x + L.w * s, y);
      c.closePath();
      c.fill();
    });
    // Rising glowing embers
    for (let e = 0; e < 5; e++) {
      const et = (phase * 1.7 + e * 0.2) % 1;
      const ex = x + Math.sin(phase * 5 + e * 4) * 6 * s + et * 8 * s;
      const ey = y - 6 * s - et * 20 * s;
      c.fillStyle = `rgba(253, 224, 71, ${(1 - et).toFixed(2)})`;
      c.fillRect(ex, ey, 1.6 * s, 1.6 * s);
    }
  }

  function drawPowerCable(c, x1, y1, x2, y2, sag, col, active, phase, seed) {
    const mx = (x1 + x2) * 0.5;
    const my = (y1 + y2) * 0.5 + sag;
    c.strokeStyle = col;
    c.lineWidth = active ? 1.15 : 0.75;
    c.beginPath();
    c.moveTo(x1, y1);
    c.quadraticCurveTo(mx, my, x2, y2);
    c.stroke();

    if (active) {
      for (let p = 0; p < 2; p++) {
        const t = (phase * 0.48 + seed + p * 0.5) % 1;
        const omt = 1 - t;
        const px = omt * omt * x1 + 2 * omt * t * mx + t * t * x2;
        const py = omt * omt * y1 + 2 * omt * t * my + t * t * y2;
        c.fillStyle = '#fef08a';
        c.beginPath(); c.arc(px, py, 1.6, 0, Math.PI * 2); c.fill();
      }
    }
  }

  function drawLabelPill(c, x, y, text, fg, borderCol) {
    c.font = '800 7.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    const tw = c.measureText(text).width + 9;
    c.fillStyle = 'rgba(7, 11, 19, 0.82)';
    c.strokeStyle = borderCol || 'rgba(148, 163, 184, 0.28)';
    c.lineWidth = 0.9;
    c.beginPath();
    if (c.roundRect) c.roundRect(x - tw / 2, y - 6, tw, 12, 4);
    else c.rect(x - tw / 2, y - 6, tw, 12);
    c.fill(); c.stroke();
    c.fillStyle = fg || '#e2e8f0';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, x, y + 0.5);
  }

  // Draw isometric window grid mapped onto a parallelogram face (x0,y0)->(x1,y1) top edge with height drop dh
  function drawFaceWindows(c, x0, y0, x1, y1, dh, rows, cols, fnColor) {
    for (let r = 0; r < rows; r++) {
      const vr = (r + 0.45) / rows;
      for (let k = 0; k < cols; k++) {
        const uk0 = (k + 0.22) / cols;
        const uk1 = (k + 0.72) / cols;
        const colStr = fnColor(r, k);
        if (!colStr) continue;
        const wx0 = lerp(x0, x1, uk0), wy0 = lerp(y0, y1, uk0) + vr * dh;
        const wx1 = lerp(x0, x1, uk1), wy1 = lerp(y0, y1, uk1) + vr * dh;
        const wh = Math.max(1.6, (dh / rows) * 0.48);
        c.fillStyle = colStr;
        c.beginPath();
        c.moveTo(wx0, wy0);
        c.lineTo(wx1, wy1);
        c.lineTo(wx1, wy1 + wh);
        c.lineTo(wx0, wy0 + wh);
        c.closePath();
        c.fill();
      }
    }
  }

  function drawCityDiorama(c, w, h, st, phase, highlightedId, refs) {
    const isBlackout = st.blackoutRealLeft > 0;
    const hr = ((st.hour % 24) + 24) % 24;
    const isNight = hr >= 20 || hr < 5.5;
    const isSunset = (hr >= 17.2 && hr < 20) || (hr >= 5.5 && hr < 7.8);
    const isDay = !isNight && !isSunset;
    const baseAvail = getAvailableBaseBreakdown();
    const tesMaxInst = Math.round(getTesMaxMW());

    // 1. Compute locked cover transform for city_terrain.jpg (1344x756 = 16:9)
    const bgIm = imgs.terrain;
    const natW = isReady(bgIm) ? bgIm.naturalWidth : 1344;
    const natH = isReady(bgIm) ? bgIm.naturalHeight : 756;
    const scale = Math.max(w / natW, h / natH);
    const imgW = natW * scale;
    const imgH = natH * scale;
    const imgX = (w - imgW) * 0.5;
    const imgY = (h - imgH) * 0.5;
    const tx = u => imgX + u * imgW;
    const ty = v => imgY + v * imgH;
    // Sprite scale normalized to a 520px reference width
    const sp = clamp(imgW / 520, 0.56, 1.35);

    if (isReady(bgIm)) {
      c.drawImage(bgIm, imgX, imgY, imgW, imgH);
    } else {
      c.fillStyle = '#111b27';
      c.fillRect(0, 0, w, h);
    }

    // Subtle time-of-day grade on the terrain BEFORE emissive lights so lit windows & fires pop!
    if (isBlackout) {
      c.fillStyle = 'rgba(2, 5, 12, 0.62)';
      c.fillRect(0, 0, w, h);
    } else if (isNight) {
      c.fillStyle = 'rgba(3, 8, 20, 0.34)';
      c.fillRect(0, 0, w, h);
    } else if (isSunset) {
      const sg = c.createLinearGradient(0, 0, w, h);
      sg.addColorStop(0, 'rgba(245, 158, 11, 0.14)');
      sg.addColorStop(0.6, 'rgba(190, 65, 55, 0.10)');
      sg.addColorStop(1, 'rgba(30, 20, 60, 0.18)');
      c.fillStyle = sg;
      c.fillRect(0, 0, w, h);
    } else if (isDay && st.weatherIdx === 0) {
      c.fillStyle = 'rgba(186, 230, 253, 0.08)';
      c.fillRect(0, 0, w, h);
    }

    // 2. Animated River Water Shimmer along the painted river curve
    const riverPts = [
      [0.29, 0.05], [0.34, 0.18], [0.43, 0.29], [0.51, 0.43],
      [0.62, 0.53], [0.76, 0.60], [0.91, 0.64]
    ];
    for (let i = 0; i < riverPts.length - 1; i++) {
      const p0 = riverPts[i], p1 = riverPts[i + 1];
      for (let k = 0; k < 2; k++) {
        const rt = (phase * 0.22 + k * 0.5 + i * 0.17) % 1;
        const rx = tx(lerp(p0[0], p1[0], rt));
        const ry = ty(lerp(p0[1], p1[1], rt));
        c.strokeStyle = isSunset ? 'rgba(251, 191, 36, 0.22)' : 'rgba(125, 211, 252, 0.18)';
        c.lineWidth = 1.2 * sp;
        c.beginPath();
        c.moveTo(rx - 4 * sp, ry - 1.5 * sp);
        c.lineTo(rx + 4 * sp, ry + 1.5 * sp);
        c.stroke();
      }
    }

    // 3. Moving Cars with Headlight Cones along the exact painted Bridge Boulevard & Cross-Avenues!
    if (!isBlackout) {
      const drawTrafficLane = (u1, v1, u2, v2, count, speed, offsetSeed) => {
        const x1 = tx(u1), y1 = ty(v1), x2 = tx(u2), y2 = ty(v2);
        const ang = Math.atan2(y2 - y1, x2 - x1);
        for (let i = 0; i < count; i++) {
          const t = (phase * speed + i / count + offsetSeed) % 1;
          const cx = lerp(x1, x2, t);
          const cy = lerp(y1, y2, t);
          c.save();
          c.translate(cx, cy);
          c.rotate(ang);
          // Warm headlight cone
          if (isNight || isSunset) {
            const hg = c.createLinearGradient(0, 0, 12 * sp, 0);
            hg.addColorStop(0, 'rgba(254, 240, 138, 0.48)');
            hg.addColorStop(1, 'rgba(254, 240, 138, 0)');
            c.fillStyle = hg;
            c.beginPath();
            c.moveTo(1, -1.2 * sp); c.lineTo(12 * sp, -3.5 * sp); c.lineTo(12 * sp, 3.5 * sp); c.lineTo(1, 1.2 * sp);
            c.closePath(); c.fill();
          }
          // Car body + head/tail lights
          c.fillStyle = '#334155';
          c.fillRect(-2.6 * sp, -1.3 * sp, 5.2 * sp, 2.6 * sp);
          c.fillStyle = '#fef08a';
          c.fillRect(2.0 * sp, -1.1 * sp, 1.1 * sp, 2.2 * sp);
          c.fillStyle = '#ef4444';
          c.fillRect(-3.0 * sp, -1.0 * sp, 0.9 * sp, 2.0 * sp);
          c.restore();
        }
      };
      // Main Bridge Boulevard (both directions!)
      drawTrafficLane(0.27, 0.89, 0.95, 0.17, 5, 0.065, 0.0);
      drawTrafficLane(0.94, 0.19, 0.28, 0.91, 4, 0.058, 0.37);
      // North Bank Cross-Boulevard
      drawTrafficLane(0.46, 0.03, 0.97, 0.54, 3, 0.052, 0.15);
      // South Bank Cross-Avenue
      drawTrafficLane(0.48, 0.72, 0.76, 0.98, 2, 0.060, 0.62);
    }

    // 4. Exact Locked Map Coordinates on city_terrain.jpg (framed inside safe viewport band)
    const aesPos  = { x: tx(0.112), y: ty(0.258) };
    const tesPos  = { x: tx(0.124), y: ty(0.525) };
    const gpuPos  = { x: tx(0.146), y: ty(0.782) };
    const gesPos  = { x: tx(0.308), y: ty(0.198) };

    // All 4 painted concrete pylon footings along the utility corridor!
    const pnPos   = { x: tx(0.368), y: ty(0.332) };
    const rel1Pos = { x: tx(0.368), y: ty(0.505) };
    const pdPos   = { x: tx(0.368), y: ty(0.684) };
    const rel2Pos = { x: tx(0.368), y: ty(0.855) };

    refs.hitPlants = [
      { id: 'aes', x: aesPos.x, y: aesPos.y - 12 * sp },
      { id: 'tes', x: tesPos.x, y: tesPos.y - 14 * sp },
      { id: 'ges', x: gesPos.x, y: gesPos.y - 8 * sp },
      { id: 'gpu', x: gpuPos.x, y: gpuPos.y - 8 * sp }
    ];
    refs.hitHubs = [
      { key: 'N', x: pnPos.x, y: pnPos.y - 14 * sp },
      { key: 'S', x: pdPos.x, y: pdPos.y - 14 * sp }
    ];

    const aesBuilt = st.aesBlocks.some(b => b.built);
    const aesBuilding = st.aesBlocks.some(b => !b.built && b.buildLeftH > 0);
    const aesFault = st.aesBlocks.some(b => b.built && (b.pprLeftH > 0 || b.lockoutH > 0 || b.blackStartLeftH > 0));
    const tesFault = st.tes.maintLeftH > 0 || st.tes.emergency || hasEmergency('tes_fire');
    const tesFire = hasEmergency('tes_fire') || st.tes.emergency;
    const gesFault = hasEmergency('hydro_drop') || (typeof st.ges.reservoirPct === 'number' && st.ges.reservoirPct < 15);
    const gpuFault = hasEmergency('gas_pipe');

    const drawList = [];

    // Helper to draw a preloaded SVG sprite centered at ground anchor (ax, ay)
    function drawSprite(im, ax, ay, wRef, hRef, anchorYRatio, alpha) {
      if (!isReady(im)) return null;
      const dw = wRef * sp;
      const dh = hRef * sp;
      const dx = ax - dw * 0.5;
      const dy = ay - dh * (anchorYRatio || 0.78);
      if (alpha !== undefined && alpha < 1) {
        c.save(); c.globalAlpha = alpha;
        c.drawImage(im, dx, dy, dw, dh);
        c.restore();
      } else {
        c.drawImage(im, dx, dy, dw, dh);
      }
      return {
        dx, dy, dw, dh,
        sx: dw / (im.naturalWidth || wRef),
        sy: dh / (im.naturalHeight || hRef)
      };
    }

    // --- АЕС ---
    drawList.push({
      y: aesPos.y,
      draw: () => {
        const activeAes = aesBuilt && baseAvail.aes > 0.2 && !isBlackout;
        if (activeAes) drawGlow(c, aesPos.x, aesPos.y, 44 * sp, 22 * sp, 'rgba(251, 191, 36, 0.26)');
        if (aesBuilt) {
          const box = drawSprite(imgs.aes, aesPos.x, aesPos.y, 96, 86, 0.77);
          if (box && activeAes) {
            // Billowing white cooling-tower vapor plumes from both throats
            drawVolumetricPlume(c, box.dx + 46 * box.sx, box.dy + 31 * box.sy, phase, 6, { steam: true, scale: sp * 1.05, rise: 34, spread: 7.5 });
            drawVolumetricPlume(c, box.dx + 94 * box.sx, box.dy + 23 * box.sy, phase + 0.42, 5, { steam: true, scale: sp * 0.9, rise: 30, spread: 6.5 });
            // Lit turbine hall windows
            c.fillStyle = '#fde68a';
            c.fillRect(box.dx + 92 * box.sx, box.dy + 104 * box.sy, 3 * box.sx, 3 * box.sy);
            c.fillRect(box.dx + 100 * box.sx, box.dy + 100 * box.sy, 3 * box.sx, 3 * box.sy);
          }
          // Blinking aviation dome beacon
          if (box && Math.sin(phase * 4.5) > -0.2) {
            c.fillStyle = aesFault ? '#ef4444' : '#fb923c';
            c.beginPath(); c.arc(box.dx + 75 * box.sx, box.dy + 53 * box.sy, 2.0 * sp, 0, Math.PI * 2); c.fill();
          }
          if (aesFault) drawFireFX(c, aesPos.x, aesPos.y - 8 * sp, phase, 0.8 * sp);
        } else {
          drawSprite(imgs.aes_blueprint, aesPos.x, aesPos.y, 92, 82, 0.77);
          if (aesBuilding) {
            drawSprite(imgs.construction, aesPos.x, aesPos.y, 68, 72, 0.80);
          }
        }
        drawLabelPill(
          c, aesPos.x, aesPos.y + 16 * sp,
          aesBuilt ? `АЕС ${Math.round(baseAvail.aes)}` : (aesBuilding ? 'АЕС БУД' : 'АЕС —'),
          aesFault ? '#fca5a5' : aesBuilt ? '#fcd34d' : '#94a3b8',
          aesFault ? 'rgba(239,68,68,0.65)' : aesBuilt ? 'rgba(245,158,11,0.45)' : undefined
        );
      }
    });

    // --- ГЕС (Dam across upper concrete river channel) ---
    drawList.push({
      y: gesPos.y,
      draw: () => {
        const activeGes = baseAvail.ges > 0.2 && !isBlackout;
        const box = drawSprite(imgs.ges, gesPos.x, gesPos.y, 82, 68, 0.72);
        if (box && activeGes) {
          drawGlow(c, gesPos.x - 6 * sp, gesPos.y + 6 * sp, 26 * sp, 14 * sp, 'rgba(56, 189, 248, 0.32)');
          // Animated foaming whitewater spillway jets pouring down the 4 dam chutes
          for (let g = 0; g < 4; g++) {
            const gx = box.dx + (31 + g * 12) * box.sx;
            const gy = box.dy + (62 + g * 6) * box.sy;
            for (let d = 0; d < 3; d++) {
              const ft = (phase * 2.6 + g * 0.25 + d * 0.33) % 1;
              const fx = gx - ft * 9 * box.sx;
              const fy = gy + ft * 13 * box.sy;
              c.fillStyle = `rgba(224, 242, 254, ${(0.82 * (1 - ft * 0.5)).toFixed(2)})`;
              c.beginPath(); c.arc(fx, fy, (1.6 + ft * 1.8) * sp, 0, Math.PI * 2); c.fill();
            }
          }
        }
        drawLabelPill(
          c, gesPos.x - 12 * sp, gesPos.y + 13 * sp,
          `ГЕС ${Math.round(baseAvail.ges)}`,
          gesFault ? '#fca5a5' : '#67e8f9',
          gesFault ? 'rgba(239,68,68,0.65)' : 'rgba(6,182,212,0.45)'
        );
      }
    });

    // --- ТЕЦ (Middle Concrete Pad) ---
    drawList.push({
      y: tesPos.y,
      draw: () => {
        const activeTes = baseAvail.tes > 0.2 && !isBlackout;
        if (activeTes && !tesFire) drawGlow(c, tesPos.x, tesPos.y + 2 * sp, 48 * sp, 24 * sp, 'rgba(251, 146, 60, 0.28)');
        const box = drawSprite(imgs.tes, tesPos.x, tesPos.y, 102, 95, 0.77);
        if (box) {
          // Glowing furnace & boiler house windows
          if (activeTes || tesFire) {
            const wCol = tesFire ? '#ef4444' : '#fb923c';
            drawFaceWindows(c, box.dx + 45 * box.sx, box.dy + 72 * box.sy, box.dx + 76 * box.sx, box.dy + 88 * box.sy, 24 * box.sy, 2, 3, () => wCol);
            drawFaceWindows(c, box.dx + 80 * box.sx, box.dy + 88 * box.sy, box.dx + 113 * box.sx, box.dy + 71 * box.sy, 24 * box.sy, 2, 3, () => wCol);
          }
          // Twin chimney smoke plumes
          if (activeTes && !tesFire) {
            drawVolumetricPlume(c, box.dx + 63 * box.sx, box.dy + 13 * box.sy, phase, 6, { scale: sp * 0.95, rise: 34, spread: 6.8 });
            drawVolumetricPlume(c, box.dx + 89 * box.sx, box.dy + 19 * box.sy, phase + 0.48, 5, { scale: sp * 0.85, rise: 30, spread: 6.0 });
          }
          if (tesFire) {
            drawVolumetricPlume(c, tesPos.x, tesPos.y - 22 * sp, phase * 1.35, 7, { dark: true, scale: sp * 1.25, rise: 42, spread: 9.0 });
            drawFireFX(c, tesPos.x + 2 * sp, tesPos.y - 8 * sp, phase, 1.15 * sp);
          }
        }
        drawLabelPill(
          c, tesPos.x, tesPos.y + 19 * sp,
          tesMaxInst > 0 ? `ТЕЦ ${Math.round(baseAvail.tes)}/${tesMaxInst}` : 'ТЕЦ —',
          tesFault ? '#fca5a5' : activeTes ? '#fdba74' : '#94a3b8',
          tesFault ? 'rgba(239,68,68,0.7)' : 'rgba(251,146,60,0.45)'
        );
      }
    });

    // --- ГПУ (Bottom-Left Concrete Pad) ---
    drawList.push({
      y: gpuPos.y,
      draw: () => {
        const activeGpu = st.gpuMW > 0.2 && !isBlackout;
        if (activeGpu) drawGlow(c, gpuPos.x, gpuPos.y + 2 * sp, 34 * sp, 18 * sp, 'rgba(168, 85, 247, 0.30)');
        const box = drawSprite(imgs.gpu, gpuPos.x, gpuPos.y, 82, 62, 0.74);
        if (box && activeGpu) {
          // Glowing purple container status LEDs & light exhaust wisps
          [[-4, -10], [11, -3], [26, 4]].forEach((off, idx) => {
            c.fillStyle = '#e879f9';
            c.beginPath(); c.arc(box.dx + (46 + off[0]) * box.sx, box.dy + (68 + off[1]) * box.sy, 1.5 * sp, 0, Math.PI * 2); c.fill();
            drawVolumetricPlume(c, box.dx + (58.5 + off[0]) * box.sx, box.dy + (40 + off[1]) * box.sy, phase + idx * 0.33, 3, { scale: sp * 0.5, rise: 16, spread: 3.5 });
          });
        }
        drawLabelPill(
          c, gpuPos.x, gpuPos.y + 12 * sp,
          `ГПУ ${Math.round(st.gpuMW)}`,
          gpuFault ? '#fca5a5' : activeGpu ? '#e9d5ff' : '#94a3b8',
          gpuFault ? 'rgba(239,68,68,0.65)' : activeGpu ? 'rgba(168,85,247,0.5)' : undefined
        );
      }
    });

    // --- Central High-Voltage Corridor: Пн, Relay 1, Пд, Relay 2 ---
    const addSubstation = (key, pos, col) => {
      const ratio = st.hubs[key].loadMW / Math.max(1, getEffectiveHubLimit(key));
      const over = ratio >= 0.88 || st.hubs[key].tripLeftH > 0;
      drawList.push({
        y: pos.y,
        draw: () => {
          drawGlow(c, pos.x, pos.y, 26 * sp, 14 * sp, over ? 'rgba(239,68,68,0.42)' : (key === 'N' ? 'rgba(6,182,212,0.28)' : 'rgba(168,85,247,0.28)'));
          const box = drawSprite(imgs.substation, pos.x, pos.y, 64, 70, 0.80);
          if (box && !isBlackout) {
            // Subtle electric corona / bushing glow
            c.fillStyle = over ? '#ef4444' : col;
            c.beginPath(); c.arc(box.dx + 55 * box.sx, box.dy + 16 * box.sy, (over ? 2.6 : 1.9) * sp, 0, Math.PI * 2); c.fill();
          }
          drawLabelPill(c, pos.x, pos.y + 12 * sp, key === 'N' ? 'Пн' : 'Пд', over ? '#fca5a5' : (key === 'N' ? '#67e8f9' : '#e9d5ff'), over ? 'rgba(239,68,68,0.7)' : undefined);
        }
      });
    };
    addSubstation('N', pnPos, '#06b6d4');
    addSubstation('S', pdPos, '#a855f7');

    drawList.push({ y: rel1Pos.y, draw: () => { drawSprite(imgs.pylon_relay, rel1Pos.x, rel1Pos.y, 48, 56, 0.84); } });
    drawList.push({ y: rel2Pos.y, draw: () => { drawSprite(imgs.pylon_relay, rel2Pos.x, rel2Pos.y, 48, 56, 0.84); } });

    // --- City Districts Mapped Exactly onto North & South Bank Painted Blocks! ---
    const northSlots = [
      { u: 0.655, v: 0.305 }, // N0: Лікарня №4 (bridge approach medical block)
      { u: 0.542, v: 0.215 }, // N1: Водоканал (upper riverfront block — fully visible!)
      { u: 0.825, v: 0.445 }, // N2: ЖК Зарічний (prominent riverfront diamond)
      { u: 0.835, v: 0.265 }, // N3: Масив Оболонь (plaza diamond)
      { u: 0.735, v: 0.205 }, // N4: Квартал Лісовий
      { u: 0.928, v: 0.355 }, // N5: ТРЦ / Дата-Центр
      { u: 0.905, v: 0.215 }  // N6: Зарядний Хаб EV
    ];
    const southSlots = [
      { u: 0.565, v: 0.685 }, // S0: Тепломережа (south bridgehead block)
      { u: 0.848, v: 0.775 }, // S1: Завод Титан (large southeast industrial block)
      { u: 0.672, v: 0.768 }, // S2: ЖК Парковий (central south diamond)
      { u: 0.535, v: 0.818 }, // S3: Електротранспорт (avenue tram depot plaza)
      { u: 0.762, v: 0.828 }, // S4: ЖК Сонячний
      { u: 0.925, v: 0.815 }, // S5: Логістичний Хаб
      { u: 0.928, v: 0.695 }  // S6: Холодокомбінат
    ];

    const feeders = st.feeders || [];
    const offQs = getOffQueues();
    refs.hitNodes = [];
    let highlightLabel = null;
    let nIdx = 0, sIdx = 0;
    const feederCoords = [];

    feeders.forEach((f, idx) => {
      const slot = f.hub === 'N'
        ? northSlots[nIdx++ % northSlots.length]
        : southSlots[sIdx++ % southSlots.length];
      const bx = tx(slot.u);
      const by = ty(slot.v);
      feederCoords.push({ f, bx, by });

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

      refs.hitNodes.push({ id: f.id, x: bx, y: by - 16 * sp });

      if (isHl) {
        highlightLabel = {
          x: clamp(bx, 60, w - 60),
          y: Math.max(16, by - 46 * sp),
          text: `${f.name} • ${isConstructing ? 'БУД' : isOut ? 'АВАРІЯ' : lit ? f.actualMW.toFixed(1) + ' МВт' : isPlannedGpv ? 'ГПВ' : 'ВИМК'}`
        };
      }

      drawList.push({
        y: by,
        draw: () => {
          // Warm Boulevard Streetlight & Window Glow Pool when district has power!
          if (lit) {
            const gCol = isDr ? 'rgba(6, 182, 212, 0.34)'
              : isOvertime ? 'rgba(168, 85, 247, 0.36)'
              : f.id === 'hosp' ? 'rgba(125, 211, 252, 0.32)'
              : 'rgba(251, 191, 36, 0.30)';
            drawGlow(c, bx, by + 2 * sp, 36 * sp, 18 * sp, gCol);
          }

          // Selection ring on ground if highlighted
          if (isHl) {
            c.strokeStyle = '#38bdf8';
            c.lineWidth = 1.6;
            c.beginPath(); c.ellipse(bx, by + 2 * sp, 26 * sp, 12 * sp, 0, 0, Math.PI * 2); c.stroke();
          }

          const bldgAlpha = (!isConstructing && !lit) ? 0.68 : 1.0;

          if (isConstructing) {
            const box = drawSprite(imgs.construction, bx, by, 76, 80, 0.80);
            if (box) {
              // Blinking red crane aviation light & periodic blue welding arc flash!
              if (Math.sin(phase * 5 + idx) > 0) {
                c.fillStyle = '#ef4444';
                c.beginPath(); c.arc(box.dx + 76.6 * box.sx, box.dy + 8 * box.sy, 2.0 * sp, 0, Math.PI * 2); c.fill();
              }
              if (Math.sin(phase * 17 + idx * 3) > 0.86) {
                drawGlow(c, box.dx + 58 * box.sx, box.dy + 74 * box.sy, 12 * sp, 8 * sp, 'rgba(125, 211, 252, 0.75)');
              }
            }
          } else if (f.id === 'hosp') {
            const box = drawSprite(imgs.hospital, bx, by, 78, 75, 0.78, bldgAlpha);
            if (box && lit) {
              drawFaceWindows(c, box.dx + 28 * box.sx, box.dy + 33 * box.sy, box.dx + 62 * box.sx, box.dy + 50 * box.sy, 46 * box.sy, 4, 4,
                (r, k) => hash(r * 7 + k * 13) > 0.15 ? '#e0f2fe' : '#38bdf8');
              drawFaceWindows(c, box.dx + 66 * box.sx, box.dy + 50 * box.sy, box.dx + 98 * box.sx, box.dy + 33 * box.sy, 46 * box.sy, 4, 4,
                (r, k) => hash(r * 11 + k * 17) > 0.18 ? '#bae6fd' : null);
              // Glowing red cross & pulsing green helipad perimeter LEDs
              drawGlow(c, box.dx + 44.5 * box.sx, box.dy + 24 * box.sy, 9 * sp, 9 * sp, 'rgba(239, 68, 68, 0.55)');
            }
          } else if (f.id === 'water') {
            const box = drawSprite(imgs.water, bx, by, 78, 75, 0.79, bldgAlpha);
            if (box && lit) {
              drawFaceWindows(c, box.dx + 52 * box.sx, box.dy + 64 * box.sy, box.dx + 72 * box.sx, box.dy + 74 * box.sy, 16 * box.sy, 1, 2, () => '#7dd3fc');
              c.fillStyle = '#38bdf8';
              c.beginPath(); c.arc(box.dx + 89 * box.sx, box.dy + 28 * box.sy, 1.8 * sp, 0, Math.PI * 2); c.fill();
            }
          } else if (f.id === 'heat') {
            const box = drawSprite(imgs.heat, bx, by, 76, 72, 0.79, bldgAlpha);
            if (box && lit) {
              drawFaceWindows(c, box.dx + 47 * box.sx, box.dy + 58 * box.sy, box.dx + 72 * box.sx, box.dy + 70 * box.sy, 22 * box.sy, 2, 3, () => '#fdba74');
              drawVolumetricPlume(c, box.dx + 68 * box.sx, box.dy + 16 * box.sy, phase + 0.2, 4, { steam: true, scale: sp * 0.65, rise: 22, spread: 4.8 });
              drawVolumetricPlume(c, box.dx + 78 * box.sx, box.dy + 20 * box.sy, phase + 0.7, 3, { steam: true, scale: sp * 0.55, rise: 18, spread: 4.2 });
            }
          } else if (f.type === 'transport') {
            const box = drawSprite(imgs.transport, bx, by, 80, 68, 0.78, bldgAlpha);
            if (box && lit) {
              drawFaceWindows(c, box.dx + 80 * box.sx, box.dy + 68 * box.sy, box.dx + 112 * box.sx, box.dy + 52 * box.sy, 18 * box.sy, 2, 3, () => '#fde68a');
              // Tram headlight glow
              drawGlow(c, box.dx + 31 * box.sx, box.dy + 90 * box.sy, 10 * sp, 6 * sp, 'rgba(254, 240, 138, 0.55)');
            }
          } else if (f.type === 'contract' || f.type === 'biz') {
            const box = drawSprite(imgs.factory, bx, by, 88, 76, 0.79, bldgAlpha);
            if (box && lit) {
              const winC = isDr ? '#67e8f9' : isOvertime ? '#e879f9' : '#fde68a';
              drawFaceWindows(c, box.dx + 24 * box.sx, box.dy + 59 * box.sy, box.dx + 66 * box.sx, box.dy + 80 * box.sy, 22 * box.sy, 2, 4, () => winC);
              drawFaceWindows(c, box.dx + 70 * box.sx, box.dy + 80 * box.sy, box.dx + 112 * box.sx, box.dy + 59 * box.sy, 22 * box.sy, 2, 4, () => winC);
              drawVolumetricPlume(c, box.dx + 102 * box.sx, box.dy + 12 * box.sy, phase + idx * 0.3, 4, { scale: sp * 0.7, rise: 24, spread: 5.0 });
            }
          } else {
            // Detailed Twin High-Rise Residential Complex (ЖК)
            const box = drawSprite(imgs.residential, bx, by, 82, 88, 0.82, bldgAlpha);
            if (box) {
              const pickWin = (r, k, salt) => {
                const s = hash(idx * 131 + r * 19 + k * 29 + salt);
                if (lit) {
                  if (isPartial && r % 2 === 1) return null;
                  if (s < 0.24) return null;
                  return s > 0.85 ? '#bae6fd' : s > 0.55 ? '#fde68a' : '#fbbf24';
                }
                // Darkened GPV / ACHR district: rare tiny flickering candle / powerbank!
                if (!isBlackout && s > 0.91) {
                  const fl = 0.35 + 0.3 * Math.sin(phase * 4.2 + s * 30);
                  return `rgba(251, 146, 60, ${fl.toFixed(2)})`;
                }
                return null;
              };
              // Tower A Left & Right Faces
              drawFaceWindows(c, box.dx + 24 * box.sx, box.dy + 18 * box.sy, box.dx + 52 * box.sx, box.dy + 32 * box.sy, 84 * box.sy, 7, 3, (r, k) => pickWin(r, k, 1));
              drawFaceWindows(c, box.dx + 56 * box.sx, box.dy + 32 * box.sy, box.dx + 80 * box.sx, box.dy + 20 * box.sy, 84 * box.sy, 7, 3, (r, k) => pickWin(r, k, 2));
              // Tower B Left & Right Faces
              drawFaceWindows(c, box.dx + 60 * box.sx, box.dy + 54 * box.sy, box.dx + 83 * box.sx, box.dy + 66 * box.sy, 64 * box.sy, 5, 3, (r, k) => pickWin(r, k, 3));
              drawFaceWindows(c, box.dx + 87 * box.sx, box.dy + 66 * box.sy, box.dx + 108 * box.sx, box.dy + 55 * box.sy, 64 * box.sy, 5, 2, (r, k) => pickWin(r, k, 4));
            }
          }

          // Frost roof sheen in freezing risk
          if (isFrost) {
            drawGlow(c, bx, by - 22 * sp, 18 * sp, 10 * sp, 'rgba(125, 211, 252, 0.45)');
          }
          // Outage / Micro-outage Fire & Smoke!
          if (isOut || isMicro) {
            drawVolumetricPlume(c, bx, by - 24 * sp, phase * 1.3 + idx, 5, { dark: true, scale: sp * 0.9, rise: 30, spread: 6.5 });
            drawFireFX(c, bx, by - 14 * sp, phase + idx, (isPartial ? 0.65 : 0.92) * sp);
          }
        }
      });
    });

    // Sort all 3D sprites back-to-front by ground Y!
    drawList.sort((a, b) => a.y - b.y);
    for (let i = 0; i < drawList.length; i++) drawList[i].draw();

    // 5. Overhead High-Voltage Power Lines (drawn cleanly from plants -> corridor pylons -> highlighted building)
    const pyTop = 26 * sp;
    if (aesBuilt) {
      drawPowerCable(c, aesPos.x + 18 * sp, aesPos.y - 8 * sp, pnPos.x - 10 * sp, pnPos.y - pyTop, 6 * sp, 'rgba(251,191,36,0.42)', baseAvail.aes > 0.2 && !isBlackout, phase, 0.05);
    }
    drawPowerCable(c, gesPos.x, gesPos.y + 4 * sp, pnPos.x, pnPos.y - pyTop, 5 * sp, 'rgba(56,189,248,0.42)', baseAvail.ges > 0.2 && !isBlackout, phase, 0.22);
    drawPowerCable(c, tesPos.x + 22 * sp, tesPos.y - 10 * sp, pnPos.x - 8 * sp, pnPos.y - pyTop + 4 * sp, 8 * sp, 'rgba(251,146,60,0.46)', baseAvail.tes > 0.2 && !isBlackout, phase, 0.41);
    drawPowerCable(c, gpuPos.x + 16 * sp, gpuPos.y - 8 * sp, pdPos.x - 8 * sp, pdPos.y - pyTop + 4 * sp, 7 * sp, 'rgba(192,132,252,0.46)', st.gpuMW > 0.2 && !isBlackout, phase, 0.63);
    // 330kV Backbone along all 4 corridor pylons!
    drawPowerCable(c, pnPos.x, pnPos.y - pyTop, rel1Pos.x, rel1Pos.y - 22 * sp, 5 * sp, 'rgba(125,211,252,0.52)', !isBlackout, phase, 0.15);
    drawPowerCable(c, rel1Pos.x, rel1Pos.y - 22 * sp, pdPos.x, pdPos.y - pyTop, 5 * sp, 'rgba(125,211,252,0.52)', !isBlackout, phase, 0.55);
    drawPowerCable(c, pdPos.x, pdPos.y - pyTop, rel2Pos.x, rel2Pos.y - 22 * sp, 5 * sp, 'rgba(168,85,247,0.38)', !isBlackout, phase, 0.82);

    // Subtle feeder link when a building is tapped/highlighted
    if (highlightedId) {
      const hit = feederCoords.find(item => item.f.id === highlightedId);
      if (hit) {
        const src = hit.f.hub === 'N' ? pnPos : pdPos;
        drawPowerCable(c, src.x + 8 * sp, src.y - pyTop + 4 * sp, hit.bx, hit.by - 22 * sp, 9 * sp, 'rgba(56,189,248,0.72)', hit.f.on && !isBlackout, phase, 0.3);
      }
    }

    // 6. Weather Particles (Winter Snowflakes / Storm Rain + Lightning Flash)
    if (st.temp < 0 || st.seasonIdx === 3) {
      c.fillStyle = 'rgba(241, 245, 249, 0.72)';
      for (let i = 0; i < 34; i++) {
        const sx = ((hash(i * 17.1) * w + phase * 11 + Math.sin(phase * 1.5 + i) * 7) % w + w) % w;
        const sy = (hash(i * 23.7) * h + phase * 20) % h;
        const sr = (i % 3 === 0 ? 1.6 : 1.1);
        c.beginPath(); c.arc(sx, sy, sr, 0, Math.PI * 2); c.fill();
      }
    } else if (st.weatherIdx === 2) {
      c.strokeStyle = 'rgba(186, 230, 253, 0.32)';
      c.lineWidth = 0.95;
      for (let i = 0; i < 32; i++) {
        const rx = ((hash(i * 13.3) * w - phase * 28) % w + w) % w;
        const ry = (hash(i * 29.1) * h + phase * 78) % h;
        c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx - 3.5, ry + 9); c.stroke();
      }
      if (Math.sin(phase * 3.7) > 0.985) {
        c.fillStyle = 'rgba(224, 242, 254, 0.14)';
        c.fillRect(0, 0, w, h);
      }
    }

    // 7. Floating Tooltip ONLY for Currently Selected Building
    if (highlightLabel) {
      c.font = '700 8.5px -apple-system, BlinkMacSystemFont, sans-serif';
      const tw = c.measureText(highlightLabel.text).width + 14;
      c.fillStyle = 'rgba(7, 11, 18, 0.92)';
      c.strokeStyle = 'rgba(56, 189, 248, 0.80)';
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

    // 8. Blackout Emergency Overlay Pill
    if (isBlackout) {
      drawLabelPill(c, w * 0.5, 16, '⚡ БЛЕКАУТ • МІСТО ЗНЕСТРУМЛЕНО', '#fecaca', 'rgba(239,68,68,0.8)');
    }
  }

  window.CityDiorama = { draw: drawCityDiorama };
})();
