// 50 ГЕРЦ: Економіка дефіциту (v2.7.0) — Living City Skyline Diorama
'use strict';

(function () {
  // Deterministic PRNG helper for stable stars, windows & building variations
  function hash(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function lerpRGB(c1, c2, t) {
    return [
      Math.round(lerp(c1[0], c2[0], t)),
      Math.round(lerp(c1[1], c2[1], t)),
      Math.round(lerp(c1[2], c2[2], t))
    ];
  }
  function rgbStr(c, a) {
    return a === undefined ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  }

  // Smooth 24h sky palette (top, mid, horizon)
  const SKY_KEYS = [
    { h: 0,    top: [4, 7, 18],    mid: [9, 17, 36],   bot: [16, 28, 54] },
    { h: 4.5,  top: [5, 9, 22],    mid: [14, 22, 46],  bot: [28, 36, 66] },
    { h: 6.5,  top: [22, 30, 62],  mid: [82, 46, 78],  bot: [215, 118, 62] },
    { h: 9.0,  top: [16, 42, 82],  mid: [34, 72, 118], bot: [74, 118, 158] },
    { h: 14.5, top: [18, 48, 92],  mid: [38, 82, 130], bot: [84, 132, 170] },
    { h: 18.0, top: [24, 28, 60],  mid: [92, 44, 76],  bot: [222, 108, 56] },
    { h: 20.5, top: [8, 13, 30],   mid: [20, 26, 52],  bot: [46, 36, 64] },
    { h: 24.0, top: [4, 7, 18],    mid: [9, 17, 36],   bot: [16, 28, 54] }
  ];

  function getSkyPalette(hour, weatherIdx, isBlackout) {
    const h = ((hour % 24) + 24) % 24;
    let k0 = SKY_KEYS[0], k1 = SKY_KEYS[SKY_KEYS.length - 1];
    for (let i = 0; i < SKY_KEYS.length - 1; i++) {
      if (h >= SKY_KEYS[i].h && h <= SKY_KEYS[i + 1].h) {
        k0 = SKY_KEYS[i];
        k1 = SKY_KEYS[i + 1];
        break;
      }
    }
    const span = Math.max(0.01, k1.h - k0.h);
    const t = clamp((h - k0.h) / span, 0, 1);
    let top = lerpRGB(k0.top, k1.top, t);
    let mid = lerpRGB(k0.mid, k1.mid, t);
    let bot = lerpRGB(k0.bot, k1.bot, t);

    // Cloudy / storm darkening
    if (weatherIdx === 1) {
      top = lerpRGB(top, [14, 20, 32], 0.35);
      mid = lerpRGB(mid, [22, 30, 44], 0.38);
      bot = lerpRGB(bot, [34, 42, 58], 0.42);
    } else if (weatherIdx === 2) {
      top = lerpRGB(top, [8, 12, 22], 0.58);
      mid = lerpRGB(mid, [16, 22, 34], 0.60);
      bot = lerpRGB(bot, [26, 32, 46], 0.62);
    }
    if (isBlackout) {
      top = lerpRGB(top, [3, 5, 11], 0.55);
      mid = lerpRGB(mid, [6, 9, 18], 0.55);
      bot = lerpRGB(bot, [14, 12, 22], 0.50);
    }
    return { top, mid, bot };
  }

  function drawSmoke(c, x, y, phase, count, isDark, scale) {
    const s = scale || 1;
    for (let i = 0; i < count; i++) {
      const t = ((phase * 0.45 + i / count) % 1);
      const px = x + t * 14 * s + Math.sin(phase * 1.8 + i * 2) * 2.5 * t;
      const py = y - t * 24 * s;
      const r = (2.2 + t * 4.8) * s;
      const alpha = (1 - t) * (isDark ? 0.55 : 0.34);
      c.fillStyle = isDark ? `rgba(42, 48, 60, ${alpha.toFixed(2)})` : `rgba(215, 228, 245, ${alpha.toFixed(2)})`;
      c.beginPath();
      c.arc(px, py, r, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawFire(c, x, y, phase, scale) {
    const s = scale || 1;
    // Ambient red glow
    const grad = c.createRadialGradient(x, y - 4 * s, 1, x, y - 4 * s, 20 * s);
    grad.addColorStop(0, 'rgba(239, 68, 68, 0.52)');
    grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.22)');
    grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    c.fillStyle = grad;
    c.beginPath();
    c.arc(x, y - 4 * s, 20 * s, 0, Math.PI * 2);
    c.fill();

    // Animated layered flame tongues
    const layers = [
      { col: '#ef4444', h: 12, w: 5.5, off: 0 },
      { col: '#f97316', h: 9.5, w: 4.0, off: 1.7 },
      { col: '#fde047', h: 6.0, w: 2.4, off: 3.1 }
    ];
    layers.forEach((L, idx) => {
      const flick = Math.sin(phase * 11 + L.off) * 2.2 * s;
      const sway = Math.cos(phase * 8 + idx * 2) * 1.6 * s;
      c.fillStyle = L.col;
      c.beginPath();
      c.moveTo(x - L.w * s, y);
      c.quadraticCurveTo(x - L.w * 0.4 * s, y - L.h * 0.6 * s, x + sway, y - L.h * s + flick);
      c.quadraticCurveTo(x + L.w * 0.4 * s, y - L.h * 0.6 * s, x + L.w * s, y);
      c.closePath();
      c.fill();
    });
  }

  function drawSparks(c, x, y, phase) {
    for (let i = 0; i < 4; i++) {
      const t = (phase * 2.4 + i * 0.25) % 1;
      const ang = -Math.PI * (0.15 + hash(i * 13 + Math.floor(phase)) * 0.7);
      const dist = t * 11;
      const sx = x + Math.cos(ang) * dist;
      const sy = y + Math.sin(ang) * dist + t * t * 5;
      c.fillStyle = i % 2 === 0 ? `rgba(125,211,252,${(1 - t).toFixed(2)})` : `rgba(253,224,71,${(1 - t).toFixed(2)})`;
      c.fillRect(sx, sy, 1.8, 1.8);
    }
  }

  function drawPylon(c, x, groundY, hPylon, col, overloaded, phase) {
    const topY = groundY - hPylon;
    c.strokeStyle = overloaded ? '#f87171' : 'rgba(148, 163, 184, 0.52)';
    c.lineWidth = 1.1;
    // A-frame legs
    c.beginPath();
    c.moveTo(x - 6, groundY);
    c.lineTo(x - 1.5, topY);
    c.lineTo(x + 1.5, topY);
    c.lineTo(x + 6, groundY);
    // Cross-arms
    c.moveTo(x - 9, topY + 6); c.lineTo(x + 9, topY + 6);
    c.moveTo(x - 7, topY + 13); c.lineTo(x + 7, topY + 13);
    // Bracing X
    c.moveTo(x - 4.2, groundY - 8); c.lineTo(x + 3.2, topY + 13);
    c.moveTo(x + 4.2, groundY - 8); c.lineTo(x - 3.2, topY + 13);
    c.stroke();

    // Glowing hub beacon at top
    const pulse = overloaded ? (0.55 + 0.45 * Math.sin(phase * 7)) : 0.9;
    c.fillStyle = overloaded ? `rgba(239,68,68,${pulse})` : col;
    c.beginPath();
    c.arc(x, topY - 2, overloaded ? 3.2 : 2.5, 0, Math.PI * 2);
    c.fill();
  }

  function drawCatenary(c, x1, y1, x2, y2, sag, col, active, phase, seed) {
    const mx = (x1 + x2) * 0.5;
    const my = (y1 + y2) * 0.5 + sag;
    c.strokeStyle = col;
    c.lineWidth = active ? 1.15 : 0.75;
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
      c.beginPath();
      c.arc(px, py, 1.5, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawCityDiorama(c, w, h, st, phase, highlightedId, refs) {
    const groundY = h - 20;
    const isBlackout = st.blackoutRealLeft > 0;
    const isNight = st.hour >= 20.5 || st.hour < 5.5;
    const isDusk = (st.hour >= 17.5 && st.hour < 20.5) || (st.hour >= 5.5 && st.hour < 7.5);
    const pal = getSkyPalette(st.hour, st.weatherIdx, isBlackout);

    // 1. Sky Gradient
    const skyGrad = c.createLinearGradient(0, 0, 0, groundY);
    skyGrad.addColorStop(0, rgbStr(pal.top));
    skyGrad.addColorStop(0.55, rgbStr(pal.mid));
    skyGrad.addColorStop(1, rgbStr(pal.bot));
    c.fillStyle = skyGrad;
    c.fillRect(0, 0, w, groundY);

    // 2. Stars & Moon / Sun
    if ((isNight || isDusk) && st.weatherIdx < 2) {
      const starAlphaBase = isNight ? 0.75 : 0.25;
      for (let i = 0; i < 28; i++) {
        const sx = hash(i * 3.1) * w;
        const sy = hash(i * 7.3) * (groundY * 0.58);
        const tw = 0.55 + 0.45 * Math.sin(phase * (1.2 + hash(i) * 2.5) + i);
        c.fillStyle = `rgba(226, 232, 240, ${(starAlphaBase * tw).toFixed(2)})`;
        c.fillRect(sx, sy, 1.3, 1.3);
      }
    }
    if (isNight && st.weatherIdx < 2) {
      const mx = w * 0.84, my = 18;
      const mg = c.createRadialGradient(mx, my, 2, mx, my, 18);
      mg.addColorStop(0, 'rgba(226, 232, 240, 0.32)');
      mg.addColorStop(1, 'rgba(226, 232, 240, 0)');
      c.fillStyle = mg;
      c.beginPath(); c.arc(mx, my, 18, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#e2e8f0';
      c.beginPath(); c.arc(mx, my, 5.5, 0, Math.PI * 2); c.fill();
      c.fillStyle = rgbStr(pal.top);
      c.beginPath(); c.arc(mx + 2.5, my - 1.2, 4.8, 0, Math.PI * 2); c.fill();
    } else if (!isNight && st.weatherIdx === 0) {
      const sunT = clamp((st.hour - 6) / 14, 0, 1);
      const sx = w * (0.14 + sunT * 0.72);
      const sy = groundY * 0.65 - Math.sin(sunT * Math.PI) * (groundY * 0.50);
      const sg = c.createRadialGradient(sx, sy, 2, sx, sy, 24);
      sg.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
      sg.addColorStop(0.5, 'rgba(251, 191, 36, 0.16)');
      sg.addColorStop(1, 'rgba(251, 191, 36, 0)');
      c.fillStyle = sg;
      c.beginPath(); c.arc(sx, sy, 24, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fef08a';
      c.beginPath(); c.arc(sx, sy, 4.5, 0, Math.PI * 2); c.fill();
    }

    // 3. Soft Drifting Clouds
    if (st.weatherIdx >= 1) {
      const cCount = st.weatherIdx === 2 ? 6 : 4;
      for (let i = 0; i < cCount; i++) {
        const cx = ((hash(i * 11) * w + phase * (4 + i)) % (w + 90)) - 45;
        const cy = 12 + hash(i * 19) * 26;
        c.fillStyle = st.weatherIdx === 2 ? 'rgba(30, 41, 59, 0.45)' : 'rgba(148, 163, 184, 0.18)';
        c.beginPath();
        c.ellipse(cx, cy, 24 + (i % 3) * 8, 6.5, 0, 0, Math.PI * 2);
        c.fill();
      }
    }

    // 4. Distant Background Horizon Silhouette
    c.fillStyle = 'rgba(7, 12, 24, 0.55)';
    c.beginPath();
    c.moveTo(0, groundY);
    for (let x = 0; x <= w; x += 18) {
      const hill = 10 + Math.sin(x * 0.025) * 6 + hash(x) * 8;
      c.lineTo(x, groundY - hill);
    }
    c.lineTo(w, groundY);
    c.closePath();
    c.fill();

    // 5. River / Waterfront Base
    const rivGrad = c.createLinearGradient(0, groundY, 0, h);
    rivGrad.addColorStop(0, '#070e1c');
    rivGrad.addColorStop(1, '#040812');
    c.fillStyle = rivGrad;
    c.fillRect(0, groundY, w, h - groundY);
    // Shoreline highlight
    c.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    c.lineWidth = 1;
    c.beginPath(); c.moveTo(0, groundY + 0.5); c.lineTo(w, groundY + 0.5); c.stroke();

    // Helper for water reflections
    const addReflection = (rx, rw, col, alpha) => {
      for (let row = 0; row < 4; row++) {
        const ry = groundY + 3 + row * 4;
        const shift = Math.sin(phase * 2.5 + row * 1.4 + rx * 0.08) * 2;
        c.fillStyle = col;
        c.globalAlpha = alpha * (1 - row * 0.22);
        c.fillRect(rx - rw * 0.5 + shift, ry, rw * (1 - row * 0.12), 2);
      }
      c.globalAlpha = 1;
    };

    // =====================================================================
    // 6. LEFT ZONE: POWER GENERATION SKYLINE (АЕС, ТЕЦ, ГЕС, ГПУ)
    // =====================================================================
    const baseAvail = getAvailableBaseBreakdown();
    const tesMaxInst = Math.round(getTesMaxMW());
    const aesBuilt = st.aesBlocks.some(b => b.built);
    const aesBuilding = st.aesBlocks.some(b => !b.built && b.buildLeftH > 0);
    const aesFault = st.aesBlocks.some(b => b.built && (b.pprLeftH > 0 || b.lockoutH > 0 || b.blackStartLeftH > 0));
    const tesFault = st.tes.maintLeftH > 0 || st.tes.emergency || hasEmergency('tes_fire');
    const tesFire = hasEmergency('tes_fire') || st.tes.emergency;
    const gesFault = hasEmergency('hydro_drop') || (typeof st.ges.reservoirPct === 'number' && st.ges.reservoirPct < 15);
    const gpuFault = hasEmergency('gas_pipe');

    const aesX = w * 0.075;
    const tesX = w * 0.175;
    const gesX = w * 0.255;
    const gpuX = w * 0.315;

    refs.hitPlants = [
      { id: 'aes', x: aesX, y: groundY - 22 },
      { id: 'tes', x: tesX, y: groundY - 22 },
      { id: 'ges', x: gesX, y: groundY - 14 },
      { id: 'gpu', x: gpuX, y: groundY - 12 }
    ];

    // --- АЕС (Twin Hyperbolic Cooling Towers) ---
    {
      const drawTower = (tx, tw, th) => {
        c.beginPath();
        c.moveTo(tx - tw, groundY);
        c.quadraticCurveTo(tx - tw * 0.55, groundY - th * 0.55, tx - tw * 0.68, groundY - th);
        c.lineTo(tx + tw * 0.68, groundY - th);
        c.quadraticCurveTo(tx + tw * 0.55, groundY - th * 0.55, tx + tw, groundY);
        c.closePath();
      };
      if (aesBuilt) {
        c.fillStyle = '#182438';
        c.strokeStyle = aesFault ? '#ef4444' : 'rgba(245, 158, 11, 0.55)';
        c.lineWidth = 1;
        drawTower(aesX - 9, 8.5, 32); c.fill(); c.stroke();
        drawTower(aesX + 7, 7.5, 27); c.fill(); c.stroke();
        // Reactor dome
        c.fillStyle = '#1e293b';
        c.beginPath(); c.arc(aesX - 1, groundY - 8, 6.5, Math.PI, 0); c.lineTo(aesX + 5.5, groundY); c.lineTo(aesX - 7.5, groundY); c.fill();
        if (baseAvail.aes > 0.2 && !isBlackout) {
          drawSmoke(c, aesX - 9, groundY - 33, phase, 4, false, 0.95);
          drawSmoke(c, aesX + 7, groundY - 28, phase + 0.4, 3, false, 0.8);
          addReflection(aesX, 16, '#fbbf24', 0.28);
        }
        if (aesFault) {
          c.fillStyle = `rgba(239,68,68,${0.55 + 0.45 * Math.sin(phase * 6)})`;
          c.beginPath(); c.arc(aesX - 1, groundY - 16, 2.5, 0, Math.PI * 2); c.fill();
        }
      } else {
        // Unbuilt blueprint outline
        c.strokeStyle = aesBuilding ? 'rgba(6, 182, 212, 0.55)' : 'rgba(148, 163, 184, 0.22)';
        c.setLineDash([2.5, 2.5]);
        c.lineWidth = 1;
        drawTower(aesX - 8, 8, 28); c.stroke();
        drawTower(aesX + 6, 7, 23); c.stroke();
        c.setLineDash([]);
      }
      // Subtle label
      c.fillStyle = aesFault ? '#fca5a5' : aesBuilt ? '#fcd34d' : 'rgba(148,163,184,0.45)';
      c.font = '700 7px monospace'; c.textAlign = 'center';
      c.fillText(aesBuilt ? `АЕС ${Math.round(baseAvail.aes)}` : (aesBuilding ? 'АЕС БУД' : 'АЕС'), aesX, groundY + 11);
    }

    // --- ТЕЦ (Thermal Plant with Red-White Smokestacks) ---
    {
      const activeTes = baseAvail.tes > 0.2 && !isBlackout;
      // Main turbine hall
      c.fillStyle = tesFault ? '#2a1419' : '#162033';
      c.fillRect(tesX - 15, groundY - 18, 30, 18);
      c.strokeStyle = tesFault ? '#ef4444' : 'rgba(251, 146, 60, 0.45)';
      c.lineWidth = 0.9;
      c.strokeRect(tesX - 15, groundY - 18, 30, 18);

      // Two striped smokestacks
      const stacks = [tesX - 9, tesX + 6];
      stacks.forEach((sx, si) => {
        const sh = si === 0 ? 40 : 34;
        c.fillStyle = '#334155';
        c.fillRect(sx - 2, groundY - sh, 4, sh - 16);
        // Red aviation stripes
        c.fillStyle = '#dc2626';
        c.fillRect(sx - 2, groundY - sh + 2, 4, 3);
        c.fillRect(sx - 2, groundY - sh + 9, 4, 3);
        if (activeTes && !tesFire) {
          drawSmoke(c, sx, groundY - sh - 1, phase + si * 0.5, 4, false, 0.8);
        }
      });

      // Furnace windows
      for (let wi = 0; wi < 4; wi++) {
        c.fillStyle = tesFire ? '#ef4444' : activeTes ? '#fb923c' : '#0f172a';
        c.fillRect(tesX - 11 + wi * 6.5, groundY - 12, 4, 5);
      }
      if (activeTes) addReflection(tesX, 20, '#fb923c', 0.34);

      if (tesFire) {
        drawSmoke(c, tesX, groundY - 22, phase * 1.4, 5, true, 1.15);
        drawFire(c, tesX, groundY - 14, phase, 1.05);
        addReflection(tesX, 24, '#ef4444', 0.50);
      } else if (tesFault) {
        drawSparks(c, tesX, groundY - 18, phase);
      }

      c.fillStyle = tesFault ? '#fca5a5' : activeTes ? '#fdba74' : '#64748b';
      c.font = '700 7px monospace'; c.textAlign = 'center';
      c.fillText(tesMaxInst > 0 ? `ТЕЦ ${Math.round(baseAvail.tes)}/${tesMaxInst}` : 'ТЕЦ —', tesX, groundY + 11);
    }

    // --- ГЕС (Hydro Dam & Animated Waterfall) ---
    {
      const activeGes = baseAvail.ges > 0.2 && !isBlackout;
      c.fillStyle = '#172538';
      c.beginPath();
      c.moveTo(gesX - 12, groundY);
      c.lineTo(gesX - 10, groundY - 19);
      c.lineTo(gesX + 10, groundY - 19);
      c.lineTo(gesX + 13, groundY);
      c.closePath();
      c.fill();
      c.strokeStyle = gesFault ? '#ef4444' : 'rgba(6, 182, 212, 0.45)';
      c.lineWidth = 0.9;
      c.stroke();

      // Spillway waterfall animation
      if (activeGes) {
        for (let wi = 0; wi < 3; wi++) {
          const wx = gesX - 6 + wi * 6;
          const drop = (phase * 18 + wi * 5) % 14;
          c.fillStyle = 'rgba(103, 232, 249, 0.65)';
          c.fillRect(wx - 1.2, groundY - 15, 2.4, 15);
          c.fillStyle = 'rgba(224, 242, 254, 0.85)';
          c.fillRect(wx - 1.2, groundY - 15 + drop, 2.4, 3);
        }
        addReflection(gesX, 16, '#06b6d4', 0.35);
      }
      if (gesFault) {
        c.fillStyle = `rgba(239,68,68,${0.5 + 0.5 * Math.sin(phase * 6)})`;
        c.beginPath(); c.arc(gesX, groundY - 22, 2.5, 0, Math.PI * 2); c.fill();
      }
      c.fillStyle = gesFault ? '#fca5a5' : '#67e8f9';
      c.font = '700 7px monospace'; c.textAlign = 'center';
      c.fillText(`ГЕС ${Math.round(baseAvail.ges)}`, gesX, groundY + 11);
    }

    // --- ГПУ (Modern Gas Turbine Modules) ---
    {
      const activeGpu = st.gpuMW > 0.2 && !isBlackout;
      c.fillStyle = '#191d32';
      c.fillRect(gpuX - 9, groundY - 12, 18, 12);
      c.strokeStyle = gpuFault ? '#ef4444' : activeGpu ? '#a855f7' : 'rgba(148,163,184,0.28)';
      c.lineWidth = 1;
      c.strokeRect(gpuX - 9, groundY - 12, 18, 12);
      // Glowing exhaust vents
      if (activeGpu) {
        c.fillStyle = '#c084fc';
        c.fillRect(gpuX - 6, groundY - 9, 4, 3);
        c.fillRect(gpuX + 2, groundY - 9, 4, 3);
        addReflection(gpuX, 14, '#a855f7', 0.32);
      }
      c.fillStyle = gpuFault ? '#fca5a5' : activeGpu ? '#d8b4fe' : '#64748b';
      c.font = '700 7px monospace'; c.textAlign = 'center';
      c.fillText(`ГПУ ${Math.round(st.gpuMW)}`, gpuX, groundY + 11);
    }

    // =====================================================================
    // 7. CENTER: HIGH-VOLTAGE PYLONS (Пн & Пд) + POWER LINES
    // =====================================================================
    const pnX = w * 0.385;
    const pdX = w * 0.435;
    const pnRatio = st.hubs.N.loadMW / Math.max(1, getEffectiveHubLimit('N'));
    const pdRatio = st.hubs.S.loadMW / Math.max(1, getEffectiveHubLimit('S'));
    const pnOver = pnRatio >= 0.88 || st.hubs.N.tripLeftH > 0;
    const pdOver = pdRatio >= 0.88 || st.hubs.S.tripLeftH > 0;

    refs.hitHubs = [
      { key: 'N', x: pnX, y: groundY - 22 },
      { key: 'S', x: pdX, y: groundY - 18 }
    ];

    // Catenary power lines from plants -> pylons
    drawCatenary(c, tesX + 10, groundY - 22, pnX, groundY - 34, 7, 'rgba(251,146,60,0.45)', baseAvail.tes > 0.2 && !isBlackout, phase, 0.1);
    drawCatenary(c, gesX + 8, groundY - 16, pdX, groundY - 28, 6, 'rgba(6,182,212,0.45)', baseAvail.ges > 0.2 && !isBlackout, phase, 0.5);
    drawCatenary(c, pnX, groundY - 34, pdX, groundY - 28, 4, 'rgba(56,189,248,0.55)', !isBlackout, phase, 0.25);

    drawPylon(c, pnX, groundY, 40, '#06b6d4', pnOver, phase);
    drawPylon(c, pdX, groundY, 34, '#a855f7', pdOver, phase);

    c.font = '800 7px monospace'; c.textAlign = 'center';
    c.fillStyle = pnOver ? '#f87171' : '#67e8f9';
    c.fillText('Пн', pnX, groundY + 11);
    c.fillStyle = pdOver ? '#f87171' : '#d8b4fe';
    c.fillText('Пд', pdX, groundY + 11);

    // =====================================================================
    // 8. RIGHT ZONE: LIVING CITY SKYLINE (EVERY REAL FEEDER!)
    // =====================================================================
    const feeders = st.feeders || [];
    const cityStartX = w * 0.485;
    const cityEndX = w * 0.975;
    const citySpan = Math.max(40, cityEndX - cityStartX);
    const slotW = citySpan / Math.max(1, feeders.length);
    const offQs = getOffQueues();

    refs.hitNodes = [];
    let highlightLabel = null;

    feeders.forEach((f, idx) => {
      const bx = cityStartX + (idx + 0.5) * slotW;
      const bw = clamp(slotW * 0.78, 12, 30);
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

      // Building height by type
      let bh = 32;
      if (f.id === 'hosp') bh = 30;
      else if (f.id === 'water') bh = 36;
      else if (f.id === 'heat') bh = 26;
      else if (f.type === 'contract' || f.type === 'biz') bh = 28 + (idx % 2) * 6;
      else if (f.type === 'transport') bh = 22;
      else bh = 36 + Math.round(hash(idx * 9 + 1) * 20); // Tall ЖК towers!

      bh = Math.min(bh, groundY - 18);
      refs.hitNodes.push({ id: f.id, x: bx, y: groundY - bh * 0.5 });

      // Subtle power feed line from Пн / Пд to selected or active city zone
      if (idx === 0 || isHl) {
        const srcX = f.hub === 'N' ? pnX : pdX;
        const srcY = f.hub === 'N' ? groundY - 34 : groundY - 28;
        drawCatenary(c, srcX, srcY, bx, groundY - bh + 4, 8, isHl ? 'rgba(56,189,248,0.65)' : 'rgba(148,163,184,0.16)', lit, phase, idx * 0.2);
      }

      const x0 = bx - bw * 0.5;
      const y0 = groundY - bh;

      if (isConstructing) {
        // Under-construction steel frame + animated tower crane
        const prog = clamp(((f.buildTotalH || 30) - (f.buildLeftH || 0)) / (f.buildTotalH || 30), 0.15, 0.95);
        const curH = bh * prog;
        c.fillStyle = 'rgba(15, 23, 42, 0.72)';
        c.fillRect(x0, groundY - curH, bw, curH);
        c.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        c.setLineDash([2, 2]);
        c.lineWidth = 1;
        c.strokeRect(x0, y0, bw, bh);
        c.setLineDash([]);
        // Tower crane
        const crX = bx + bw * 0.2;
        const crTop = y0 - 10;
        c.strokeStyle = '#f59e0b';
        c.lineWidth = 1.2;
        c.beginPath();
        c.moveTo(crX, groundY); c.lineTo(crX, crTop);
        c.moveTo(crX - 10, crTop + 2); c.lineTo(crX + 8, crTop + 2);
        c.stroke();
        // Blinking red crane beacon
        if (Math.sin(phase * 5 + idx) > 0) {
          c.fillStyle = '#ef4444';
          c.beginPath(); c.arc(crX, crTop, 1.8, 0, Math.PI * 2); c.fill();
        }
      } else if (f.id === 'water') {
        // Iconic Water Tower
        c.fillStyle = lit ? '#16253a' : '#0c1320';
        c.fillRect(bx - 3, groundY - 22, 6, 22);
        c.beginPath();
        c.arc(bx, groundY - 28, Math.min(9, bw * 0.45), 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = isHl ? '#38bdf8' : lit ? 'rgba(6, 182, 212, 0.65)' : 'rgba(148,163,184,0.22)';
        c.lineWidth = isHl ? 1.6 : 1;
        c.stroke();
        if (lit) {
          c.fillStyle = '#38bdf8';
          c.beginPath(); c.arc(bx, groundY - 28, 2.3, 0, Math.PI * 2); c.fill();
          addReflection(bx, 8, '#38bdf8', 0.30);
        }
      } else if (f.type === 'contract' || f.type === 'biz') {
        // Sawtooth Factory / Industrial Plant
        c.fillStyle = lit ? '#182135' : '#0b111d';
        c.beginPath();
        c.moveTo(x0, groundY);
        c.lineTo(x0, y0 + 6);
        c.lineTo(x0 + bw * 0.33, y0);
        c.lineTo(x0 + bw * 0.33, y0 + 6);
        c.lineTo(x0 + bw * 0.66, y0);
        c.lineTo(x0 + bw * 0.66, y0 + 6);
        c.lineTo(x0 + bw, y0);
        c.lineTo(x0 + bw, groundY);
        c.closePath();
        c.fill();
        c.strokeStyle = isHl ? '#38bdf8' : isDr ? '#06b6d4' : isOvertime ? '#a855f7' : lit ? 'rgba(148,163,184,0.35)' : 'rgba(148,163,184,0.16)';
        c.lineWidth = isHl ? 1.6 : 0.9;
        c.stroke();

        // Factory windows
        const cols = Math.max(2, Math.floor((bw - 4) / 5));
        for (let r = 0; r < 2; r++) {
          for (let col = 0; col < cols; col++) {
            const wx = x0 + 3 + col * ((bw - 6) / cols);
            const wy = y0 + 10 + r * 7;
            c.fillStyle = !lit ? '#0a0f1a' : isDr ? '#38bdf8' : isOvertime ? '#c084fc' : '#fde68a';
            c.fillRect(wx, wy, 2.8, 3.5);
          }
        }
        if (lit) {
          addReflection(bx, bw * 0.75, isDr ? '#06b6d4' : isOvertime ? '#a855f7' : '#fbbf24', 0.30);
        }
      } else {
        // Residential High-Rise / Hospital / Heating / Transport
        c.fillStyle = lit ? '#162033' : '#0a0f1a';
        c.fillRect(x0, y0, bw, bh);
        c.strokeStyle = isHl ? '#38bdf8' : isFrost ? '#38bdf8' : lit ? 'rgba(148,163,184,0.28)' : 'rgba(148,163,184,0.12)';
        c.lineWidth = isHl ? 1.6 : 0.85;
        c.strokeRect(x0, y0, bw, bh);

        // Hospital glowing red cross on roof
        if (f.id === 'hosp') {
          c.fillStyle = lit ? '#ef4444' : '#7f1d1d';
          c.fillRect(bx - 1.2, y0 - 7, 2.4, 6);
          c.fillRect(bx - 3, y0 - 5.2, 6, 2.4);
        }

        // Window grid
        const wCols = Math.max(2, Math.floor((bw - 4) / 4.5));
        const wRows = Math.max(2, Math.floor((bh - 6) / 6.5));
        let litCount = 0;
        for (let r = 0; r < wRows; r++) {
          for (let col = 0; col < wCols; col++) {
            const wx = x0 + 2.5 + col * ((bw - 5) / wCols);
            const wy = y0 + 4 + r * ((bh - 7) / wRows);
            const seed = hash(idx * 101 + r * 17 + col * 31);
            if (lit) {
              // Partial outage lights only half the building
              if (isPartial && r % 2 === 1) {
                c.fillStyle = '#070b14';
              } else if (seed > 0.22) {
                litCount++;
                c.fillStyle = f.id === 'hosp'
                  ? '#bae6fd'
                  : seed > 0.84 ? '#e0f2fe' : '#fcd34d';
              } else {
                c.fillStyle = '#0e1726';
              }
              c.fillRect(wx, wy, 2.3, 3.2);
            } else if (!isBlackout && f.type === 'res' && seed > 0.88) {
              // Faint flickering candlelight / powerbank in a couple dark apartments
              const flick = 0.35 + 0.3 * Math.sin(phase * 4 + seed * 20);
              c.fillStyle = `rgba(251, 146, 60, ${flick.toFixed(2)})`;
              c.fillRect(wx, wy, 1.8, 2.2);
            } else {
              c.fillStyle = '#070b14';
              c.fillRect(wx, wy, 2.3, 3.2);
            }
          }
        }
        if (lit && litCount > 0) {
          addReflection(bx, bw * 0.7, f.id === 'hosp' ? '#7dd3fc' : '#fbbf24', 0.28);
        }
      }

      // Outage / Micro-outage: animated fire/sparks + repair beacon
      if (isOut || isMicro) {
        drawFire(c, bx, y0 + 4, phase + idx, isPartial ? 0.6 : 0.85);
        drawSparks(c, bx, y0 + 2, phase + idx);
        addReflection(bx, bw * 0.8, '#ef4444', 0.42);
      } else if (isFrost) {
        c.fillStyle = 'rgba(56, 189, 248, 0.75)';
        c.fillRect(x0, y0, bw, 2);
      }

      // Queue / status micro-dot below shoreline
      if (!isConstructing) {
        c.fillStyle = isOut ? '#ef4444' : isPlannedGpv ? '#f59e0b' : lit ? '#10b981' : '#475569';
        c.beginPath(); c.arc(bx, groundY + 11, 2.2, 0, Math.PI * 2); c.fill();
      }

      if (isHl) {
        highlightLabel = {
          x: clamp(bx, 48, w - 48),
          y: Math.max(14, y0 - 12),
          text: `${f.name.split(' ')[0]} • ${isConstructing ? 'БУД' : isOut ? 'АВАРІЯ' : lit ? f.actualMW.toFixed(0) + ' МВт' : isPlannedGpv ? 'ГПВ' : 'ВИМК'}`
        };
      }
    });

    // 9. Weather Precipitation (Snow in Winter / Rain in Storm)
    if (st.temp < 0 || st.seasonIdx === 3) {
      c.fillStyle = 'rgba(226, 232, 240, 0.65)';
      for (let i = 0; i < 24; i++) {
        const sx = ((hash(i * 17) * w + phase * 10 + Math.sin(phase + i) * 6) % w + w) % w;
        const sy = (hash(i * 23) * h + phase * 18) % h;
        c.beginPath(); c.arc(sx, sy, 1.3, 0, Math.PI * 2); c.fill();
      }
    } else if (st.weatherIdx === 2) {
      c.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      c.lineWidth = 0.9;
      for (let i = 0; i < 22; i++) {
        const rx = ((hash(i * 13) * w - phase * 22) % w + w) % w;
        const ry = (hash(i * 29) * h + phase * 65) % h;
        c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx - 3, ry + 8); c.stroke();
      }
    }

    // 10. Clean Floating Pill ONLY for the Currently Highlighted Building
    if (highlightLabel) {
      c.font = '700 8px sans-serif';
      const tw = c.measureText(highlightLabel.text).width + 12;
      c.fillStyle = 'rgba(7, 11, 18, 0.90)';
      c.strokeStyle = 'rgba(56, 189, 248, 0.70)';
      c.lineWidth = 1;
      c.beginPath();
      if (c.roundRect) c.roundRect(highlightLabel.x - tw / 2, highlightLabel.y - 7, tw, 14, 5);
      else c.rect(highlightLabel.x - tw / 2, highlightLabel.y - 7, tw, 14);
      c.fill(); c.stroke();
      c.fillStyle = '#e0f2fe';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(highlightLabel.text, highlightLabel.x, highlightLabel.y + 0.5);
    }

    // 11. Subtle Blackout Vignette Banner
    if (isBlackout) {
      c.fillStyle = 'rgba(127, 29, 29, 0.72)';
      c.fillRect(w * 0.5 - 52, 8, 104, 16);
      c.fillStyle = '#fecaca';
      c.font = '800 8px monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('⚡ БЛЕКАУТ • 0 МВт', w * 0.5, 16);
    }
  }

  window.CityDiorama = { draw: drawCityDiorama };
})();
