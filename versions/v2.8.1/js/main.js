'use strict';

    // =========================================================================
    // 0. CRASH-PROOF STORAGE, UTF-8 BASE64 & GLOBAL ERROR HANDLER
    // =========================================================================
    const SAVE_KEY = 'hz50_v281_save';

    // Lightweight DOM cache & pointer guard (v2.6.0 runtime optimizations)
    const _elCache = Object.create(null);
    function $el(id) {
      let el = _elCache[id];
      if (!el || !el.isConnected) {
        el = document.getElementById(id);
        if (el) _elCache[id] = el;
      }
      return el;
    }
    let isPointerDown = false;
    let pausedDrawAccum = 0;
    window.addEventListener('pointerdown', () => { isPointerDown = true; }, { passive: true });
    window.addEventListener('pointerup', () => { isPointerDown = false; }, { passive: true });
    window.addEventListener('pointercancel', () => { isPointerDown = false; }, { passive: true });
    const memStore = {};

    const safeStorage = {
      get(k) {
        try {
          const v = window.localStorage ? window.localStorage.getItem(k) : null;
          return v !== null ? v : (memStore[k] || null);
        } catch (_) {
          return memStore[k] || null;
        }
      },
      set(k, v) {
        memStore[k] = v;
        try {
          if (window.localStorage) window.localStorage.setItem(k, v);
        } catch (_) {}
      },
      remove(k) {
        delete memStore[k];
        try {
          if (window.localStorage) window.localStorage.removeItem(k);
        } catch (_) {}
      }
    };

    function toBase64Utf8(str) {
      try {
        if (typeof TextEncoder !== 'undefined') {
          const bytes = new TextEncoder().encode(str);
          let bin = '';
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
          return btoa(bin);
        }
        return btoa(unescape(encodeURIComponent(str)));
      } catch (_) {
        return '';
      }
    }

    function fromBase64Utf8(b64) {
      try {
        const bin = atob(b64);
        if (typeof TextDecoder !== 'undefined') {
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          return new TextDecoder().decode(bytes);
        }
        return decodeURIComponent(escape(bin));
      } catch (_) {
        return null;
      }
    }

    function showCrashBanner(msg) {
      const b = document.getElementById('err-banner');
      const t = document.getElementById('err-text');
      if (b && t) {
        t.textContent = 'Збій: ' + String(msg || 'невідома помилка').slice(0, 90);
        b.classList.remove('hidden');
      }
    }

    window.onerror = function (msg) {
      showCrashBanner(msg);
      return true;
    };
    window.onunhandledrejection = function (e) {
      showCrashBanner(e && e.reason ? e.reason.message || e.reason : 'Promise error');
    };

    function hardResetSave() {
      safeStorage.remove(SAVE_KEY);
      const b = document.getElementById('err-banner');
      if (b) b.classList.add('hidden');
      state = createInitialState('standard');
      refreshStartModalSave();
      document.getElementById('modal-start').classList.remove('hidden');
      updateAllUI();
    }

    // =========================================================================
    // 1. PROCEDURAL WEB AUDIO & HAPTICS (Lazy Init, Crash-Proof)
    // =========================================================================
    const SoundFX = {
      ctx: null,
      muted: false,
      lastTickMs: 0,
      humOsc: null,
      humSub: null,
      humGain: null,
      humFilter: null,
      init() {
        try {
          if (!this.ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (AC) this.ctx = new AC();
          }
          if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
          }
        } catch (_) {}
      },
      ensureHum() {
        if (!this.ctx || this.humOsc) return;
        try {
          const osc = this.ctx.createOscillator();
          const sub = this.ctx.createOscillator();
          const filter = this.ctx.createBiquadFilter();
          const gain = this.ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.value = 100;
          sub.type = 'sine';
          sub.frequency.value = 50;
          filter.type = 'lowpass';
          filter.frequency.value = 150;
          filter.Q.value = 2.0;
          gain.gain.value = 0;
          osc.connect(filter);
          sub.connect(filter);
          filter.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start();
          sub.start();
          this.humOsc = osc;
          this.humSub = sub;
          this.humGain = gain;
          this.humFilter = filter;
        } catch (_) {}
      },
      updateHum(freq, active) {
        if (!this.ctx || this.ctx.state !== 'running') return;
        this.ensureHum();
        if (!this.humGain || !this.humOsc || !this.humSub || !this.humFilter) return;
        try {
          const now = this.ctx.currentTime;
          if (this.muted || !active) {
            this.humGain.gain.setTargetAtTime(0, now, 0.12);
            return;
          }
          const safeFreq = Math.max(46.5, Math.min(52.5, freq || 50));
          const dev = Math.abs(safeFreq - 50.0);
          const ratio = safeFreq / 50.0;
          this.humSub.frequency.setTargetAtTime(50 * ratio, now, 0.08);
          this.humOsc.frequency.setTargetAtTime(100 * ratio, now, 0.08);
          const cutoff = 135 + Math.min(240, dev * 110);
          const targetVol = 0.0045 + Math.min(0.014, dev * 0.006);
          this.humFilter.frequency.setTargetAtTime(cutoff, now, 0.1);
          this.humGain.gain.setTargetAtTime(targetVol, now, 0.15);
        } catch (_) {}
      },
      vibrate(pattern) {
        if (this.muted) return;
        try {
          if (navigator && typeof navigator.vibrate === 'function') {
            navigator.vibrate(pattern);
          }
        } catch (_) {}
      },
      playTone(freq, dur, type, vol) {
        if (this.muted) return;
        try {
          this.init();
          if (!this.ctx) return;
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = type || 'sine';
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(vol || 0.04, now);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + dur);
        } catch (_) {}
      },
      playClick(freq) { this.playTone(freq || 640, 0.045, 'triangle', 0.035); },
      playWarning() {
        this.vibrate([40, 35, 60]);
        this.playTone(420, 0.14, 'sawtooth', 0.045);
        setTimeout(() => this.playTone(320, 0.18, 'sawtooth', 0.045), 140);
      },
      playAcrTick() {
        const now = Date.now();
        if (now - this.lastTickMs < 650) return;
        this.lastTickMs = now;
        this.vibrate(20);
        this.playTone(880, 0.08, 'square', 0.035);
      }
    };

    function makeFeeder(tpl) {
      return {
        id: tpl.id,
        name: tpl.name,
        type: tpl.type,
        profile: tpl.profile || 'standard',
        hub: tpl.hub,
        initialBaseMW: tpl.baseMW,
        baseMW: tpl.baseMW,
        phase: 1,
        tariff: tpl.tariff,
        queue: tpl.queue,
        queues: tpl.queue > 0 ? [tpl.queue] : [],
        baseCrit: !!tpl.baseCrit,
        contract: !!tpl.contract,
        x: tpl.x,
        y: tpl.y,
        on: true,
        manualOverride: null,
        offHours: 0,
        onMin: 999,
        peakMult: 1.0,
        waveMult: 1.0,
        heat: 0,
        freezeH: 0,
        frostPenaltyH: 0,
        outageLeftH: 0,
        outagePartial: false,
        microOutageLeftH: 0,
        crewAssigned: false,
        actualMW: tpl.baseMW,
        contractOffMin: 0,
        contractFined: false,
        drLeftH: 0,
        drCooldownH: 0,
        overtime: {
          active: false,
          phase: 'idle',
          timerH: 0,
          targetBonus: 0,
          currentBonus: 0
        }
      };
    }

    // =========================================================================
    // 3. STATE MANAGEMENT
    // =========================================================================
    let selectedDiff = 'standard';
    let state = null;
    let activeTab = 'pult';
    let canvasMode = 'map';
    let mapCollapsed = false;
    let activeFilter = 'all';
    let activeSheet = null;
    let activeDrFeederId = null;
    let highlightedFeederId = null;
    let preferredSpeed = 1;
    let lastFrameTime = 0;
    let uiAccum = 0;
    let stationsAccum = 0;
    let autoSaveAccum = 0;
    let animPhase = 0;
    let hitNodes = [];
    let hitHubs = [];
    let hitPlants = [];
    let onboardDismissed = false;
    let visitedStations = false;

    function dismissOnboard() {
      onboardDismissed = true;
      const el = document.getElementById('onboard-pill');
      if (el) el.classList.add('hidden');
    }

    function updateOnboardPill() {
      const el = document.getElementById('onboard-pill');
      const txt = document.getElementById('onboard-text');
      if (!el || !txt || !state) return;
      if (onboardDismissed || !state.started || state.ended || state.day > 2) {
        el.classList.add('hidden');
        return;
      }
      el.classList.remove('hidden');
      if (visitedStations || activeTab === 'stations') {
        visitedStations = true;
        txt.textContent = '3/3 • Мета зміни: пережити 20 діб • Клікайте по АЕС/ТЕЦ/ГЕС на карті';
      } else if (state.gpvMode > 0 || state.feeders.some(f => f.drLeftH > 0)) {
        txt.textContent = '2/3 • Відкрийте «Станції» для черг ГПВ і покращень';
      } else {
        txt.textContent = '1/3 • Порада: тримайте 50.0 Гц через «1 ЧЕРГА», ГПУ або DR';
      }
    }

    function createInitialState(diffKey) {
      const key = DIFF_PRESETS[diffKey] ? diffKey : 'standard';
      const cfg = DIFF_PRESETS[key];
      const freqHist = [];
      const genHist = [];
      const demHist = [];
      for (let i = 0; i < 90; i++) { freqHist.push(50.0); genHist.push(38); demHist.push(38); }

      return {
        version: '2.8.1',
        difficulty: key,
        cfg: cfg,
        started: false,
        ended: false,
        victoryShown: false,
        lastDayDigest: null,
        automation: {
          autoGpv: false,
          autoDr: false,
          autoGpuPeak: false,
          hydroReserve: false,
          autoRestoreAchr: false,
          meritOrder: 'balance'
        },
        speed: 0,
        day: 1,
        hour: 8.0,
        totalHours: 8.0,
        seasonIdx: 0,
        weatherIdx: 0,
        temp: 12,
        spotPrice: 9500,

        budget: 2100000,
        trust: 85,
        trustAlert10Shown: false,
        trustAlert5Shown: false,
        trustSamples: 1,
        trustSum: 85,
        freq: 50.0,
        predictedFreq: 50.0,
        accidentRisk: 0,
        achr1Sec: 0,
        achr1Cooldown: 0,
        achr1Count: 0,
        lastAchr1Log: '',
        alarmSec: 0,
        interHubFlowMW: 0,
        eventLog: [
          { time: 'Д1 08:00', text: 'Старт без АЕС: 6 споживачів (3 критичні). Керуйте ТЕЦ, ГЕС, ГПУ та імпортом!', type: 'info' }
        ],

        blackoutRealLeft: 0,
        blackoutReason: '',
        blackoutCount: 0,

        hubs: {
          N: { name: 'Північ',  limitMW: cfg.hubLimit, loadMW: 0, lossMW: 0, heat: 0, tripLeftH: 0, upgrades: 0 },
          S: { name: 'Південь', limitMW: cfg.hubLimit, loadMW: 0, lossMW: 0, heat: 0, tripLeftH: 0, upgrades: 0 }
        },

        aesBlocks: [
          { id: 1, name: 'АЕС-1', built: false, on: false, targetPct: 0, actualPct: 0, needsBlackStartSync: false, spinUpMin: 0, lockoutH: 0, blackStartLeftH: 0, campaignLeftH: 264, campaignMaxH: 264, pprWarned: false, pprLeftH: 0, buildLeftH: 0, buildTotalH: 48, ageDays: 0 },
          { id: 2, name: 'АЕС-2', built: false, on: false, targetPct: 0, actualPct: 0, needsBlackStartSync: false, spinUpMin: 0, lockoutH: 0, blackStartLeftH: 0, campaignLeftH: 264, campaignMaxH: 264, pprWarned: false, pprLeftH: 0, buildLeftH: 0, buildTotalH: 60, ageDays: 0 },
          { id: 3, name: 'АЕС-3', built: false, on: false, targetPct: 0, actualPct: 0, needsBlackStartSync: false, spinUpMin: 0, lockoutH: 0, blackStartLeftH: 0, campaignLeftH: 264, campaignMaxH: 264, pprWarned: false, pprLeftH: 0, buildLeftH: 0, buildTotalH: 60, ageDays: 0 }
        ],

        tesBlocks: [
          { id: 1, name: 'ТЕЦ-1', built: true,  maxMW: 24, opex: 3200, health: 94, maintLeftH: 0, emergency: false, targetPct: 100, actualPct: 100, buildLeftH: 0, buildTotalH: 24, ageDays: 1.0 },
          { id: 2, name: 'ТЕЦ-2', built: false, maxMW: 24, opex: 3200, health: 100, maintLeftH: 0, emergency: false, targetPct: 0,   actualPct: 0,   buildLeftH: 0, buildTotalH: 24, ageDays: 0 }
        ],

        tes: {
          name: 'ТЕЦ-1',
          maxMW: 24,
          opex: 3200,
          health: 94,
          maintLeftH: 0,
          emergency: false,
          mode: 'full',
          targetPct: 100,
          actualPct: 100
        },
        ges: {
          name: 'ГЕС-3',
          maxMW: 6,
          opex: 1200,
          auto: true,
          targetPct: 100,
          actualPct: 100,
          reservoirPct: 85
        },

        solarMaxMW: 8,
        solarRawMW: 0,
        solarMW: 0,
        solarCurtailment: 1.0,

        gpuCount: 2,
        gpuTargetOn: true,
        gpuWarmMin: 10,
        gpuMW: 10,

        dieselCount: 1,
        dieselTargetOn: false,
        dieselWarmMin: 0,
        dieselMW: 0,
        dieselFuelMWh: 40.0,
        dieselMaxFuelMWh: 40.0,
        dieselRefillLeftH: 0,

        bessCount: 1,
        bessEnergyMWh: 14.0,
        bessMode: 'auto',
        bessPowerMW: 0,

        gaes: {
          built: false,
          mode: 'auto',
          energyMWh: 50.0,
          capMWh: 120.0,
          maxMW: 25.0,
          powerMW: 0
        },

        autoImportEnabled: true,
        interconnectorLimitMW: 10,
        emergencyImportLeftH: 0,
        importMW: 0,
        exportMW: 0,
        exportedMWhTotal: 0,

        pGen: 38,
        pDem: 38,

        gpvMode: 0,
        gpvSlot: 0,
        gpvLastHourSlot: 2,

        totalCrews: 2,
        outageCooldownReal: 0,
        microOutageCooldownReal: 18,
        overtimeCooldownH: 14,
        transportDebuffLeftH: 0,
        darkHoursAccum: 0,
        adaptationPct: 0,

        nextResIdx: 0,
        nextBizIdx: 0,
        nextResDay: 2,
        nextResExpandDay: 4,
        nextBizDay: 2,

        emergencies: [],
        survivedEmergencies: 0,
        nextEmgInH: cfg.emgIntervalH,

        upgrades: {
          aesUpgrade: false,
          tesTurbines: false,
          gesTurbines: false,
          compressor: false,
          smartGrid: false,
          surgeRelay: false,
          nightTariff: false,
          interLevel: 0,
          scadaGpv: false,
          scadaDr: false,
          scadaGpu: false,
          scadaHydro: false,
          scadaRestore: false
        },

        feeders: INITIAL_FEEDER_TPLS.map(makeFeeder),

        finToday: { revTariff: 0, revExport: 0, revFees: 0, costBase: 0, costFuel: 0, costImport: 0, costOpex: 0, costCurtail: 0, costDR: 0, fines: 0 },
        finTotal: { revTariff: 0, revExport: 0, revFees: 0, costBase: 0, costFuel: 0, costImport: 0, costOpex: 0, costCurtail: 0, costDR: 0, fines: 0 },

        history: {
          freq: freqHist,
          gen: genHist,
          dem: demHist,
          sampleAccum: 0
        }
      };
    }

    function hydrateState(parsed) {
      const base = createInitialState(parsed && parsed.difficulty ? parsed.difficulty : 'standard');
      if (!parsed || typeof parsed !== 'object') return base;
      const merged = Object.assign({}, base, parsed);
      merged.version = '2.8.1';
      if (typeof merged.victoryShown !== 'boolean') merged.victoryShown = false;
      merged.automation = Object.assign({}, base.automation, parsed.automation || {});
      merged.cfg = DIFF_PRESETS[merged.difficulty] || DIFF_PRESETS.standard;
      if (!Array.isArray(merged.eventLog) || merged.eventLog.length === 0) {
        merged.eventLog = base.eventLog;
      }
      if (typeof merged.accidentRisk !== 'number') merged.accidentRisk = 0;
      if (typeof merged.predictedFreq !== 'number') merged.predictedFreq = merged.freq || 50.0;
      if (typeof merged.emergencyImportLeftH !== 'number') merged.emergencyImportLeftH = 0;
      merged.gaes = Object.assign({}, base.gaes, parsed.gaes || {});
      merged.tes = Object.assign({}, base.tes, parsed.tes || {});
      if (typeof parsed.tes?.targetPct !== 'number') {
        const legacyPct = parsed.tes?.mode === 'off' ? 0 : parsed.tes?.mode === 'min' ? 60 : 100;
        merged.tes.targetPct = legacyPct;
        merged.tes.actualPct = legacyPct;
      }
      merged.ges = Object.assign({}, base.ges, parsed.ges || {});
      if (typeof parsed.ges?.auto !== 'boolean') merged.ges.auto = true;
      if (typeof parsed.ges?.targetPct !== 'number') merged.ges.targetPct = 100;
      if (typeof parsed.ges?.actualPct !== 'number') merged.ges.actualPct = 100;
      if (typeof parsed.ges?.reservoirPct !== 'number') merged.ges.reservoirPct = 85;

      merged.upgrades = Object.assign({}, base.upgrades, parsed.upgrades || {});
      merged.finToday = Object.assign({}, base.finToday, parsed.finToday || {});
      merged.finTotal = Object.assign({}, base.finTotal, parsed.finTotal || {});
      merged.hubs = {
        N: Object.assign({}, base.hubs.N, (parsed.hubs && parsed.hubs.N) || {}),
        S: Object.assign({}, base.hubs.S, (parsed.hubs && parsed.hubs.S) || {})
      };
      if (Array.isArray(parsed.aesBlocks) && parsed.aesBlocks.length >= 3) {
        merged.aesBlocks = base.aesBlocks.map((defB, i) => {
          const b = parsed.aesBlocks[i] || {};
          const block = Object.assign({}, defB, b);
          if (typeof b.targetPct !== 'number') block.targetPct = block.on ? 100 : 0;
          if (typeof b.actualPct !== 'number') block.actualPct = block.on ? 100 : 0;
          if (typeof block.ageDays !== 'number') block.ageDays = 0;
          return block;
        });
      } else {
        merged.aesBlocks = base.aesBlocks;
      }
      if (Array.isArray(parsed.tesBlocks) && parsed.tesBlocks.length === 2) {
        merged.tesBlocks = base.tesBlocks.map((defT, i) => {
          const t = Object.assign({}, defT, parsed.tesBlocks[i] || {});
          if (typeof t.ageDays !== 'number') t.ageDays = i === 0 ? 1.0 : 0;
          return t;
        });
      } else {
        merged.tesBlocks = base.tesBlocks;
      }
      if (Array.isArray(parsed.feeders) && parsed.feeders.length > 0) {
        merged.feeders = parsed.feeders.map(f => {
          const item = Object.assign(makeFeeder(INITIAL_FEEDER_TPLS[0]), f || {});
          if (!Array.isArray(item.queues)) item.queues = item.queue > 0 ? [item.queue] : [];
          item.queue = item.queues.length > 0 ? item.queues[0] : 0;
          if (typeof item.initialBaseMW !== 'number') item.initialBaseMW = item.baseMW;
          if (typeof item.outagePartial !== 'boolean') item.outagePartial = false;
          item.overtime = Object.assign({ active: false, phase: 'idle', timerH: 0, targetBonus: 0, currentBonus: 0 }, f.overtime || {});
          return item;
        });
      } else {
        merged.feeders = base.feeders;
      }
      if (!Array.isArray(merged.emergencies)) merged.emergencies = [];
      if (!merged.history || !Array.isArray(merged.history.freq) || merged.history.freq.length < 10) {
        merged.history = base.history;
      }
      if (typeof merged.trustAlert10Shown !== 'boolean') merged.trustAlert10Shown = merged.trust < 10;
      if (typeof merged.trustAlert5Shown !== 'boolean') merged.trustAlert5Shown = merged.trust < 5;
      return merged;
    }

    // =========================================================================
    // 4. SAVE / LOAD / LIFECYCLE
    // =========================================================================
    function saveGame(silent) {
      if (!state || !state.started || state.ended) return;
      try {
        safeStorage.set(SAVE_KEY, JSON.stringify(state));
        if (!silent) showToast('💾 Гру збережено!', 'success');
      } catch (_) {}
    }

    function refreshStartModalSave() {
      const wrap = document.getElementById('continue-wrap');
      const btn = document.getElementById('btn-continue');
      const newBtn = document.getElementById('btn-new-game');
      if (!wrap || !btn || !newBtn) return;
      try {
        const raw = safeStorage.get(SAVE_KEY);
        if (raw) {
          const saved = JSON.parse(raw);
          if (saved && typeof saved.day === 'number' && typeof saved.budget === 'number' && !saved.ended) {
            const dName = (DIFF_PRESETS[saved.difficulty] || DIFF_PRESETS.standard).name;
            btn.textContent = `▶ Продовжити (День ${saved.day} • ${fmtMoney(saved.budget)} • ${dName})`;
            wrap.classList.remove('hidden');
            newBtn.textContent = 'Нова гра (скине сейв) →';
            return;
          }
        }
      } catch (_) {}
      wrap.classList.add('hidden');
      newBtn.textContent = 'Почати зміну →';
    }

    function selectDifficulty(key) {
      SoundFX.playClick(580);
      selectedDiff = key;
      document.getElementById('diff-std').className = 'diff-card' + (key === 'standard' ? ' selected' : '');
      document.getElementById('diff-hc').className = 'diff-card' + (key === 'hardcore' ? ' selected-hc' : '');
    }

    function startGame() {
      SoundFX.init();
      SoundFX.playClick(740);
      state = createInitialState(selectedDiff);
      state.started = true;
      preferredSpeed = 1;
      saveGame(true);
      document.getElementById('modal-start').classList.add('hidden');
      setSpeed(0);
      updateAllUI();
      showToast(`⚡ Режим «${state.cfg.name}». Натисніть ▶ для старту!`, 'info');
    }

    function continueGame() {
      SoundFX.init();
      SoundFX.playClick(740);
      try {
        const raw = safeStorage.get(SAVE_KEY);
        if (!raw) return;
        state = hydrateState(JSON.parse(raw));
        state.started = true;
        document.getElementById('modal-start').classList.add('hidden');
        setSpeed(0);
        updateAllUI();
        showToast(`💾 Продовжено: День ${state.day}, ${fmtTime(state.hour)}. Натисніть ▶`, 'success');
      } catch (_) {
        showToast('Не вдалося прочитати сейв. Почніть нову гру.', 'danger');
      }
    }

    function resetGame() {
      closeSheet();
      refreshStartModalSave();
      document.getElementById('modal-start').classList.remove('hidden');
      if (state) { state.speed = 0; state.started = false; }
    }

    function exportSaveCode() {
      if (!state || !state.started) return;
      saveGame(true);
      const code = toBase64Utf8(JSON.stringify(state));
      if (!code) { showToast('Помилка експорту сейву.', 'danger'); return; }
      const inp = document.getElementById('save-code-input');
      if (inp) inp.value = code;
      let copied = false;
      try {
        const ta = document.createElement('textarea');
        ta.value = code;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        ta.remove();
      } catch (_) {}
      showToast(copied ? '📋 Код сейву скопійовано!' : '📋 Код сейву вставлено у поле нижче!', 'success');
    }

    function importSaveCode() {
      const inp = document.getElementById('save-code-input');
      if (!inp || !inp.value.trim()) { showToast('Вставте код сейву у поле!', 'warn'); return; }
      const decoded = fromBase64Utf8(inp.value.trim());
      if (!decoded) { showToast('❌ Некоректний Base64 код!', 'danger'); return; }
      try {
        const parsed = JSON.parse(decoded);
        if (!parsed || typeof parsed.day !== 'number') throw new Error('invalid');
        state = hydrateState(parsed);
        state.started = true;
        saveGame(true);
        setSpeed(0);
        switchTab('pult');
        updateAllUI();
        showToast(`✅ Сейв відновлено: День ${state.day}!`, 'success');
      } catch (_) {
        showToast('❌ Некоректний формат сейву!', 'danger');
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && state && state.started && !state.ended) {
        if (state.speed > 0) setSpeed(0);
        saveGame(true);
      }
    });
    window.addEventListener('pagehide', () => {
      if (state && state.started && !state.ended) saveGame(true);
    });
    window.addEventListener('beforeunload', () => {
      if (state && state.started && !state.ended) {
        saveGame(true);
      }
    });

    // =========================================================================
    // 5. FORMATTING & SYSTEM CALCULATIONS
    // =========================================================================
    function fmtMoney(v) {
      const s = v < 0 ? '-' : '';
      const a = Math.abs(v);
      if (a >= 1e6) return `${s}₴${(a / 1e6).toFixed(2)}M`;
      if (a >= 1e3) return `${s}₴${Math.round(a / 1e3)}т`;
      return `${s}₴${Math.round(a)}`;
    }
    function fmtTime(h) {
      const hh = Math.floor(h) % 24;
      const mm = Math.floor((h - Math.floor(h)) * 60);
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
    function fmtHoursMin(h) {
      const totalMin = Math.max(0, Math.round((h || 0) * 60));
      const hh = Math.floor(totalMin / 60);
      const mm = totalMin % 60;
      return `${hh}:${String(mm).padStart(2, '0')}`;
    }
    function toRoman(num) {
      const map = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];
      return map[num] || String(num);
    }

    function hasEmergency(type) {
      return state.emergencies.some(e => e.type === type);
    }
    function getAesBlockMW() {
      return state.upgrades.aesUpgrade ? 40 : 35;
    }
    function getStationAgeMult(ageDays) {
      const a = Math.max(0, ageDays || 0);
      const thr = BALANCE.ageThresholdDays;
      return a <= thr ? (1 + a * BALANCE.ageStepLow) : (1 + thr * BALANCE.ageStepLow + (a - thr) * BALANCE.ageStepHigh);
    }
    function getAesMaintPerHour(b) {
      return b && b.built ? Math.round(BALANCE.aesBaseMaintPerH * getStationAgeMult(b.ageDays)) : 0;
    }
    function getTesMaintPerHour(t) {
      return t && t.built ? Math.round(BALANCE.tesBaseMaintPerH * getStationAgeMult(t.ageDays)) : 0;
    }
    function getAesSellValue(b) {
      return Math.round(BALANCE.aesBuildCost * Math.max(0.25, 0.55 - (b.ageDays || 0) * 0.03));
    }
    function getTesSellValue(t) {
      return Math.round(BALANCE.tesBuildCost * Math.max(0.25, 0.55 - (t.ageDays || 0) * 0.03));
    }
    function getTesBlockMaxMW(t) {
      const base = (t ? t.maxMW : 24) + (state.upgrades.tesTurbines ? 6 : 0);
      return hasEmergency('tes_fire') ? base * 0.40 : base;
    }
    function getTesMaxMW() {
      const built = (state.tesBlocks || []).filter(t => t.built);
      if (built.length === 0) return 0;
      return built.reduce((s, t) => s + getTesBlockMaxMW(t), 0);
    }
    function getGesMaxMW() {
      const baseGes = state.ges.maxMW + (state.upgrades.gesTurbines ? 4 : 0);
      return baseGes * SEASONS[state.seasonIdx].hydroMod;
    }
    function getEffectiveImportLimitMW() {
      if (hasEmergency('interconnector_cut')) return 0;
      const baseLim = Math.min(20, state.interconnectorLimitMW);
      return baseLim + (state.emergencyImportLeftH > 0 ? 50 : 0);
    }
    function getEffectiveExportLimitMW() {
      if (hasEmergency('interconnector_cut')) return 0;
      return Math.min(20, state.interconnectorLimitMW);
    }
    function getTempCoeff(t) {
      if (t < 15) return 1 + (15 - t) * 0.015;
      if (t > 24) return 1 + (t - 24) * 0.020;
      return 1.0;
    }
    function getSpotPrice(h, sIdx, t) {
      if (h < 6) return 2500;
      if (h >= 7 && h < 10) return 9500;
      if (h >= 11 && h < 15) return sIdx === 1 ? 2000 : sIdx === 3 ? 6500 : 4200;
      if (h >= 17 && h < 22) return t < -10 ? 16000 : 13500;
      return 6800;
    }
    function getEffectiveHubLimit(hubKey) {
      const h = state.hubs[hubKey];
      let lim = h.limitMW;
      if (state.emergencies.some(e => e.type === 'substation_dmg' && e.hub === hubKey)) lim *= 0.60;
      if (state.temp > 30) lim *= 0.85;
      return Math.round(lim);
    }
    function getNonPaymentRate() {
      if (state.trust >= 55) return 0;
      return Math.min(0.30, ((55 - state.trust) / 55) * 0.30);
    }
    function getFixedOpexPerHour() {
      const aesMaint = (state.aesBlocks || []).reduce((s, b) => s + getAesMaintPerHour(b), 0);
      const tesMaint = (state.tesBlocks || []).reduce((s, t) => s + getTesMaintPerHour(t), 0);
      const raw = aesMaint + tesMaint + state.gpuCount * 10500 + state.bessCount * 9000 +
        (state.gaes.built ? 12000 : 0) + (state.solarMaxMW / 10) * 5500 +
        state.dieselCount * 3200 + state.totalCrews * 13000;
      return raw * state.cfg.opexMult;
    }
    function getEscalationLevel() {
      if (state.day >= state.cfg.stackDay) return 3;
      if (state.day >= Math.round(state.cfg.stackDay * 0.55)) return 2;
      return 1;
    }
    function getRawSolarOutput(h, maxMW, sIdx, wIdx) {
      if (hasEmergency('ice_storm')) return 0;
      const s = SEASONS[sIdx], w = WEATHERS[wIdx];
      if (h <= s.sunrise || h >= s.sunset) return 0;
      const sinV = Math.sin(Math.PI * (h - s.sunrise) / (s.sunset - s.sunrise));
      return maxMW * Math.pow(Math.max(0, sinV), 1.5) * s.kSolar * w.kWeather;
    }
    function getAvailableBaseBreakdown() {
      const blockMW = getAesBlockMW();
      const aes = state.aesBlocks.reduce((sum, b) => sum + (b.built && b.pprLeftH === 0 ? blockMW * (b.actualPct / 100) : 0), 0);
      const tes = (state.tesBlocks || []).reduce((sum, t) => sum + (t.built && t.maintLeftH === 0 ? getTesBlockMaxMW(t) * (t.actualPct / 100) : 0), 0);
      const gesMax = getGesMaxMW();
      const ges = gesMax * (state.ges.actualPct / 100);
      return { aes, tes, ges, total: aes + tes + ges };
    }
    function getAesSpinUpAuxMW() {
      return state.aesBlocks.filter(b => b.built && !b.on && b.spinUpMin > 0).length * 4.0;
    }
    function getBlackStartReserveMW() {
      const avail = getAvailableBaseBreakdown();
      const bessCap = state.bessCount * 20;
      const bessAvail = (state.bessCount > 0 && state.bessEnergyMWh > bessCap * 0.12) ? state.bessCount * 10 : 0;
      const gaesAvail = (state.gaes.built && state.gaes.energyMWh > 5) ? 25 : 0;
      const nonAesCap = avail.ges + avail.tes + state.gpuMW + state.dieselMW + bessAvail + gaesAvail;
      return Math.max(0, nonAesCap - state.pDem);
    }
    function getFeederQueues(f) {
      if (!f) return [];
      if (Array.isArray(f.queues)) return f.queues;
      return f.queue > 0 ? [f.queue] : [];
    }
    function isFeederInQueues(f, qList) {
      if (!qList || qList.length === 0) return false;
      const qs = getFeederQueues(f);
      return qs.some(q => qList.includes(q));
    }
    function formatFeederQueues(f) {
      const qs = getFeederQueues(f);
      return qs.length === 0 ? 'КРИТ' : `Ч${qs.join(',')}`;
    }
    function getActiveGpvQueues() {
      const present = [];
      [1, 2, 3].forEach(q => {
        if (state.feeders.some(f => !f.constructing && getFeederQueues(f).includes(q))) present.push(q);
      });
      return present;
    }
    function getOffQueues() {
      if (state.gpvMode === 0) return [];
      const active = getActiveGpvQueues();
      if (active.length === 0) return [];
      if (state.gpvMode >= active.length) return active.slice();
      const idx = state.gpvSlot % active.length;
      const q1 = active[idx];
      if (state.gpvMode === 1) return [q1];
      const q2 = active[(idx + 1) % active.length];
      return [q1, q2];
    }
    function getFeederSteadyDemand(f) {
      const frostBoost = f.frostPenaltyH > 0 ? 1.35 : 1.0;
      const drMod = f.drLeftH > 0 ? 0.50 : 1.0;
      const otMult = 1 + (f.overtime && f.overtime.active ? f.overtime.currentBonus : 0);

      if (f.type === 'transport') {
        const h = state.hour;
        if (h < 5.5 || h >= 23.5) return 0.4;
        const mPeak = Math.exp(-Math.pow(h - 8.5, 2) / 2.6);
        const ePeak = Math.exp(-Math.pow(h - 18.5, 2) / 3.0);
        return f.baseMW * (0.35 + 1.05 * mPeak + 0.95 * ePeak);
      }

      if (f.id === 'heat') {
        const heatMult = state.temp < 15
          ? 1 + (15 - state.temp) * 0.032
          : Math.max(0.35, 1 - (state.temp - 15) * 0.025);
        const diurnal = 1 + 0.18 * Math.exp(-Math.pow(state.hour - 8, 2) / 8) + 0.22 * Math.exp(-Math.pow(state.hour - 20, 2) / 10);
        return f.baseMW * heatMult * diurnal * drMod;
      }

      if (f.profile === 'flat') {
        return f.baseMW * (0.96 + 0.04 * Math.sin(state.hour * 0.5)) * drMod * otMult;
      }
      if (f.profile === 'ev') {
        const isNight = (state.hour >= 22 || state.hour < 6);
        const evCurve = isNight ? 1.45 : (state.hour >= 12 && state.hour <= 16 ? 0.85 : 0.55);
        return f.baseMW * evCurve * drMod * otMult;
      }
      if (f.profile === 'cold') {
        const sMod = state.seasonIdx === 1 ? 1.45 : state.seasonIdx === 3 ? 0.72 : 1.0;
        return f.baseMW * sMod * Math.min(1.25, getTempCoeff(state.temp)) * drMod * otMult;
      }
      if (f.profile === 'greenh') {
        const sMod = state.seasonIdx === 3 ? 1.50 : state.seasonIdx === 1 ? 0.65 : 1.05;
        return f.baseMW * sMod * drMod * otMult;
      }

      if (f.id === 'mall') {
        const mallCurve = 0.95 + 0.35 * Math.exp(-Math.pow(state.hour - 15, 2) / 28);
        return Math.min(5.5, f.baseMW * mallCurve * Math.min(1.15, getTempCoeff(state.temp))) * drMod * otMult;
      }

      const isRes = f.type === 'res';
      let a1 = isRes ? 0.45 : f.type === 'crit' ? 0.25 : 0.65;
      let a2 = isRes ? 0.85 : f.type === 'crit' ? 0.30 : 0.25;
      let nightBoost = 1.0;
      if (isRes && state.upgrades.nightTariff) {
        a2 *= 0.80;
        if (state.hour >= 23 || state.hour < 7) nightBoost = 1.15;
      }
      const curve = 1 + a1 * Math.exp(-Math.pow(state.hour - 9, 2) / 6) + a2 * Math.exp(-Math.pow(state.hour - 19.5, 2) / 8);
      return f.baseMW * curve * getTempCoeff(state.temp) * nightBoost * frostBoost * drMod * otMult;
    }

    function getBusyCrewsCount() {
      let busy = state.feeders.filter(f => f.outageLeftH > 0 && f.crewAssigned).length;
      state.emergencies.forEach(e => { if (e.type === 'substation_dmg' && e.crewsAssigned) busy += e.crewsAssigned; });
      return busy;
    }
    function assignFreeCrews() {
      let free = state.totalCrews - getBusyCrewsCount();
      if (free <= 0) return;
      const dmg = state.emergencies.find(e => e.type === 'substation_dmg' && !e.crewsAssigned);
      if (dmg && free >= 2) {
        dmg.crewsAssigned = 2;
        free -= 2;
      }
      for (let i = 0; i < state.feeders.length && free > 0; i++) {
        const f = state.feeders[i];
        if (f.outageLeftH > 0 && !f.crewAssigned) {
          f.crewAssigned = true;
          free -= 1;
        }
      }
    }

    function fMicroClear(f) {
      return !f.microOutageLeftH || f.microOutageLeftH <= 0;
    }

    // =========================================================================
    // 6. SIMULATION STEP
    // =========================================================================
    function stepSimulation(dtReal) {
      if (!state || !state.started || state.ended || state.speed === 0) return;

      if (state.blackoutRealLeft > 0) {
        state.blackoutRealLeft = Math.max(0, state.blackoutRealLeft - dtReal);
        const dtBH = (6.0 / BLACKOUT_REAL_SEC) * dtReal;
        state.hour += dtBH;
        state.totalHours += dtBH;
        while (state.hour >= 24) { state.hour -= 24; onNewDay(); }
        state.freq = 50.0; state.alarmSec = 0; state.achr1Sec = 0;
        state.pGen = 0; state.pDem = 0; state.importMW = 0; state.exportMW = 0;
        state.bessPowerMW = 0; state.gaes.powerMW = 0;
        state.hubs.N.loadMW = 0; state.hubs.S.loadMW = 0;
        state.hubs.N.lossMW = 0; state.hubs.S.lossMW = 0;
        state.feeders.forEach(f => { f.on = false; f.actualMW = 0; f.offHours += dtBH * 0.5; f.heat = Math.max(0, f.heat - dtBH * 20); });
        // Halve trust decay during active Black Start recovery so recovery is fair
        state.trust = Math.max(0, state.trust - 0.8 * dtBH);

        if (state.blackoutRealLeft <= 0) {
          let idx = 0;
          const hasBuiltAes = state.aesBlocks.some(b => b.built);
          state.aesBlocks.forEach(b => {
            if (b.built) {
              b.on = false; b.targetPct = 0; b.actualPct = 0;
              b.lockoutH = 0; b.spinUpMin = 0;
              b.needsBlackStartSync = true;
              b.blackStartLeftH = 1.0 + idx * 1.5;
              idx += 1;
            }
          });
          // Ensure generation stays in safe standby on Black Start so frequency doesn't spike to 52.50 Hz
          state.freq = 50.0;
          (state.tesBlocks || []).forEach(t => { if (t.built) { t.targetPct = 20; t.actualPct = 20; } });
          state.tes.targetPct = 20; state.tes.actualPct = 20;
          state.ges.auto = false; state.ges.targetPct = 0; state.ges.actualPct = 0;
          state.gpuTargetOn = false; state.gpuMW = 0; state.gpuWarmMin = 0;
          state.dieselTargetOn = false; state.dieselMW = 0; state.dieselWarmMin = 0;
          state.autoImportEnabled = false; state.importMW = 0;
          showToast(
            hasBuiltAes
              ? '⚡ Чорний старт! ТЕЦ у резерві (20%). Вмикайте КРИТ і запускайте АЕС по черзі.'
              : '⚡ Чорний старт! ТЕЦ у резерві (20%). Вмикайте КРИТ-споживачів по одному.',
            'warn'
          );
        }
        return;
      }

      const dtGameH = (dtReal * state.speed) / GAME_SEC_PER_HOUR;
      const dtGameMin = dtGameH * 60.0;

      state.hour += dtGameH;
      state.totalHours += dtGameH;
      while (state.hour >= 24) {
        state.hour -= 24;
        onNewDay();
      }

      if (state.outageCooldownReal > 0) state.outageCooldownReal = Math.max(0, state.outageCooldownReal - dtReal);
      if (state.microOutageCooldownReal > 0) state.microOutageCooldownReal = Math.max(0, state.microOutageCooldownReal - dtReal);
      if (state.achr1Cooldown > 0) state.achr1Cooldown = Math.max(0, state.achr1Cooldown - dtReal);
      if (state.transportDebuffLeftH > 0) state.transportDebuffLeftH = Math.max(0, state.transportDebuffLeftH - dtGameH);
      if (state.emergencyImportLeftH > 0) {
        state.emergencyImportLeftH = Math.max(0, state.emergencyImportLeftH - dtGameH);
        if (state.emergencyImportLeftH === 0) {
          showToast('🌐 Аварійний імпорт (+50 МВт) завершився. Повернення до штатного ліміту.', 'warn');
        }
      }

      // GPV Auto-Rotation every 3h (no 8h consecutive outages on 2-queue mode)
      const cyber = hasEmergency('cyberattack');
      const curSlot = Math.floor(state.hour / 3);
      if (curSlot !== state.gpvLastHourSlot) {
        state.gpvLastHourSlot = curSlot;
        if (state.gpvMode > 0 && !cyber) {
          const activeLen = Math.max(1, getActiveGpvQueues().length || 3);
          const step = state.gpvMode === 2 && activeLen >= 3 ? 2 : 1;
          state.gpvSlot = (state.gpvSlot + step) % activeLen;
          applyGpvSchedules(false);
          const qOff = getOffQueues();
          if (qOff.length > 0) showToast(`🔄 Ротація ГПВ (3г): вимкнено Ч${qOff.join(', Ч')}`, 'info');
        }
      }

      // Emergencies countdown & spawning
      for (let i = state.emergencies.length - 1; i >= 0; i--) {
        const e = state.emergencies[i];
        if (e.type === 'substation_dmg') {
          if (e.crewsAssigned >= 2) {
            e.leftH -= dtGameH;
            if (e.leftH <= 0) {
              state.emergencies.splice(i, 1);
              state.survivedEmergencies += 1;
              showToast(`✅ Підстанцію «${state.hubs[e.hub].name}» відновлено!`, 'success');
              assignFreeCrews();
            }
          }
        } else {
          e.leftH -= dtGameH;
          if (e.leftH <= 0) {
            state.emergencies.splice(i, 1);
            state.survivedEmergencies += 1;
            showToast(`✅ НС «${e.title}» завершилась!`, 'success');
          }
        }
      }

      state.nextEmgInH -= dtGameH;
      if (state.nextEmgInH <= 0) {
        const maxActive = getEscalationLevel() >= 3 ? 2 : 1;
        if (state.emergencies.length < maxActive) {
          spawnRandomEmergency();
        }
        state.nextEmgInH = state.cfg.emgIntervalH * (0.85 + Math.random() * 0.35);
      }

      // Industrial Overtime Shifts
      state.overtimeCooldownH = Math.max(0, state.overtimeCooldownH - dtGameH);
      if (state.overtimeCooldownH === 0) {
        const candidates = state.feeders.filter(f =>
          (f.type === 'biz' || f.type === 'contract') &&
          f.on && f.outageLeftH === 0 && !f.overtime.active
        );
        if (candidates.length > 0 && Math.random() < 0.16 * dtGameH) {
          const targetF = candidates[Math.floor(Math.random() * candidates.length)];
          const bonusPct = 0.25 + Math.random() * 0.10;
          targetF.overtime = {
            active: true,
            phase: 'rampUp',
            timerH: 1.2,
            targetBonus: bonusPct,
            currentBonus: 0
          };
          state.overtimeCooldownH = 18 + Math.random() * 12;
          showToast(`🏭 Понаднормова зміна на «${targetF.name}»: плавний ріст до +${Math.round(bonusPct * 100)}%`, 'warn');
        }
      }

      // AES Blocks
      state.aesBlocks.forEach(b => {
        if (!b.built && b.buildLeftH > 0) {
          b.buildLeftH = Math.max(0, b.buildLeftH - dtGameH);
          if (b.buildLeftH === 0) {
            b.built = true; b.on = false; b.targetPct = 0; b.actualPct = 0; b.ageDays = 0; b.campaignLeftH = b.campaignMaxH;
            showToast(`☢️ ${b.name} добудовано (вік 0д)! Готовий до пуску в меню АЕС.`, 'success');
          }
        }
        if (!b.built) return;
        b.ageDays = (b.ageDays || 0) + dtGameH / 24;
        if (b.lockoutH > 0) b.lockoutH = Math.max(0, b.lockoutH - dtGameH);
        if (b.blackStartLeftH > 0) {
          b.blackStartLeftH = Math.max(0, b.blackStartLeftH - dtGameH);
          if (b.blackStartLeftH === 0) showToast(`☢️ ${b.name} розблоковано після блекауту!`, 'warn');
        }
        if (!b.on && b.spinUpMin > 0) {
          if (state.freq < 48.80) {
            b.spinUpMin = 0;
            b.targetPct = 0;
            showToast(`💥 Пуск ${b.name} зірвано: провал частоти <48.8 Гц!`, 'danger');
          } else {
            b.spinUpMin += dtGameMin;
            if (b.spinUpMin >= 15) {
              b.spinUpMin = 0;
              b.needsBlackStartSync = false;
              b.actualPct = 5;
              b.on = true;
              showToast(`☢️ ${b.name} синхронізовано! Плавний розгін до ${b.targetPct}%...`, 'success');
            }
          }
        }

        if (b.pprLeftH === 0 && b.spinUpMin === 0 && b.blackStartLeftH === 0 && b.lockoutH === 0 && !b.needsBlackStartSync) {
          const prevPct = b.actualPct;
          if (b.actualPct < b.targetPct) {
            b.actualPct = Math.min(b.targetPct, b.actualPct + 66.0 * dtGameH);
          } else if (b.actualPct > b.targetPct) {
            b.actualPct = Math.max(b.targetPct, b.actualPct - 90.0 * dtGameH);
          }
          b.on = b.actualPct > 0.1;

          if (b.targetPct === 0 && prevPct > 0 && b.actualPct === 0) {
            b.lockoutH = 6.0;
            b.on = false;
            showToast(`☢️ ${b.name} повністю зупинено! Йодна яма: 6 год.`, 'warn');
          }
        }

        if (b.pprLeftH > 0) {
          b.pprLeftH = Math.max(0, b.pprLeftH - dtGameH);
          if (b.pprLeftH === 0) {
            b.campaignLeftH = b.campaignMaxH; b.pprWarned = false;
            showToast(`✅ ППР ${b.name} завершено! Можна запускати.`, 'success');
          }
        } else if (b.actualPct > 0) {
          b.campaignLeftH = Math.max(0, b.campaignLeftH - dtGameH * (b.actualPct / 100));
          if (b.campaignLeftH <= 24 && !b.pprWarned) {
            b.pprWarned = true;
            showToast(`⚠️ ${b.name}: ППР менш ніж за добу!`, 'warn');
          }
          if (b.campaignLeftH === 0) {
            b.on = false; b.targetPct = 0; b.actualPct = 0; b.pprLeftH = 20;
            showToast(`🛠️ ${b.name} вийшов у плановий ППР на 20 год.`, 'warn');
          }
        }
      });

      // ТЕЦ-1 & ТЕЦ-2 Blocks (build, age, ramp, wear)
      (state.tesBlocks || []).forEach(t => {
        if (!t.built && t.buildLeftH > 0) {
          t.buildLeftH = Math.max(0, t.buildLeftH - dtGameH);
          if (t.buildLeftH === 0) {
            t.built = true; t.health = 100; t.ageDays = 0; t.targetPct = 80; t.actualPct = 40;
            showToast(`🏭 ${t.name} добудовано (вік 0д)! Виходить на потужність.`, 'success');
          }
        }
        if (!t.built) return;
        t.ageDays = (t.ageDays || 0) + dtGameH / 24;
        if (state.temp < 0 && t.targetPct < 60) t.targetPct = 60;
        if (t.maintLeftH > 0) {
          t.maintLeftH = Math.max(0, t.maintLeftH - dtGameH);
          t.actualPct = 0;
          if (t.maintLeftH === 0) {
            t.health = 100; t.emergency = false;
            showToast(`✅ Ремонт ${t.name} завершено!`, 'success');
          }
        } else {
          const tesRampPerH = 100.0;
          if (t.actualPct < t.targetPct) t.actualPct = Math.min(t.targetPct, t.actualPct + tesRampPerH * dtGameH);
          else if (t.actualPct > t.targetPct) t.actualPct = Math.max(t.targetPct, t.actualPct - tesRampPerH * dtGameH);

          const baseWear = state.upgrades.tesTurbines ? 0.24 : 0.36;
          const wearRate = baseWear * (t.actualPct / 100) * (1 + (t.ageDays || 0) * 0.05);
          t.health = Math.max(0, t.health - wearRate * dtGameH);
          if (t.health < 20 && t.actualPct > 10 && Math.random() < 0.055 * dtGameH) {
            t.maintLeftH = 24; t.emergency = true; t.actualPct = 0;
            state.budget -= 550000;
            state.finToday.fines += 550000; state.finTotal.fines += 550000;
            showToast(`💥 Аварійна зупинка ${t.name} на 24 год (-₴550т)!`, 'danger');
          }
        }
      });
      // Keep legacy state.tes summary synced for HUD/SCADA checks
      const builtTes = (state.tesBlocks || []).filter(t => t.built);
      if (builtTes.length > 0) {
        state.tes.health = Math.min(...builtTes.map(t => t.health));
        state.tes.maintLeftH = builtTes.every(t => t.maintLeftH > 0) ? Math.min(...builtTes.map(t => t.maintLeftH)) : 0;
        state.tes.emergency = builtTes.some(t => t.emergency);
        state.tes.actualPct = builtTes.reduce((s, t) => s + t.actualPct, 0) / builtTes.length;
        state.tes.targetPct = builtTes.reduce((s, t) => s + t.targetPct, 0) / builtTes.length;
      } else {
        state.tes.health = 100; state.tes.maintLeftH = 0; state.tes.emergency = false; state.tes.actualPct = 0; state.tes.targetPct = 0;
      }

      // GPU
      const gasCut = hasEmergency('gas_pipe') ? 0.50 : 1.0;
      const coldGas = (state.temp < -10 && !state.upgrades.compressor) ? 0.70 : 1.0;
      const gpuMax = state.gpuCount * 5.0 * gasCut * coldGas;
      if (state.gpuTargetOn && state.gpuCount > 0) {
        state.gpuWarmMin = Math.min(10, state.gpuWarmMin + dtGameMin);
        state.gpuMW = state.gpuWarmMin >= 10 ? gpuMax : gpuMax * (state.gpuWarmMin / 10);
      } else {
        state.gpuWarmMin = Math.max(0, state.gpuWarmMin - dtGameMin * 2);
        state.gpuMW = 0;
      }

      // Diesel
      if (state.dieselRefillLeftH > 0) {
        state.dieselRefillLeftH = Math.max(0, state.dieselRefillLeftH - dtGameH);
        if (state.dieselRefillLeftH === 0) {
          state.dieselFuelMWh = state.dieselMaxFuelMWh;
          showToast('⛽ Бензовози прибули: дизель 100%!', 'success');
        }
      }
      const dieselMax = state.dieselCount * 2.5;
      if (state.dieselTargetOn && state.dieselCount > 0 && state.dieselFuelMWh > 0.05) {
        state.dieselWarmMin = Math.min(1, state.dieselWarmMin + dtGameMin);
        state.dieselMW = dieselMax * state.dieselWarmMin;
        state.dieselFuelMWh = Math.max(0, state.dieselFuelMWh - state.dieselMW * dtGameH);
        if (state.dieselFuelMWh <= 0.05) {
          state.dieselTargetOn = false; state.dieselMW = 0;
          showToast('⛽ Дизельна цистерна порожня! Замовте бензовоз.', 'danger');
        }
      } else {
        state.dieselWarmMin = 0; state.dieselMW = 0;
      }

      // Hubs trip countdown
      ['N', 'S'].forEach(k => {
        const h = state.hubs[k];
        if (h.tripLeftH > 0) {
          h.tripLeftH = Math.max(0, h.tripLeftH - dtGameH);
          if (h.tripLeftH === 0) { h.heat = 20; showToast(`✅ Вузол «${h.name}» знову в роботі!`, 'success'); }
        }
        h.loadMW = 0;
      });

      const baseAvail = getAvailableBaseBreakdown();
      state.spotPrice = getSpotPrice(state.hour, state.seasonIdx, state.temp);
      state.solarRawMW = getRawSolarOutput(state.hour, state.solarMaxMW, state.seasonIdx, state.weatherIdx);
      state.solarMW = state.solarRawMW * state.solarCurtailment;

      // Feeders demand
      const heatF = state.feeders.find(f => f.id === 'heat');
      const heatWorks = heatF && heatF.on && heatF.outageLeftH === 0 && fMicroClear(heatF) && state.hubs[heatF.hub].tripLeftH === 0;
      const isFreezingWeather = state.temp < -5;
      const tecHeatingFactor = baseAvail.tes > 0 ? 0.50 : 1.0;
      const repairSpeed = hasEmergency('ice_storm') ? 0.50 : 1.0;
      const adaptTrustSave = 1 - (state.adaptationPct / 100) * 0.25;
      const adaptWaveBoost = 1 + (state.adaptationPct / 100) * 0.15;

      let cityDem = getAesSpinUpAuxMW();
      let trustDeltaPerH = 0.95;
      if (state.freq >= 49.8 && state.freq <= 50.2 && state.blackoutRealLeft === 0) trustDeltaPerH += 0.35;
      let extraCritCount = 0;
      let revTariffH = 0;
      const offQs = getOffQueues();
      const bizRevMod = (state.transportDebuffLeftH > 0 ? 0.80 : 1.0) * (1 - getNonPaymentRate());

      state.feeders.forEach(f => {
        if (f.constructing) {
          f.actualMW = 0;
          f.on = false;
          f.waveMult = 1.0;
          f.buildLeftH = Math.max(0, (f.buildLeftH || 0) - dtGameH);
          if (f.buildLeftH <= 0) {
            f.constructing = false;
            f.offHours = 0;
            f.onMin = 0;
            f.peakMult = 1.15;
            f.on = true;
            f.manualOverride = null;
            SoundFX.playClick(760);
            showToast(`🏙️ Введено в експлуатацію «${f.name}» (${f.baseMW.toFixed(1)} МВт)!`, 'warn');
          }
          return;
        }
        if (f.queue === 0 && !f.baseCrit) extraCritCount += 1;
        if (f.frostPenaltyH > 0) f.frostPenaltyH = Math.max(0, f.frostPenaltyH - dtGameH);
        if (f.drLeftH > 0) f.drLeftH = Math.max(0, f.drLeftH - dtGameH);
        if (f.drCooldownH > 0) f.drCooldownH = Math.max(0, f.drCooldownH - dtGameH);

        if (f.overtime && f.overtime.active) {
          const ot = f.overtime;
          if (ot.phase === 'rampUp') {
            ot.timerH -= dtGameH;
            const progress = Math.max(0, Math.min(1, 1 - ot.timerH / 1.2));
            ot.currentBonus = ot.targetBonus * progress;
            if (ot.timerH <= 0) {
              ot.phase = 'hold';
              ot.timerH = 4.0 + Math.random() * 2.0;
              ot.currentBonus = ot.targetBonus;
            }
          } else if (ot.phase === 'hold') {
            ot.timerH -= dtGameH;
            if (ot.timerH <= 0) {
              ot.phase = 'rampDown';
              ot.timerH = 1.0;
            }
          } else if (ot.phase === 'rampDown') {
            ot.timerH -= dtGameH;
            const progress = Math.max(0, Math.min(1, ot.timerH / 1.0));
            ot.currentBonus = ot.targetBonus * progress;
            if (ot.timerH <= 0) {
              ot.active = false;
              ot.phase = 'idle';
              ot.currentBonus = 0;
            }
          }
        }

        if (f.outageLeftH > 0 && f.crewAssigned) {
          f.outageLeftH = Math.max(0, f.outageLeftH - dtGameH * repairSpeed);
          if (f.outageLeftH === 0) {
            f.crewAssigned = false;
            f.outagePartial = false;
            f.heat = 0;
            showToast(`🔧 «${f.name}» відремонтовано!`, 'success');
            assignFreeCrews();
          }
        }

        if (f.microOutageLeftH > 0) {
          f.microOutageLeftH = Math.max(0, f.microOutageLeftH - dtGameH);
          if (f.microOutageLeftH === 0) {
            f.peakMult = 1 + 0.25 * (state.upgrades.smartGrid ? 0.55 : 1.0);
            f.onMin = 0;
            showToast(`💡 Живлення «${f.name}» відновлено після мікрозбою.`, 'info');
          }
        }

        const hubTripped = state.hubs[f.hub].tripLeftH > 0;
        const isPartialOutage = f.outageLeftH > 0 && f.outagePartial;
        const effectivelyOn = f.on && (f.outageLeftH === 0 || isPartialOutage) && f.microOutageLeftH === 0 && !hubTripped;

        if (effectivelyOn) {
          f.onMin += dtGameMin;
          if (f.cleanStartLeftMin > 0) {
            if (state.freq < 49.50) f.cleanStartFailed = true;
            f.cleanStartLeftMin = Math.max(0, f.cleanStartLeftMin - dtGameMin);
            if (f.cleanStartLeftMin === 0 && !f.cleanStartFailed) {
              state.trust = Math.min(100, state.trust + 1.0);
              showToast(`⚡ Чистий пуск «${f.name}»! +1% довіри`, 'success');
            }
          }
          const inrushPart = Math.max(0, f.peakMult - 1) * Math.exp(-f.onMin / 15.0);
          const plateauPart = f.onMin < 120 ? Math.max(0, (f.peakMult - 1) * 0.42) * (1 - f.onMin / 120.0) * adaptWaveBoost : 0;
          f.waveMult = 1 + inrushPart + plateauPart;
          const steady = getFeederSteadyDemand(f);
          const partialMult = isPartialOutage ? 0.50 : 1.0;
          f.actualMW = steady * f.waveMult * partialMult;
          cityDem += f.actualMW;
          state.hubs[f.hub].loadMW += f.actualMW;

          let rate = f.tariff;
          if (f.type === 'res' && state.upgrades.nightTariff && (state.hour >= 23 || state.hour < 7)) rate *= 0.5;
          const revMult = (f.type === 'biz' || f.type === 'contract') ? bizRevMod : (1 - getNonPaymentRate());
          revTariffH += f.actualMW * rate * revMult;

          if (isPartialOutage) {
            f.offHours += dtGameH * 0.5;
            trustDeltaPerH -= 0.35 * adaptTrustSave;
          } else {
            f.offHours = Math.max(0, f.offHours - dtGameH * 2);
          }
        } else {
          f.actualMW = 0;
          f.waveMult = 1.0;
          f.offHours += dtGameH;
          if (f.type === 'res') {
            state.darkHoursAccum += dtGameH * 0.25;
            state.adaptationPct = Math.min(100, (state.darkHoursAccum / 48) * 100);
          }

          const isPlanned = f.queue > 0 && offQs.includes(f.queue) && f.manualOverride === null && f.outageLeftH === 0 && f.microOutageLeftH === 0 && !hubTripped;
          const isMicro = f.microOutageLeftH > 0 && f.outageLeftH === 0 && !hubTripped;

          if (f.type === 'transport' && ((state.hour >= 7 && state.hour < 10) || (state.hour >= 17 && state.hour < 20))) {
            trustDeltaPerH -= 3.2;
            if (state.hour >= 7 && state.hour < 10) state.transportDebuffLeftH = 3.0;
          } else if (f.baseCrit) {
            trustDeltaPerH -= 2.4;
          } else if (isMicro) {
            trustDeltaPerH -= 0.45 * adaptTrustSave;
          } else if (isPlanned) {
            trustDeltaPerH -= 0.28 * adaptTrustSave;
          } else {
            trustDeltaPerH -= 1.25;
          }

          if (f.contract && !f.contractFined) {
            f.contractOffMin += dtGameMin;
            if (f.contractOffMin >= 10) {
              f.contractFined = true;
              const drShield = f.drLeftH > 0;
              const fine = drShield ? 325000 : 650000;
              state.budget -= fine;
              state.finToday.fines += fine; state.finTotal.fines += fine;
              showToast(drShield
                ? `🛡️ DR зменшив штраф контракту «${f.name}» удвічі: -₴325т!`
                : `💸 Штраф контракту «${f.name}»: -₴650т!`, drShield ? 'warn' : 'danger');
            }
          }
        }

        if (f.type === 'res' && isFreezingWeather) {
          if (!effectivelyOn || isPartialOutage || !heatWorks) {
            f.freezeH += dtGameH * tecHeatingFactor * (isPartialOutage ? 0.5 : 1.0);
            if (f.freezeH >= state.cfg.freezeLimitH) {
              f.freezeH = 0; f.frostPenaltyH = 48;
              triggerLocalOutage(f, 'розмерзання труб!', 750000);
            }
          } else {
            f.freezeH = Math.max(0, f.freezeH - dtGameH * 2.5);
          }
        } else {
          f.freezeH = Math.max(0, f.freezeH - dtGameH * 3.0);
        }
      });

      // Short residential micro-outages
      if (state.microOutageCooldownReal === 0) {
        const resActive = state.feeders.filter(f =>
          f.type === 'res' && f.on && f.outageLeftH === 0 && f.microOutageLeftH === 0 && state.hubs[f.hub].tripLeftH === 0
        );
        if (resActive.length > 0 && Math.random() < 0.035 * dtReal * state.speed) {
          const victim = resActive[Math.floor(Math.random() * resActive.length)];
          const durMin = 20 + Math.round(Math.random() * 20);
          victim.microOutageLeftH = durMin / 60;
          victim.actualMW = 0;
          state.microOutageCooldownReal = 26.0;
          showToast(`⚡ Мікроперебій «${victim.name}» (~${durMin} хв): спрацював автомат ТП.`, 'warn');
        }
      }

      // Random local outages
      const swingRisk = (state.freq < 49.25 || state.freq > 50.75) ? 1.0 : 0.0;
      const stormRisk = hasEmergency('ice_storm') ? 0.65 : 0.0;
      if ((swingRisk > 0 || stormRisk > 0) && state.outageCooldownReal === 0) {
        const relayMod = state.upgrades.surgeRelay ? 0.40 : 1.0;
        const prob = (swingRisk * 0.07 + stormRisk * 0.045) * relayMod * dtReal * state.speed;
        if (Math.random() < prob) {
          const active = state.feeders.filter(f => f.on && f.outageLeftH === 0 && f.microOutageLeftH === 0 && state.hubs[f.hub].tripLeftH === 0);
          if (active.length > 0) {
            const victim = active[Math.floor(Math.random() * active.length)];
            triggerLocalOutage(victim, stormRisk > 0 ? 'обрив від обледеніння!' : 'перепад напруги!', 180000);
            state.outageCooldownReal = 12.0;
          }
        }
      }

      // Hubs Overheat & I²R Quadratic Transmission Losses (>85% load)
      ['N', 'S'].forEach(k => {
        const h = state.hubs[k];
        if (h.tripLeftH > 0) { h.lossMW = 0; return; }
        const effLim = getEffectiveHubLimit(k);
        const loadRatio = h.loadMW / Math.max(10, effLim);
        if (loadRatio > 0.85) {
          const excess = Math.min(1, (loadRatio - 0.85) / 0.15);
          h.lossMW = h.loadMW * (0.05 + 0.03 * excess * excess);
          cityDem += h.lossMW;
        } else {
          h.lossMW = 0;
        }
        if (h.loadMW > effLim) {
          const ratio = (h.loadMW - effLim) / Math.max(10, effLim);
          h.heat += (18 + ratio * 150) * dtReal * state.speed;
          if (h.heat >= 100) {
            h.heat = 100; h.tripLeftH = 2.0; h.lossMW = 0;
            state.budget -= 350000;
            state.finToday.fines += 350000; state.finTotal.fines += 350000;
            showToast(`💥 ПЕРЕГРІВ ВУЗЛА «${h.name}»! Вибито на 2:00 (-₴350т)!`, 'danger');
          }
        } else {
          h.heat = Math.max(0, h.heat - 14 * dtReal * state.speed);
        }
      });

      if (extraCritCount > 0) trustDeltaPerH -= extraCritCount * (state.gpvMode > 0 ? 1.15 : 0.45);
      state.trust = Math.max(0, Math.min(100, state.trust + trustDeltaPerH * dtGameH));
      state.trustSum += state.trust; state.trustSamples += 1;

      if (state.trust >= 12) state.trustAlert10Shown = false;
      if (state.trust >= 7) state.trustAlert5Shown = false;
      if (state.trust < 5) {
        if (!state.trustAlert5Shown) {
          state.trustAlert5Shown = true;
          state.trustAlert10Shown = true;
          SoundFX.playWarning();
          showToast('🚨 КРИТИЧНО: Довіра нижче 5%! Негайно стабілізуйте мережу!', 'danger');
        }
      } else if (state.trust < 10) {
        if (!state.trustAlert10Shown) {
          state.trustAlert10Shown = true;
          SoundFX.playWarning();
          showToast('⚠️ УВАГА: Довіра нижче 10%! Ризик поразки!', 'warn');
        }
      }

      // ГЕС-3 Reservoir Dynamics & Slow Ramping (~10 game min per 20% = 120%/h)
      const gesMaxMW = getGesMaxMW();
      if (typeof state.ges.reservoirPct !== 'number') state.ges.reservoirPct = 85;
      const isNightRefill = state.hour >= 0 && state.hour < 6;
      const hydroDropMod = hasEmergency('hydro_drop') ? 0.25 : 1.0;
      const hydroInflow = (isNightRefill ? 9.5 : 6.0) * SEASONS[state.seasonIdx].hydroMod * hydroDropMod;
      const hydroOutflow = 14.0 * (state.ges.actualPct / 100);
      state.ges.reservoirPct = Math.max(0, Math.min(100, state.ges.reservoirPct + (hydroInflow - hydroOutflow) * dtGameH));

      const isEveningPeak = (state.hour >= 17 && state.hour < 22);
      const hydroReserved = !cyber && state.upgrades.scadaHydro && state.automation.hydroReserve && !isEveningPeak && state.ges.reservoirPct <= 35;

      if (state.ges.auto && !cyber) {
        const nonGesGen = baseAvail.aes + baseAvail.tes + state.solarMW + state.gpuMW + state.dieselMW;
        const neededGesMW = Math.max(0, cityDem - nonGesGen);
        const rawTargetPct = gesMaxMW > 0 ? Math.min(100, (neededGesMW / gesMaxMW) * 100) : 0;
        state.ges.targetPct = (state.ges.reservoirPct <= 1 || hydroReserved) ? 0 : Math.round(rawTargetPct / 5) * 5;
      }
      if (state.ges.reservoirPct <= 0.5) {
        state.ges.targetPct = 0;
      }
      const gesRampPerH = 120.0;
      if (state.ges.actualPct < state.ges.targetPct) {
        state.ges.actualPct = Math.min(state.ges.targetPct, state.ges.actualPct + gesRampPerH * dtGameH);
      } else if (state.ges.actualPct > state.ges.targetPct) {
        state.ges.actualPct = Math.max(state.ges.targetPct, state.ges.actualPct - gesRampPerH * dtGameH);
      }
      const curGesMW = state.ges.reservoirPct <= 0.1 ? 0 : gesMaxMW * (state.ges.actualPct / 100);

      // ГАЕС
      const preGaesGen = baseAvail.aes + baseAvail.tes + curGesMW + state.solarMW + state.gpuMW + state.dieselMW;
      const isPeakHour = (state.hour >= 17 && state.hour < 22);
      if (state.gaes.built) {
        let gTarget = 0;
        const gDiff = preGaesGen - cityDem;
        if (state.gaes.mode === 'pump' && state.gaes.energyMWh < state.gaes.capMWh) {
          gTarget = -state.gaes.maxMW;
        } else if (state.gaes.mode === 'turb' && state.gaes.energyMWh > 1.0) {
          gTarget = state.gaes.maxMW;
        } else if ((state.gaes.mode === 'auto' || state.gaes.mode === 'peak') && !cyber) {
          if (gDiff > 1.5 && state.gaes.energyMWh < state.gaes.capMWh) gTarget = -Math.min(state.gaes.maxMW, gDiff);
          else if (gDiff < -1.5 && state.gaes.energyMWh > 1.0 && (state.gaes.mode === 'auto' || isPeakHour)) gTarget = Math.min(state.gaes.maxMW, -gDiff);
        }
        const maxRamp = (state.gaes.maxMW / 5.0) * dtGameMin;
        const delta = gTarget - state.gaes.powerMW;
        state.gaes.powerMW += Math.max(-maxRamp, Math.min(maxRamp, delta));
        if (state.gaes.powerMW > 0 && state.gaes.energyMWh <= 0.1) state.gaes.powerMW = 0;
        if (state.gaes.powerMW < 0 && state.gaes.energyMWh >= state.gaes.capMWh - 0.1) state.gaes.powerMW = 0;
        if (state.gaes.powerMW > 0) state.gaes.energyMWh -= (state.gaes.powerMW * dtGameH) / 0.8544;
        else if (state.gaes.powerMW < 0) state.gaes.energyMWh += (-state.gaes.powerMW * dtGameH) * 0.8544;
        state.gaes.energyMWh = Math.max(0, Math.min(state.gaes.capMWh, state.gaes.energyMWh));
      } else {
        state.gaes.powerMW = 0;
      }

      // Import -> BESS -> Export balancing
      const localGen = preGaesGen + Math.max(0, state.gaes.powerMW);
      const effectiveCityDem = cityDem + Math.max(0, -state.gaes.powerMW);
      const impLimit = getEffectiveImportLimitMW();
      const expLimit = getEffectiveExportLimitMW();

      const bessCap = state.bessCount * 20;
      const bessMaxMW = state.bessCount * 10;
      const bessMinMWh = bessCap * 0.10;
      const isCheapHour = (state.hour < 6 || state.spotPrice <= 2600);
      const anyWave = state.feeders.some(f => f.on && f.outageLeftH === 0 && f.microOutageLeftH === 0 && f.waveMult > 1.15);

      let impMW = 0, expMW = 0, bessP = 0;
      const rawDiff = localGen - effectiveCityDem;

      if (rawDiff < 0) {
        let deficit = -rawDiff;
        const merit = (state.automation && state.automation.meritOrder) || 'balance';
        const allowDis = (state.bessMode === 'auto') || (state.bessMode === 'peak' && (isPeakHour || anyWave)) || (state.bessMode === 'arb' && isPeakHour);
        const canBess = !cyber && state.bessCount > 0 && state.bessEnergyMWh > bessMinMWh && (merit === 'reserve' ? (isPeakHour || anyWave) : allowDis);
        const canImp = state.autoImportEnabled && !cyber && impLimit > 0;

        if (merit === 'economy') {
          // Economy: drain BESS first (cheaper), then Import
          if (canBess && deficit > 0.05) {
            bessP = Math.min(deficit, bessMaxMW);
            deficit -= bessP;
          }
          if (canImp && deficit > 0.05) {
            impMW = Math.min(deficit, impLimit);
            deficit -= impMW;
          }
        } else {
          // Balance / Reserve: Import first, then BESS
          if (canImp && deficit > 0.05) {
            impMW = Math.min(deficit, impLimit);
            deficit -= impMW;
          }
          if (canBess && deficit > 0.05) {
            bessP = Math.min(deficit, bessMaxMW);
            deficit -= bessP;
          }
        }
      } else if (rawDiff > 0) {
        let surplus = rawDiff;
        if (!cyber && state.bessCount > 0 && state.bessEnergyMWh < bessCap - 0.05) {
          const chg = Math.min(surplus, bessMaxMW);
          bessP = -chg;
          surplus -= chg;
        }
        if (surplus > 0.05 && expLimit > 0) {
          expMW = Math.min(surplus, expLimit);
        }
      }

      if (!cyber && state.bessMode === 'arb' && isCheapHour && state.bessCount > 0 && state.bessEnergyMWh < bessCap - 0.1 && bessP <= 0 && impLimit > impMW) {
        const extraChg = Math.min(bessMaxMW + bessP, impLimit - impMW);
        if (extraChg > 0.1) {
          bessP -= extraChg;
          impMW += extraChg;
        }
      }

      if (bessP > 0) state.bessEnergyMWh = Math.max(0, state.bessEnergyMWh - (bessP * dtGameH) / 0.938);
      else if (bessP < 0) state.bessEnergyMWh = Math.min(bessCap, state.bessEnergyMWh + (-bessP * dtGameH) * 0.938);

      state.bessPowerMW = bessP;
      state.importMW = impMW;
      state.exportMW = expMW;
      state.pGen = localGen + Math.max(0, bessP) + impMW;
      state.pDem = effectiveCityDem + Math.max(0, -bessP) + expMW;
      state.exportedMWhTotal += expMW * dtGameH;

      // Auto-balance overfrequency protection (>50.55 Hz): shed GPU and trim TES gently
      if (!cyber && state.autoImportEnabled && state.freq > 50.55 && (state.pGen - state.pDem) > 2.0) {
        if (state.gpuTargetOn && state.gpuMW > 0.5) {
          state.gpuTargetOn = false;
          showToast('🛡️ АВТО: вимкнено ГПУ через профіцит (>50.5 Гц).', 'info');
        } else if (state.temp >= 0) {
          (state.tesBlocks || []).forEach(t => { if (t.built && t.targetPct > 20) t.targetPct = Math.max(20, t.targetPct - 10); });
        }
      }

      // Smart SCADA Autopilot Rules (v2.3.0)
      if (!cyber && state.blackoutRealLeft === 0 && state.automation) {
        const bessPctNow = bessCap > 0 ? (state.bessEnergyMWh / bessCap) * 100 : 0;
        const netBalance = state.pGen - state.pDem;

        // 1. Auto-GPU Peak Schedule (16:40 - 22:00)
        if (state.upgrades.scadaGpu && state.automation.autoGpuPeak && state.gpuCount > 0) {
          const shouldGpu = (state.hour >= 16.65 && state.hour < 22.0) || netBalance < -2.0;
          if (shouldGpu && !state.gpuTargetOn) {
            state.gpuTargetOn = true;
            showToast('🤖 АВТО-ГПУ: прогрів перед вечірнім піком.', 'info');
          } else if (!shouldGpu && state.gpuTargetOn && netBalance > 5.0 && state.hour < 16.5) {
            state.gpuTargetOn = false;
          }
        }

        // 2. Auto-DR Shield for Contract Factories
        if (state.upgrades.scadaDr && state.automation.autoDr && state.budget >= 250000) {
          const offQsNow = getOffQueues();
          const needDr = (netBalance < -3.0) || (state.gpvMode > 0 && state.feeders.some(f => f.contract && offQsNow.includes(f.queue)));
          if (needDr) {
            const target = state.feeders.find(f => f.contract && f.on && !f.constructing && f.outageLeftH === 0 && f.microOutageLeftH === 0 && f.drLeftH === 0 && f.drCooldownH === 0);
            if (target) {
              state.budget -= 45000;
              state.finToday.costDR += 45000; state.finTotal.costDR += 45000;
              target.drLeftH = 3.0; target.drCooldownH = 6.0;
              showToast(`🤖 АВТО-DR: активовано −50% на «${target.name}»!`, 'success');
            }
          }
        }

        // 3. Auto-GPV by Deficit / Low BESS
        if (state.upgrades.scadaGpv && state.automation.autoGpv) {
          if (state.gpvMode === 0 && (netBalance < -3.2 || (bessCap > 0 && bessPctNow < 22 && netBalance < -0.5))) {
            state.gpvMode = 1;
            applyGpvSchedules(true);
            showToast('🤖 АВТО-ГПВ: увімкнено 1 ЧЕРГУ через дефіцит/BESS.', 'warn');
          } else if (state.gpvMode > 0 && netBalance > 5.5 && state.freq >= 50.05 && (bessCap === 0 || bessPctNow > 45)) {
            state.gpvMode = 0;
            applyGpvSchedules(true);
            showToast('🤖 АВТО-ГПВ: профіцит — ГПВ вимкнено.', 'success');
          }
        }

        // 4. Smart Auto-Restore after ACHR-1 (one feeder at a time when surplus >= 6 MW)
        if (state.upgrades.scadaRestore && state.automation.autoRestoreAchr && netBalance > 6.0 && state.freq >= 49.95) {
          const shedF = state.feeders.find(f => !f.on && !f.constructing && f.achrShed && f.outageLeftH === 0 && f.microOutageLeftH === 0 && state.hubs[f.hub].tripLeftH === 0);
          if (shedF) {
            turnFeederOn(shedF, true);
            shedF.manualOverride = null;
            showToast(`🤖 АВТО-відновлення: підключено «${shedF.name}» після АЧР.`, 'success');
          }
        }
      }

      // Frequency Inertia & 12s Lookahead Prediction
      const df = (((state.pGen - state.pDem) / Math.max(12, state.pDem)) * (50 / 14) - 0.08 * (state.freq - 50)) * dtReal * state.speed;
      state.freq = Math.max(46.5, Math.min(52.5, state.freq + df));

      const instDrift = ((state.pGen - state.pDem) / Math.max(12, state.pDem)) * (50 / 14) - 0.08 * (state.freq - 50);
      state.predictedFreq = Math.max(46.5, Math.min(52.5, state.freq + instDrift * 12.0));

      // Inter-hub power flow (North -> South)
      const southShare = state.hubs.S.loadMW / Math.max(1, state.hubs.N.loadMW + state.hubs.S.loadMW);
      const southLocalShare = 0.32;
      state.interHubFlowMW = (southShare - southLocalShare) * state.pDem;

      // Accident Risk (0-100%)
      const freqDev = Math.abs(state.freq - 50.0);
      const freqRisk = freqDev > 0.25 ? Math.min(55, ((freqDev - 0.25) / 2.25) * 55) : 0;
      const hubMaxPct = Math.max(
        state.hubs.N.loadMW / Math.max(1, getEffectiveHubLimit('N')),
        state.hubs.S.loadMW / Math.max(1, getEffectiveHubLimit('S'))
      );
      const hubRisk = hubMaxPct > 0.80 ? Math.min(35, ((hubMaxPct - 0.80) / 0.25) * 35) : 0;
      const emgRisk = state.emergencies.length * 14 + (state.alarmSec / ACHR_LIMIT_SEC) * 30;
      const targetRisk = Math.max(0, Math.min(100, freqRisk + hubRisk + emgRisk));
      state.accidentRisk += (targetRisk - state.accidentRisk) * Math.min(1, dtReal * 2.5);

      if (state.freq < 49.10 && state.achr1Cooldown === 0) {
        state.achr1Sec += dtReal;
        SoundFX.playAcrTick();
        if (state.achr1Sec >= ACHR1_LIMIT_SEC) triggerAchrStage1();
      } else {
        state.achr1Sec = Math.max(0, state.achr1Sec - dtReal * 2.0);
      }

      if (state.freq < 47.50 || state.freq > 51.50) {
        state.alarmSec += dtReal;
        SoundFX.playAcrTick();
        if (state.alarmSec >= ACHR_LIMIT_SEC) {
          triggerBlackout(state.freq > 51.50 ? 'Надлишок генерації (>51.5 Гц)' : 'Системний розвал (<47.5 Гц)');
          return;
        }
      } else {
        state.alarmSec = Math.max(0, state.alarmSec - dtReal * 2.0);
      }

      // Financials: Standard import is 1.5x export price; Emergency import is 2x standard import (3.0x export)
      const exportRate = state.spotPrice;
      const stdImportRate = state.spotPrice * 1.5;
      const baseImpLimit = Math.min(20, state.interconnectorLimitMW);
      const stdImpMW = Math.min(state.importMW, baseImpLimit);
      const emgImpMW = Math.max(0, state.importMW - baseImpLimit);

      const revExportH = state.exportMW * exportRate;
      const costBaseH = baseAvail.aes * 1800 + baseAvail.tes * state.tes.opex + curGesMW * state.ges.opex;
      const costFuelH = state.gpuMW * 5500 + state.dieselMW * 14500 + Math.abs(state.bessPowerMW) * 400 + state.solarMW * 200;
      const costImportH = stdImpMW * stdImportRate + emgImpMW * (stdImportRate * 2.0);
      const costCurtailH = Math.max(0, state.solarRawMW - state.solarMW) * 1800;
      const costOpexH = getFixedOpexPerHour();

      const dtRevT = revTariffH * dtGameH, dtRevE = revExportH * dtGameH;
      const dtBase = costBaseH * dtGameH, dtFuel = costFuelH * dtGameH, dtImp = costImportH * dtGameH, dtOpex = costOpexH * dtGameH, dtCurt = costCurtailH * dtGameH;

      state.budget += (dtRevT + dtRevE) - (dtBase + dtFuel + dtImp + dtOpex + dtCurt);
      state.finToday.revTariff += dtRevT; state.finTotal.revTariff += dtRevT;
      state.finToday.revExport += dtRevE; state.finTotal.revExport += dtRevE;
      state.finToday.costBase  += dtBase; state.finTotal.costBase  += dtBase;
      state.finToday.costFuel  += dtFuel; state.finTotal.costFuel  += dtFuel;
      state.finToday.costImport += dtImp; state.finTotal.costImport += dtImp;
      state.finToday.costOpex  += dtOpex; state.finTotal.costOpex  += dtOpex;
      state.finToday.costCurtail += dtCurt; state.finTotal.costCurtail += dtCurt;

      // History sampling
      state.history.sampleAccum += dtReal;
      if (state.history.sampleAccum >= 0.45) {
        state.history.sampleAccum = 0;
        state.history.freq.push(state.freq);
        state.history.gen.push(state.pGen);
        state.history.dem.push(state.pDem);
        if (state.history.freq.length > 90) {
          state.history.freq.shift(); state.history.gen.shift(); state.history.dem.shift();
        }
      }

      // Game Over check
      if (state.budget < -1800000 || state.trust <= 0) {
        state.ended = true; state.speed = 0;
        safeStorage.remove(SAVE_KEY);
        showEventModal(
          'ЗМІНУ ПРОВАЛЕНО',
          state.trust <= 0 ? 'Суспільна довіра впала до 0%' : 'Банкрутство енергооператора',
          `Ви протримались ${state.day} діб. Накопичено ${state.blackoutCount} розвалів та ${state.achr1Count} спрацювань АЧР-1.`,
          [{ label: 'Почати нову зміну', cls: 'primary-cta', fn: () => { closeEventModal(); resetGame(); } }]
        );
      }
    }

    function onNewDay() {
      // Diagnostic Daily Digest before resetting finToday (v2.3.0)
      const ftPrev = state.finToday;
      const prevNet = ftPrev.revTariff + ftPrev.revExport + ftPrev.revFees - ftPrev.costBase - ftPrev.costFuel - ftPrev.costImport - ftPrev.costOpex - ftPrev.costCurtail - ftPrev.costDR - ftPrev.fines;
      let diagTip = 'Відмінний баланс зміни — система працює стабільно!';
      if (ftPrev.fines >= 300000) diagTip = `Найбільші втрати: штрафи/ремонти (-${fmtMoney(ftPrev.fines)}). Увімкніть Авто-DR або бережіть черги.`;
      else if (ftPrev.costImport >= 450000) diagTip = `Переплата за імпорт (-${fmtMoney(ftPrev.costImport)}). Спробуйте режим «Економ» або заряд BESS вночі.`;
      else if (ftPrev.costFuel >= 500000) diagTip = `Високі витрати на ГПУ/паливо (-${fmtMoney(ftPrev.costFuel)}). Пора інвестувати в АЕС або СЕС.`;
      state.lastDayDigest = { day: state.day, net: prevNet, tip: diagTip };
      showToast(`📊 Підсумок Д${state.day}: ${prevNet >= 0 ? '+' : ''}${fmtMoney(prevNet)}. ${diagTip}`, prevNet >= 0 ? 'success' : 'warn');

      state.day += 1;

      // 20-Day Campaign Victory Check (v2.3.0)
      if (state.day >= 20 && !state.victoryShown) {
        state.victoryShown = true;
        setSpeed(0);
        const avgTrust = Math.round(state.trustSum / Math.max(1, state.trustSamples));
        const rank = (state.blackoutCount === 0 && avgTrust >= 80) ? 'S (Легенда диспетчерської)'
          : (state.blackoutCount <= 1 && avgTrust >= 65) ? 'A (Головний інженер)'
          : (avgTrust >= 50) ? 'B (Надійний диспетчер)' : 'C (Вижив у штормі)';
        showEventModal(
          '🏆 ПЕРЕМОГА • 20 ДІБ',
          `Енергосистему збережено! Ранг: ${rank}`,
          `Ви пройшли 20-добову кампанію! Бюджет: ${fmtMoney(state.budget)}, середня довіра: ${avgTrust}%, розвалів: ${state.blackoutCount}, експорт: ${state.exportedMWhTotal.toFixed(0)} МВт·г.`,
          [
            { label: 'Продовжити в нескінченному режимі →', cls: 'primary-cta', fn: () => { closeEventModal(); setSpeed(1); } },
            { label: 'Почати нову кампанію', cls: 'action-btn', fn: () => { closeEventModal(); resetGame(); } }
          ]
        );
      }
      state.seasonIdx = Math.floor((state.day - 1) / 5) % 4;
      state.weatherIdx = Math.floor(Math.random() * WEATHERS.length);
      const s = SEASONS[state.seasonIdx], w = WEATHERS[state.weatherIdx];
      state.temp = Math.round(s.baseTemp + w.tempMod + (Math.random() - 0.5) * s.tempSwing);

      state.feeders.forEach(f => { f.contractOffMin = 0; f.contractFined = false; });
      state.finToday = { revTariff: 0, revExport: 0, revFees: 0, costBase: 0, costFuel: 0, costImport: 0, costOpex: 0, costCurtail: 0, costDR: 0, fines: 0 };

      if (hasEmergency('regulator_audit')) {
        const extraC = state.feeders.filter(f => f.queue === 0 && !f.baseCrit).length;
        if (extraC > 0) {
          state.budget -= 1200000;
          state.finToday.fines += 1200000; state.finTotal.fines += 1200000;
          showToast('⚖️ Ревізія: штраф ₴1.20M за зайвий КРИТ!', 'danger');
        }
      }

      // 1. Horizontal Residential / Municipal Growth: spawn in "Under Construction" state first
      if (state.day >= state.nextResDay && state.nextResIdx < GROWTH_RES_TPLS.length && state.feeders.length < MAX_FEEDERS) {
        const tpl = GROWTH_RES_TPLS[state.nextResIdx++];
        const nf = makeFeeder(tpl);
        const buildH = 30; // ~1.25 game days advance notice
        const jitter = 0.90 + Math.random() * 0.20; // approximate ±10%
        nf.constructing = true;
        nf.buildTotalH = buildH;
        nf.buildLeftH = buildH;
        nf.buildEstMW = Math.max(0.5, Math.round(tpl.baseMW * jitter * 2) / 2);
        nf.on = false;
        nf.actualMW = 0;
        nf.manualOverride = null;
        state.feeders.push(nf);
        state.nextResDay = state.day + 4;
        showToast(`🏗️ Почато будівництво «${tpl.name}» (~${nf.buildEstMW.toFixed(1)} МВт, запуск за ${fmtHoursMin(buildH)})!`, 'info');
      }

      // 2. Vertical Residential Growth (existing districts expand phases up to 2.5x initial demand)
      if (state.day >= state.nextResExpandDay) {
        const resList = state.feeders.filter(f => f.type === 'res' && f.baseMW < (f.initialBaseMW || f.baseMW) * 2.5 - 0.1);
        if (resList.length > 0) {
          const targetRes = resList[Math.floor(Math.random() * resList.length)];
          const maxResMW = +((targetRes.initialBaseMW || targetRes.baseMW) * 2.5).toFixed(1);
          const stepMW = +(targetRes.initialBaseMW * (0.22 + Math.random() * 0.13)).toFixed(1);
          const nextMW = Math.min(maxResMW, +(targetRes.baseMW + stepMW).toFixed(1));
          const actualAdd = +(nextMW - targetRes.baseMW).toFixed(1);
          if (actualAdd > 0.1) {
            targetRes.baseMW = nextMW;
            targetRes.phase += 1;
            const multNow = (targetRes.baseMW / (targetRes.initialBaseMW || targetRes.baseMW)).toFixed(2);
            state.nextResExpandDay = state.day + (state.trust >= 70 ? 3 : 4);
            showToast(`🏗️ Розбудова «${targetRes.name}» (Черга ${toRoman(targetRes.phase)}): +${actualAdd} МВт (×${multNow} від бази)!`, 'info');
          }
        }
      }

      // 3. Ongoing Business Connection & Modernization Offers (up to 3.0x initial demand, ONLY with player approval)
      if (state.day >= state.nextBizDay && state.trust >= 40) {
        const trustBonus = state.trust >= 75 ? 3 : 4;
        state.nextBizDay = state.day + trustBonus;

        const canNewBiz = state.nextBizIdx < GROWTH_BIZ_TPLS.length && state.feeders.length < MAX_FEEDERS;
        const indList = state.feeders.filter(f => (f.type === 'biz' || f.type === 'contract') && f.baseMW < (f.initialBaseMW || f.baseMW) * 3.0 - 0.1);
        const preferModernize = indList.length > 0 && (!canNewBiz || Math.random() < 0.65);

        if (preferModernize) {
          const targetInd = indList[Math.floor(Math.random() * indList.length)];
          const initMW = targetInd.initialBaseMW || targetInd.baseMW;
          const maxIndMW = +(initMW * 3.0).toFixed(1);
          const stepMW = +(initMW * (0.35 + Math.random() * 0.25)).toFixed(1);
          const nextMW = Math.min(maxIndMW, +(targetInd.baseMW + stepMW).toFixed(1));
          const addMW = +(nextMW - targetInd.baseMW).toFixed(1);
          const fee = Math.round(addMW * 165000);
          const multAfter = (nextMW / initMW).toFixed(2);
          setSpeed(0);
          showEventModal(
            'МОДЕРНІЗАЦІЯ ЗАВОДУ',
            `Розширення: ${targetInd.name}`,
            `Підприємство «${targetInd.name}» (вузол «${state.hubs[targetInd.hub].name}») запитує погодження на модернізацію цехів: +${addMW} МВт (зросте до ×${multAfter} від початкової, ліміт ×3.0). Разовий внесок: ${fmtMoney(fee)}.`,
            [
              {
                label: `Погодити модернізацію (+${fmtMoney(fee)})`,
                cls: 'primary-cta',
                fn: () => {
                  state.budget += fee;
                  state.finToday.revFees += fee; state.finTotal.revFees += fee;
                  targetInd.baseMW = nextMW;
                  targetInd.phase += 1;
                  closeEventModal();
                  showToast(`🏭 «${targetInd.name}» модернізовано до ×${multAfter} (+${addMW} МВт)!`, 'success');
                  updateAllUI();
                }
              },
              {
                label: 'Відмовити (зберегти запас потужності)',
                cls: 'action-btn',
                fn: () => { closeEventModal(); }
              }
            ]
          );
        } else if (canNewBiz) {
          const tpl = GROWTH_BIZ_TPLS[state.nextBizIdx++];
          const profLabel = tpl.profile === 'ev' ? 'нічний пік EV' : tpl.profile === 'cold' ? 'літній пік охолодження' : tpl.profile === 'greenh' ? 'зимовий обігрів' : tpl.profile === 'flat' ? 'рівний 24/7' : 'денний графік';
          setSpeed(0);
          showEventModal(
            'ІНВЕСТ-ЗАПИТ',
            `Приєднання: ${tpl.name}`,
            `Інвестор готовий сплатити разовий внесок ${fmtMoney(tpl.fee)} за приєднання до вузла «${state.hubs[tpl.hub].name}». Навантаження: ~${tpl.baseMW} МВт (${profLabel}), тариф ${tpl.tariff} ₴/МВт·г.`,
            [
              {
                label: `Приєднати (+${fmtMoney(tpl.fee)})`,
                cls: 'primary-cta',
                fn: () => {
                  state.budget += tpl.fee;
                  state.finToday.revFees += tpl.fee; state.finTotal.revFees += tpl.fee;
                  state.feeders.push(makeFeeder(tpl));
                  closeEventModal();
                  showToast(`🏗️ Підключено «${tpl.name}» (+${fmtMoney(tpl.fee)})!`, 'success');
                  updateAllUI();
                }
              },
              {
                label: 'Відмовити (зберегти запас мережі)',
                cls: 'action-btn',
                fn: () => { closeEventModal(); }
              }
            ]
          );
        }
      }
    }

    function triggerLocalOutage(f, reason, cost) {
      if (f.outageLeftH > 0) return;
      f.outageLeftH = 2.0;
      f.microOutageLeftH = 0;
      f.crewAssigned = false;
      if (f.type === 'res') {
        f.outagePartial = true;
        f.actualMW = f.actualMW * 0.5;
      } else {
        f.outagePartial = false;
        f.actualMW = 0;
      }
      if (cost) {
        state.budget -= cost;
        state.finToday.fines += cost; state.finTotal.fines += cost;
      }
      assignFreeCrews();
      SoundFX.playWarning();
      const halfTag = f.outagePartial ? ' (−50% потужності)' : '';
      showToast(`⚠️ Аварія «${f.name}»${halfTag}: ${reason}`, 'danger');
    }

    function triggerAchrStage1() {
      state.achr1Sec = 0;
      state.achr1Cooldown = 8.0;
      state.achr1Count += 1;
      const nonCrit = state.feeders.filter(f => !f.baseCrit && getFeederQueues(f).length > 0 && f.on && f.outageLeftH === 0 && f.microOutageLeftH === 0 && state.hubs[f.hub].tripLeftH === 0);
      const fallback = state.feeders.filter(f => !f.baseCrit && f.on && f.outageLeftH === 0 && f.microOutageLeftH === 0 && state.hubs[f.hub].tripLeftH === 0);
      const activePool = nonCrit.length > 0 ? nonCrit : fallback;
      if (activePool.length === 0) return;
      const countToCut = Math.max(1, Math.round(activePool.length * (0.20 + Math.random() * 0.10)));
      // Respect priority: shed multi-queue & highest queue (Ч3 -> Ч2 -> Ч1) before anything else
      const prioritized = activePool.slice().sort((a, b) => {
        const qa = getFeederQueues(a), qb = getFeederQueues(b);
        return (qb.length - qa.length) || ((Math.max(0, ...qb)) - (Math.max(0, ...qa))) || (Math.random() - 0.5);
      });
      const cutNames = [];
      let hitContract = false;
      for (let i = 0; i < Math.min(countToCut, prioritized.length); i++) {
        const f = prioritized[i];
        f.on = false; f.actualMW = 0; f.manualOverride = false;
        f.achrShed = true;
        cutNames.push(f.name);
        if (f.contract) hitContract = true;
      }
      state.trust = Math.max(0, state.trust - (hitContract ? 6 : 4));
      state.freq = Math.min(49.85, state.freq + 0.65);
      state.lastAchr1Log = `Д${state.day} ${fmtTime(state.hour)}: ${cutNames.join(', ')}`;
      SoundFX.playWarning();
      showToast(`⚡ АЧР-1 врятувало мережу! Зрізано: ${cutNames.join(', ')}`, 'danger');
    }

    function triggerBlackout(reason) {
      state.blackoutRealLeft = BLACKOUT_REAL_SEC;
      state.blackoutReason = reason;
      state.blackoutCount += 1;
      state.alarmSec = 0; state.achr1Sec = 0; state.gpvMode = 0;
      state.budget -= 500000;
      state.finToday.fines += 500000; state.finTotal.fines += 500000;
      state.trust = Math.max(0, state.trust - 14);
      state.darkHoursAccum += 12;
      state.adaptationPct = Math.min(100, (state.darkHoursAccum / 48) * 100);
      // Drop generation to safe cranking standby so empty grid doesn't spike to 52.50 Hz
      state.freq = 50.0;
      (state.tesBlocks || []).forEach(t => { if (t.built) { t.targetPct = 20; t.actualPct = 20; } });
      state.tes.targetPct = 20; state.tes.actualPct = 20;
      state.ges.auto = false; state.ges.targetPct = 0; state.ges.actualPct = 0;
      state.gpuTargetOn = false; state.gpuMW = 0; state.gpuWarmMin = 0;
      state.dieselTargetOn = false; state.dieselMW = 0; state.dieselWarmMin = 0;
      state.autoImportEnabled = false; state.importMW = 0;
      state.aesBlocks.forEach(b => { if (b.built) { b.on = false; b.spinUpMin = 0; b.targetPct = 0; b.actualPct = 0; } });
      state.feeders.forEach(f => { f.on = false; f.manualOverride = null; f.actualMW = 0; f.microOutageLeftH = 0; });
      SoundFX.playWarning();
      showToast(`🚨 СИСТЕМНИЙ РОЗВАЛ: ${reason} (-₴500т). Генерацію скинуто в резерв (~5 МВт).`, 'danger');
    }

    function spawnRandomEmergency() {
      const pool = [
        { type: 'interconnector_cut', title: 'Обрив інтерконектора', leftH: 14, desc: 'Імпорт та експорт = 0 МВт. Острівний режим мережі.' },
        { type: 'cyberattack',        title: 'Кібератака на SCADA',  leftH: 6,  desc: 'Авто-Імп, Авто-BESS, Авто-ГЕС та ротація ГПВ заблоковані.' },
        { type: 'ice_storm',          title: 'Крижаний дощ',         leftH: 11, desc: 'СЕС = 0 МВт, аварії ×4, ремонт удвічі повільніший.' },
        { type: 'gas_pipe',           title: 'Аварія газопроводу',   leftH: 12, desc: 'Потужність усіх ГПУ знижено на −50%.' },
        { type: 'regulator_audit',    title: 'Ревізія регулятора',   leftH: 24, desc: 'Штраф ₴1.2M за ручне ЕАВ або зайві КРИТ.' },
        { type: 'substation_dmg',     title: 'Пошкодження підстанції', leftH: 6, hub: Math.random() < 0.5 ? 'N' : 'S', crewsAssigned: 0, desc: 'Ліміт вузла −40%. Потрібні 2 бригади на 6 год.' },
        { type: 'tes_fire',           title: '🔥 Пожежа трансформатора ТЕЦ-2', leftH: 8, desc: 'Потужність ТЕЦ-2 обмежено до 40% на 8 год.' },
        { type: 'hydro_drop',         title: '💧 Аварійний скид ГЕС-3', leftH: 10, desc: 'Водосховище −35%, приплив води знижено на 10 год.' }
      ].filter(x => !hasEmergency(x.type));
      if (pool.length === 0) return;
      const picked = pool[Math.floor(Math.random() * pool.length)];
      state.emergencies.push(picked);
      if (picked.type === 'substation_dmg') assignFreeCrews();
      if (picked.type === 'hydro_drop' && typeof state.ges.reservoirPct === 'number') {
        state.ges.reservoirPct = Math.max(5, state.ges.reservoirPct - 35);
      }
      SoundFX.playWarning();
      showToast(`🚨 НС: ${picked.title}! ${picked.desc}`, 'danger');
    }

    // =========================================================================
    // 7. PLAYER CONTROLS & ACTIONS
    // =========================================================================
    function setSpeed(s) {
      SoundFX.init();
      state.speed = s;
      if (s > 0) preferredSpeed = s;
      document.getElementById('btn-spd-05').className = 'spd-btn' + (s === 0.5 ? ' active' : '');
      document.getElementById('btn-spd-1').className  = 'spd-btn' + (s === 1 ? ' active' : '');
      document.getElementById('btn-spd-2').className  = 'spd-btn' + (s === 2 ? ' active' : '');
      const btn4 = document.getElementById('btn-spd-4');
      if (btn4) btn4.className = 'spd-btn' + (s === 4 ? ' active' : '');
      const pBtn = document.getElementById('btn-pause');
      pBtn.textContent = s === 0 ? '▶' : '⏸';
      pBtn.className = 'icon-btn' + (s > 0 ? ' playing' : '');
    }

    function togglePause() {
      SoundFX.playClick(520);
      setSpeed(state.speed === 0 ? preferredSpeed : 0);
    }

    function toggleSound() {
      SoundFX.muted = !SoundFX.muted;
      document.getElementById('btn-sound').textContent = SoundFX.muted ? '🔇' : '🔊';
      if (!SoundFX.muted) SoundFX.playClick(700);
      else if (state) SoundFX.updateHum(state.freq, false);
    }

    function switchTab(tab) {
      SoundFX.playClick(600);
      activeTab = tab;
      ['pult', 'stations', 'report'].forEach(t => {
        document.getElementById(`view-${t}`).classList.toggle('hidden', t !== tab);
        document.getElementById(`nav-${t}`).classList.toggle('active', t === tab);
      });
      document.getElementById('sticky-telemetry').classList.toggle('hidden', tab === 'pult');
      if (tab === 'pult') resizeCanvas();
      if (tab === 'stations') { visitedStations = true; renderStationsTab(); }
      if (tab === 'report') renderReportTab();
      updateStickyTelemetry();
    }

    function toggleCanvasMode() {
      SoundFX.playClick(620);
      canvasMode = canvasMode === 'map' ? 'osc' : 'map';
      document.getElementById('btn-canvas-mode').textContent = canvasMode === 'map' ? '📈 50 Гц' : '🗺️ Карта';
    }

    function toggleExtraTelemetry() {
      SoundFX.playClick(600);
      const box = document.getElementById('extra-telemetry');
      const btn = document.getElementById('btn-extra-tel');
      if (!box || !btn) return;
      const isCol = box.classList.toggle('collapsed');
      btn.textContent = isCol ? '📊 Графіки ▾' : '📊 Графіки ▴';
      if (!isCol) drawForecast24h();
    }

    function toggleDockStations() {
      SoundFX.playClick(600);
      const grid = document.getElementById('dock-stations-grid');
      const btn = document.getElementById('btn-dock-toggle');
      if (!grid || !btn) return;
      const isCol = grid.classList.toggle('collapsed');
      btn.classList.toggle('open', !isCol);
      btn.textContent = isCol ? '⚡ Пульт ▾' : '⚡ Пульт ▴';
    }

    function toggleMapCollapse() {
      SoundFX.playClick(580);
      mapCollapsed = !mapCollapsed;
      document.getElementById('map-wrap').classList.toggle('hidden', mapCollapsed);
      document.getElementById('map-collapsed-bar').classList.toggle('hidden', !mapCollapsed);
      resizeCanvas();
    }

    function setFilter(flt) {
      SoundFX.playClick(560);
      activeFilter = flt;
      highlightedFeederId = null;
      renderFeedersGrid();
      updateFilterButtons();
      updateSubstationBars();
    }

    function toggleHubFilter(hubKey) {
      setFilter(activeFilter === hubKey ? 'all' : hubKey);
    }

    function applyGpvSchedules(manualChange) {
      const offQs = getOffQueues();
      state.feeders.forEach(f => {
        if (f.constructing) return;
        if (f.outageLeftH > 0 || f.microOutageLeftH > 0) return;
        if (manualChange) f.manualOverride = null;
        if (f.manualOverride !== null) return;
        const shouldBeOn = getFeederQueues(f).length === 0 || !isFeederInQueues(f, offQs);
        if (shouldBeOn && !f.on) turnFeederOn(f, true);
        else if (!shouldBeOn && f.on) { f.on = false; f.actualMW = 0; }
      });
    }

    function setGpvMode(mode) {
      SoundFX.playClick(640);
      SoundFX.vibrate(18);
      state.gpvMode = mode;
      applyGpvSchedules(true);
      updateDock();
      renderFeedersGrid();
      updateHeroHUD();
    }

    function turnFeederOn(f, isPlanned) {
      if (f.outageLeftH > 0 || f.constructing) return;
      const maxM = f.type === 'res' ? (isPlanned ? 0.45 : 0.85) : 0.32;
      const smartMod = state.upgrades.smartGrid ? 0.55 : 1.0;
      f.peakMult = 1 + maxM * smartMod * (1 - Math.exp(-f.offHours / 3.0));
      f.onMin = 0;
      f.on = true;
      f.achrShed = false;
      if (f.peakMult >= 1.30) {
        f.cleanStartLeftMin = 45;
        f.cleanStartFailed = false;
      } else {
        f.cleanStartLeftMin = 0;
      }
    }

    function onFeederTap(id) {
      const f = state.feeders.find(x => x.id === id);
      if (!f) return;

      if (f.constructing) {
        SoundFX.playClick(520);
        showToast(`🏗️ «${f.name}» будується (~${(f.buildEstMW || f.baseMW).toFixed(1)} МВт, запуск через ${fmtHoursMin(f.buildLeftH || 0)}).`, 'info');
        return;
      }

      if (f.outageLeftH > 0) {
        SoundFX.playClick(300);
        SoundFX.vibrate(25);
        if (!f.crewAssigned) {
          const donor = state.feeders.find(x => x.outageLeftH > 0 && x.crewAssigned && !x.baseCrit && x.id !== f.id)
            || state.feeders.find(x => x.outageLeftH > 0 && x.crewAssigned && x.id !== f.id);
          if (donor) {
            donor.crewAssigned = false;
            f.crewAssigned = true;
            showToast(`🔧 Бригаду перекинуто на «${f.name}»!`, 'info');
            renderFeedersGrid();
          } else {
            showToast('Усі бригади зайняті на магістралі!', 'warn');
          }
        } else {
          showToast(`🔧 «${f.name}» на ремонті (${fmtHoursMin(f.outageLeftH)}) — ввімкнення заблоковано.`, 'warn');
        }
        return;
      }

      highlightedFeederId = id;
      SoundFX.playClick(f.on ? 440 : 680);
      SoundFX.vibrate(14);

      if (f.microOutageLeftH > 0) {
        const freeCrews = state.totalCrews - getBusyCrewsCount();
        if (freeCrews > 0) {
          f.microOutageLeftH = 0;
          turnFeederOn(f, true);
          showToast(`⚡ Чергова бригада перезапустила автомат «${f.name}»!`, 'success');
          renderFeedersGrid();
        } else {
          showToast(`Автомат «${f.name}» відновиться сам за ${fmtHoursMin(f.microOutageLeftH)}.`, 'info');
        }
        return;
      }

      if (f.on) {
        f.on = false;
        f.actualMW = 0;
        f.manualOverride = false;
        if (f.baseCrit) {
          showToast(`⚠️ Відключено КРИТ «${f.name}»: штраф довіри −2.4%/год!`, 'warn');
        }
        if (hasEmergency('regulator_audit')) {
          state.budget -= 1200000;
          state.finToday.fines += 1200000; state.finTotal.fines += 1200000;
          showToast('⚖️ Ревізія: штраф ₴1.20M за ручне ЕАВ!', 'danger');
        }
      } else {
        turnFeederOn(f, false);
        f.manualOverride = true;
      }
      renderFeedersGrid();
    }

    function toggleGPU() {
      if (state.gpuCount === 0) { showToast('Купіть ГПУ у вкладці «Станції»!', 'warn'); return; }
      SoundFX.playClick(state.gpuTargetOn ? 460 : 720);
      state.gpuTargetOn = !state.gpuTargetOn;
      showToast(state.gpuTargetOn ? '🔥 ГПУ: запуск (прогрів 10 ігр. хв)...' : '🔥 ГПУ зупинено.', 'info');
      updateDock();
    }

    function toggleDiesel() {
      if (state.dieselFuelMWh <= 0.1) { showToast('⛽ Немає дизеля! Замовте бензовоз.', 'danger'); return; }
      SoundFX.playClick(state.dieselTargetOn ? 460 : 720);
      state.dieselTargetOn = !state.dieselTargetOn;
      if (activeSheet === 'diesel') renderSheetContent();
      updateDock();
    }

    function orderDieselRefill() {
      if (state.dieselRefillLeftH > 0) return;
      if (state.budget < 320000) { showToast('Недостатньо коштів (₴320т)!', 'danger'); return; }
      SoundFX.playClick(700);
      state.budget -= 320000;
      state.finToday.costFuel += 320000; state.finTotal.costFuel += 320000;
      state.dieselRefillLeftH = 4.0;
      showToast('🚚 Бензовоз виїхав (доставка 4 ігр. год).', 'info');
      if (activeSheet === 'diesel') renderSheetContent();
      if (activeTab === 'stations') renderStationsTab();
      updateDock();
    }

    function toggleAutoImport() {
      if (hasEmergency('cyberattack')) { showToast('👾 Заблоковано Кібератакою!', 'danger'); return; }
      SoundFX.playClick(640);
      state.autoImportEnabled = !state.autoImportEnabled;
      if (activeSheet === 'import') renderSheetContent();
      updateDock();
    }

    function activateEmergencyImport() {
      if (hasEmergency('interconnector_cut')) {
        showToast('⚡ Інтерконектор пошкоджено! Аварійний імпорт неможливий.', 'danger');
        return;
      }
      if (state.emergencyImportLeftH > 0) return;
      SoundFX.playClick(760);
      state.emergencyImportLeftH = 4.0;
      state.autoImportEnabled = true;
      showToast('🚨 Аварійний імпорт активовано: +50 МВт на 4 год (тариф ×2 від стандартного імпорту)!', 'warn');
      if (activeSheet === 'import') renderSheetContent();
      updateDock();
    }

    function cycleBessMode() {
      if (hasEmergency('cyberattack')) { showToast('👾 Заблоковано Кібератакою!', 'danger'); return; }
      SoundFX.playClick(700);
      const order = ['auto', 'peak', 'arb'];
      state.bessMode = order[(order.indexOf(state.bessMode) + 1) % 3];
      const names = { auto: 'АВТО (після імпорту)', peak: 'ПІК (резерв 17–22)', arb: 'АРБІТРАЖ (ніч→пік)' };
      showToast(`🔋 BESS: ${names[state.bessMode]}`, 'info');
      updateDock();
    }

    function toggleAutoBalance() {
      if (hasEmergency('cyberattack')) {
        showToast('👾 Заблоковано Кібератакою на SCADA!', 'danger');
        return;
      }
      SoundFX.playClick(680);
      const enable = !(state.ges.auto && state.autoImportEnabled);
      state.ges.auto = enable;
      state.autoImportEnabled = enable;
      if (enable) state.bessMode = 'auto';
      showToast(enable ? '⚙️ Авто-баланс (ГЕС + Імпорт + BESS) УВІМК' : '🖐️ Авто-баланс переведено в РУЧНИЙ режим', enable ? 'success' : 'warn');
      updateAllUI();
    }

    function triggerQuickDR() {
      const candidates = state.feeders.filter(f =>
        (f.type === 'biz' || f.type === 'contract') &&
        f.on && f.outageLeftH === 0 && f.microOutageLeftH === 0 && f.drLeftH === 0 && f.drCooldownH === 0
      );
      if (candidates.length === 0) {
        showToast('Немає доступних підприємств для DR зараз.', 'warn');
        return;
      }
      candidates.sort((a, b) => b.actualMW - a.actualMW);
      openSheet('dr', candidates[0].id);
    }

    function cycleSolarCurtail() {
      SoundFX.playClick(660);
      const order = [1.0, 0.5, 0.0];
      state.solarCurtailment = order[(order.indexOf(state.solarCurtailment) + 1) % 3];
      const pct = Math.round(state.solarCurtailment * 100);
      showToast(pct < 100 ? `☀️ Обмеження СЕС: ${pct}% (компенсація ₴1.8т/МВт·г)` : '☀️ СЕС: 100% без обмежень', pct < 100 ? 'warn' : 'info');
      if (activeSheet === 'maneuver') renderSheetContent();
      updateDock();
    }

    function payCyberDefense() {
      const idx = state.emergencies.findIndex(e => e.type === 'cyberattack');
      if (idx === -1) return;
      if (state.budget < 800000) { showToast('Недостатньо коштів (₴800т)!', 'danger'); return; }
      SoundFX.playClick(780);
      state.budget -= 800000;
      state.finToday.fines += 800000; state.finTotal.fines += 800000;
      state.emergencies.splice(idx, 1);
      state.survivedEmergencies += 1;
      showToast('🛡️ Кіберзахист відновлено!', 'success');
      updateAllUI();
    }

    function stepAesTarget(id, dir) {
      const b = state.aesBlocks.find(x => x.id === id);
      if (!b || !b.built || b.pprLeftH > 0 || b.spinUpMin > 0) return;
      if (b.blackStartLeftH > 0 || b.lockoutH > 0) return;

      if (b.needsBlackStartSync && b.actualPct === 0) {
        if (dir <= 0) return;
        const freqOk = state.freq >= 49.50 && state.freq <= 50.50;
        const resOk = getBlackStartReserveMW() >= 4.0;
        if (!freqOk || !resOk) {
          SoundFX.playWarning();
          showToast('⚠️ Потрібні 49.5–50.5 Гц та ≥4 МВт резерву на ГЦН!', 'danger');
          return;
        }
        SoundFX.playClick(740);
        b.spinUpMin = 0.1;
        b.targetPct = 50;
        showToast(`⚡ ${b.name}: розгін ГЦН (-4 МВт, 15 ігр. хв) → ціль 50%...`, 'warn');
      } else {
        const steps = [0, 50, 100];
        const curIdx = steps.indexOf(b.targetPct);
        const nextIdx = Math.max(0, Math.min(2, (curIdx === -1 ? 0 : curIdx) + dir));
        const nextTarget = steps[nextIdx];
        if (nextTarget === b.targetPct) return;
        SoundFX.playClick(dir > 0 ? 720 : 460);
        b.targetPct = nextTarget;
        showToast(`☢️ ${b.name}: цільова потужність ${nextTarget}%`, nextTarget === 0 ? 'warn' : 'info');
      }

      if (activeSheet === 'aes') renderSheetContent();
      if (activeTab === 'stations') renderStationsTab();
      updateDock();
    }

    function stepTesTarget(dir, id) {
      const t = (state.tesBlocks || []).find(x => x.id === (id || 1)) || (state.tesBlocks || []).find(x => x.built);
      if (!t || !t.built || t.maintLeftH > 0) return;
      const minPct = state.temp < 0 ? 60 : 0;
      const next = Math.max(minPct, Math.min(100, t.targetPct + dir * 20));
      if (next === t.targetPct) {
        if (dir < 0 && state.temp < 0) {
          showToast(`❄️ Мороз <0°C: мінімум ${t.name} зафіксовано на 60% (тепломережа).`, 'warn');
        }
        return;
      }
      SoundFX.playClick(dir > 0 ? 700 : 480);
      t.targetPct = next;
      if (activeSheet === 'maneuver') renderSheetContent();
      if (activeTab === 'stations') renderStationsTab();
      updateDock();
    }

    function startBuildTes(id) {
      const t = (state.tesBlocks || []).find(x => x.id === id);
      if (!t || t.built || t.buildLeftH > 0) return;
      if (state.budget < 2200000) { showToast('Недостатньо коштів (₴2.20M)!', 'danger'); return; }
      SoundFX.playClick(760);
      state.budget -= 2200000;
      t.buildLeftH = t.buildTotalH;
      showToast(`🏗️ Будівництво ${t.name} розпочато (24 год, нова вік 0д)!`, 'success');
      if (activeSheet === 'maneuver') renderSheetContent();
      if (activeTab === 'stations') renderStationsTab();
    }

    function buyReadyTes(id) {
      const t = (state.tesBlocks || []).find(x => x.id === id);
      if (!t || t.built || t.buildLeftH > 0) return;
      if (state.budget < 3200000) { showToast('Недостатньо коштів (₴3.20M)!', 'danger'); return; }
      SoundFX.playClick(780);
      state.budget -= 3200000;
      t.built = true; t.health = 86; t.ageDays = 4.5; t.maintLeftH = 0; t.emergency = false;
      t.targetPct = 100; t.actualPct = 80;
      showToast(`🏭 Куплено готову ${t.name} (вік 4.5д) — вже в мережі!`, 'success');
      if (activeSheet === 'maneuver') renderSheetContent();
      if (activeTab === 'stations') renderStationsTab();
      updateDock();
    }

    function sellTes(id) {
      const t = (state.tesBlocks || []).find(x => x.id === id);
      if (!t || !t.built) return;
      const builtCount = (state.tesBlocks || []).filter(x => x.built).length;
      if (builtCount <= 1 && state.temp < 0) {
        showToast('❄️ Не можна продати останню ТЕЦ у мороз <0°C!', 'danger');
        return;
      }
      const refund = getTesSellValue(t);
      SoundFX.playClick(540);
      state.budget += refund;
      t.built = false; t.targetPct = 0; t.actualPct = 0; t.maintLeftH = 0; t.emergency = false; t.ageDays = 0; t.health = 100;
      showToast(`💰 ${t.name} продано (+${fmtMoney(refund)}). Слот вільний для нової!`, 'warn');
      if (activeSheet === 'maneuver') renderSheetContent();
      if (activeTab === 'stations') renderStationsTab();
      updateDock();
    }

    function startTesMaintenance(id) {
      const t = (state.tesBlocks || []).find(x => x.id === (id || 1)) || (state.tesBlocks || []).find(x => x.built);
      if (!t || !t.built || t.maintLeftH > 0) return;
      if (state.budget < 220000) { showToast('Недостатньо коштів (₴220т)!', 'danger'); return; }
      SoundFX.playClick(600);
      state.budget -= 220000;
      t.maintLeftH = 8;
      showToast(`🛠️ Плановий ремонт ${t.name} (8 год).`, 'info');
      if (activeSheet === 'maneuver') renderSheetContent();
      if (activeTab === 'stations') renderStationsTab();
    }

    function stepGesTarget(dir) {
      const wasAuto = state.ges.auto;
      state.ges.auto = false;
      const snapped = Math.round(state.ges.targetPct / 20) * 20;
      const next = Math.max(0, Math.min(100, snapped + dir * 20));
      SoundFX.playClick(dir > 0 ? 720 : 500);
      state.ges.targetPct = next;
      if (wasAuto) {
        showToast(`💧 ГЕС-3: ручний режим (${next}%)`, 'info');
      }
      if (activeSheet === 'maneuver') renderSheetContent();
      if (activeTab === 'stations') renderStationsTab();
      updateDock();
    }

    function toggleGesAuto(ev) {
      if (ev) ev.stopPropagation();
      if (hasEmergency('cyberattack')) {
        showToast('👾 Автоматику ГЕС заблоковано Кібератакою!', 'danger');
        return;
      }
      SoundFX.playClick(680);
      state.ges.auto = !state.ges.auto;
      if (!state.ges.auto) {
        state.ges.targetPct = Math.round(state.ges.actualPct / 20) * 20;
      }
      showToast(state.ges.auto ? '💧 ГЕС-3: увімкнено АВТО-регулювання балансу' : `💧 ГЕС-3: ручний режим (${state.ges.targetPct}%)`, 'info');
      if (activeSheet === 'maneuver') renderSheetContent();
      if (activeTab === 'stations') renderStationsTab();
      updateDock();
    }

    function startBuildAes(id) {
      const b = state.aesBlocks.find(x => x.id === id);
      if (!b || b.built || b.buildLeftH > 0) return;
      if (state.budget < 4500000) { showToast('Недостатньо коштів (₴4.50M)!', 'danger'); return; }
      SoundFX.playClick(760);
      state.budget -= 4500000;
      b.buildLeftH = b.buildTotalH;
      showToast(`🏗️ Будівництво ${b.name} розпочато (${(b.buildTotalH / 24).toFixed(0)} доби, нова вік 0д)!`, 'success');
      if (activeSheet === 'aes') renderSheetContent();
      if (activeTab === 'stations') renderStationsTab();
    }

    function buyReadyAes(id) {
      const b = state.aesBlocks.find(x => x.id === id);
      if (!b || b.built || b.buildLeftH > 0) return;
      if (state.budget < 6800000) { showToast('Недостатньо коштів (₴6.80M)!', 'danger'); return; }
      SoundFX.playClick(780);
      state.budget -= 6800000;
      b.built = true; b.on = true; b.targetPct = 50; b.actualPct = 50;
      b.ageDays = 5.0; b.campaignLeftH = 180; b.pprLeftH = 0; b.lockoutH = 0; b.spinUpMin = 0; b.needsBlackStartSync = false;
      showToast(`☢️ Куплено готову ${b.name} (вік 5.0д) — вже генерує 50%!`, 'success');
      if (activeSheet === 'aes') renderSheetContent();
      if (activeTab === 'stations') renderStationsTab();
      updateDock();
    }

    function sellAes(id) {
      const b = state.aesBlocks.find(x => x.id === id);
      if (!b || !b.built) return;
      const refund = getAesSellValue(b);
      SoundFX.playClick(540);
      state.budget += refund;
      b.built = false; b.on = false; b.targetPct = 0; b.actualPct = 0; b.ageDays = 0;
      b.pprLeftH = 0; b.lockoutH = 0; b.spinUpMin = 0; b.blackStartLeftH = 0; b.campaignLeftH = b.campaignMaxH;
      showToast(`💰 ${b.name} продано (+${fmtMoney(refund)}). Слот вільний!`, 'warn');
      if (activeSheet === 'aes') renderSheetContent();
      if (activeTab === 'stations') renderStationsTab();
      updateDock();
    }

    function startEarlyPpr(id) {
      const b = state.aesBlocks.find(x => x.id === id);
      if (!b || !b.built || b.pprLeftH > 0) return;
      SoundFX.playClick(600);
      b.on = false; b.targetPct = 0; b.actualPct = 0; b.pprLeftH = 16;
      showToast(`🛠️ ${b.name} виведено в ранній ППР (16 год).`, 'info');
      if (activeSheet === 'aes') renderSheetContent();
      if (activeTab === 'stations') renderStationsTab();
      updateDock();
    }

    function buildGaes() {
      if (state.gaes.built) return;
      if (state.budget < 3200000) { showToast('Недостатньо коштів (₴3.20M)!', 'danger'); return; }
      SoundFX.playClick(760);
      state.budget -= 3200000;
      state.gaes.built = true; state.gaes.mode = 'auto'; state.gaes.energyMWh = 50.0;
      showToast('💧 ГАЕС (25 МВт / 120 МВт·г) введено в експлуатацію!', 'success');
      if (activeSheet === 'diesel') renderSheetContent();
      if (activeTab === 'stations') renderStationsTab();
      updateDock();
    }

    function setGaesMode(mode) {
      if (!state.gaes.built) return;
      SoundFX.playClick(640);
      state.gaes.mode = mode;
      if (activeSheet === 'diesel') renderSheetContent();
      if (activeTab === 'stations') renderStationsTab();
      updateDock();
    }

    function activateDR(feederId) {
      const f = state.feeders.find(x => x.id === feederId);
      if (!f || !f.on || f.outageLeftH > 0 || f.microOutageLeftH > 0 || f.drLeftH > 0 || f.drCooldownH > 0) return;
      if (state.budget < 45000) { showToast('Недостатньо коштів (₴45т)!', 'danger'); return; }
      SoundFX.playClick(720);
      state.budget -= 45000;
      state.finToday.costDR += 45000; state.finTotal.costDR += 45000;
      f.drLeftH = 3.0; f.drCooldownH = 6.0;
      showToast(`🤝 DR активовано: «${f.name}» −50% на 3 год!`, 'success');
      closeSheet();
      renderFeedersGrid();
    }

    function setFeederQueue(id, q) {
      const f = state.feeders.find(x => x.id === id);
      if (!f) return;
      if (!Array.isArray(f.queues)) f.queues = f.queue > 0 ? [f.queue] : [];
      if (q === 0) {
        if (f.contract) {
          SoundFX.playClick(300);
          showToast('💎 Контрактний об’єкт не можна перевести в КРИТ — захищайте його через DR −50%!', 'warn');
          return;
        }
        f.queues = [];
        f.queue = 0;
      } else {
        const idx = f.queues.indexOf(q);
        if (idx >= 0) {
          if (f.queues.length === 1 && f.contract) {
            SoundFX.playClick(300);
            showToast('💎 Контрактний об’єкт повинен мати хоча б 1 чергу ГПВ!', 'warn');
            return;
          }
          f.queues.splice(idx, 1);
        } else {
          f.queues.push(q);
          f.queues.sort((a, b) => a - b);
        }
        f.queue = f.queues.length > 0 ? f.queues[0] : 0;
      }
      SoundFX.playClick(620);
      applyGpvSchedules(false);
      renderStationsTab();
      renderFeedersGrid();
    }

    function cycleFeederQueue(id) {
      const f = state.feeders.find(x => x.id === id);
      if (!f) return;
      const order = [1, 2, 3, 0];
      setFeederQueue(id, order[(order.indexOf(f.queue) + 1) % order.length]);
    }

    function buyAsset(kind) {
      const prices = {
        gpu: 1800000, bess: 2200000, solar: 2400000, diesel: 400000,
        crew: 650000, hubN: 1600000, hubS: 1600000, inter: 1500000,
        aesUpgrade: 2800000, tesTurbines: 1400000, gesTurbines: 1300000, compressor: 1100000,
        smartGrid: 1200000, surgeRelay: 950000, nightTariff: 600000,
        scadaGpv: 450000, scadaDr: 350000, scadaGpu: 400000, scadaHydro: 350000, scadaRestore: 500000
      };
      const cost = prices[kind];
      if (!cost || state.budget < cost) { showToast(`Недостатньо коштів (${fmtMoney(cost || 0)})!`, 'danger'); return; }
      SoundFX.playClick(780);
      state.budget -= cost;

      if (kind === 'gpu') state.gpuCount += 1;
      else if (kind === 'bess') { state.bessCount += 1; state.bessEnergyMWh += 12; }
      else if (kind === 'solar') state.solarMaxMW += 10;
      else if (kind === 'diesel') state.dieselCount += 1;
      else if (kind === 'crew' && state.totalCrews < 4) { state.totalCrews += 1; assignFreeCrews(); }
      else if (kind === 'hubN') { state.hubs.N.limitMW += 15; state.hubs.N.upgrades += 1; }
      else if (kind === 'hubS') { state.hubs.S.limitMW += 15; state.hubs.S.upgrades += 1; }
      else if (kind === 'inter' && state.upgrades.interLevel < 2) { state.upgrades.interLevel += 1; state.interconnectorLimitMW = Math.min(20, state.interconnectorLimitMW + 5); }
      else if (kind in state.upgrades) {
        state.upgrades[kind] = true;
        if (kind === 'scadaGpv') state.automation.autoGpv = true;
        if (kind === 'scadaDr') state.automation.autoDr = true;
        if (kind === 'scadaGpu') state.automation.autoGpuPeak = true;
        if (kind === 'scadaHydro') state.automation.hydroReserve = true;
        if (kind === 'scadaRestore') state.automation.autoRestoreAchr = true;
      }

      showToast('✅ Інвестицію завершено!', 'success');
      if (activeSheet === 'auto') renderSheetContent();
      renderStationsTab();
      updateAllUI();
    }

    function toggleAutoRule(ruleKey) {
      if (!state || !state.automation) return;
      SoundFX.playClick(660);
      state.automation[ruleKey] = !state.automation[ruleKey];
      if (activeSheet === 'auto') renderSheetContent();
      updateDock();
    }

    function setMeritOrder(mode) {
      if (!state || !state.automation) return;
      SoundFX.playClick(680);
      state.automation.meritOrder = mode;
      showToast(`📋 Merit Order: ${mode === 'economy' ? 'Економ (BESS → Імп)' : mode === 'reserve' ? 'Резерв (береже BESS на пік)' : 'Баланс (Імп → BESS)'}`, 'info');
      if (activeSheet === 'auto') renderSheetContent();
    }

    // =========================================================================
    // 8. HALF-SCREEN SHEETS & INTERACTIVE STATION FILL TILES
    // =========================================================================
    function renderAesTileHTML(b, blockMW, bsReady) {
      if (!b.built && b.buildLeftH > 0) {
        const pct = ((b.buildTotalH - b.buildLeftH) / b.buildTotalH) * 100;
        return `<div class="card"><div class="flex justify-between" style="font-size:10.5px; font-weight:700; color:var(--cyan);"><span>🏗️ Будівництво ${b.name}</span><span class="mono">${(b.buildLeftH / 24).toFixed(1)} діб</span></div><div class="bar-track"><div class="bar-fill" style="width:${pct.toFixed(1)}%; background:var(--cyan);"></div></div></div>`;
      }
      if (!b.built) {
        return `
          <div class="card flex-col gap-1">
            <div class="flex justify-between items-center gap-1" style="flex-wrap:wrap;">
              <span style="font-size:11px; color:var(--muted);">☢️ ${b.name} (Вільний слот)</span>
              <div class="flex gap-1">
                <button class="action-btn cyan mono" style="font-size:9.5px;" onclick="startBuildAes(${b.id})">Буд. ₴4.5M</button>
                <button class="action-btn amber mono" style="font-size:9.5px;" onclick="buyReadyAes(${b.id})">Готова ₴6.8M</button>
              </div>
            </div>
            <div style="font-size:8.5px; color:var(--muted);">Нова: ${b.buildTotalH}г (вік 0д) • Готова: миттєво (б/в ~5.0д)</div>
          </div>
        `;
      }

      const curMW = b.pprLeftH === 0 ? blockMW * (b.actualPct / 100) : 0;
      const diff = b.targetPct - b.actualPct;
      const isRamping = Math.abs(diff) > 0.5 && b.pprLeftH === 0 && b.spinUpMin === 0;
      const fillCls = !isRamping ? 'steady-green' : diff > 0 ? 'up' : 'down';
      const locked = b.pprLeftH > 0 || b.spinUpMin > 0 || b.blackStartLeftH > 0 || b.lockoutH > 0 || (b.needsBlackStartSync && b.actualPct === 0 && !bsReady);

      const pctText = b.spinUpMin > 0
        ? `ГЦН ${Math.round((b.spinUpMin / 15) * 100)}%`
        : isRamping
        ? `${Math.round(b.actualPct)}% ${diff > 0 ? '▲' : '▼'} ${b.targetPct}%`
        : `${Math.round(b.actualPct)}%`;

      const statusText = b.spinUpMin > 0 ? `⚡ Розгін ГЦН (-4 МВт)`
        : b.pprLeftH > 0 ? `🛠️ ППР: ${b.pprLeftH.toFixed(1)} год`
        : b.blackStartLeftH > 0 ? `⏳ Чорний старт: ${b.blackStartLeftH.toFixed(1)} год`
        : b.lockoutH > 0 ? `⏳ Йодна яма: ${b.lockoutH.toFixed(1)} год`
        : b.needsBlackStartSync && b.actualPct === 0 && !bsReady ? 'Потрібні 49.5–50.5 Гц та ≥4 МВт!'
        : `До ППР: ${(b.campaignLeftH / 24).toFixed(1)} діб`;

      const showEarlyPpr = b.pprLeftH === 0 && b.campaignLeftH <= 48;
      const ageD = (b.ageDays || 0).toFixed(1);
      const maintH = fmtMoney(getAesMaintPerHour(b));
      const sellV = fmtMoney(getAesSellValue(b));
      const ageCol = (b.ageDays || 0) >= 8 ? 'var(--crimson)' : (b.ageDays || 0) >= 5 ? 'var(--amber)' : 'var(--muted)';

      return `
        <div class="gen-tile-wrap">
          <div class="gen-tile ${locked ? 'locked' : ''}">
            <div class="gen-fill ${fillCls}" style="width:${b.actualPct.toFixed(1)}%;"></div>
            <div class="gen-ticks"><div class="gen-tick" style="left:50%;"></div></div>
            ${isRamping ? `<div class="gen-target-mark" style="left:${b.targetPct}%;"></div>` : ''}
            <div class="gen-tap-zones">
              <button class="gen-tap-half left" onclick="stepAesTarget(${b.id}, -1)" ${locked ? 'disabled' : ''} aria-label="Зменшити ${b.name}">−</button>
              <button class="gen-tap-half right" onclick="stepAesTarget(${b.id}, 1)" ${locked ? 'disabled' : ''} aria-label="Збільшити ${b.name}">+</button>
            </div>
            <div class="gen-content">
              <div class="flex justify-between items-center">
                <span style="font-size:11.5px; font-weight:800;">☢️ ${b.name} <span class="mono ${curMW > 0.1 ? 'text-green' : 'text-amber'}">${curMW.toFixed(1)}/${blockMW} МВт</span></span>
                <span class="mono" style="font-size:10.5px; font-weight:800; color:${isRamping ? (diff > 0 ? '#67e8f9' : '#fcd34d') : '#e2e8f0'};">${pctText}</span>
              </div>
              <div class="flex justify-between items-center">
                <span style="font-size:9px; color:${b.campaignLeftH <= 24 || b.spinUpMin > 0 || b.lockoutH > 0 ? 'var(--amber)' : 'var(--muted)'};">${statusText}</span>
                <span class="gen-steps mono">
                  <span class="${b.targetPct === 0 ? 'gen-step-active' : ''}">0%</span>•<span class="${b.targetPct === 50 ? 'gen-step-active' : ''}">50%</span>•<span class="${b.targetPct === 100 ? 'gen-step-active' : ''}">100%</span>
                </span>
              </div>
            </div>
          </div>
          <div class="flex justify-between items-center" style="padding:0 2px; font-size:9px;">
            <span class="mono" style="color:${ageCol};">Вік ${ageD}д • Сервіс ${maintH}/г</span>
            <div class="flex gap-1">
              ${showEarlyPpr ? `<button class="action-btn amber" style="padding:2px 7px; font-size:8.5px;" onclick="startEarlyPpr(${b.id})">ППР 16г</button>` : ''}
              <button class="action-btn red" style="padding:2px 7px; font-size:8.5px;" onclick="sellAes(${b.id})">Продати +${sellV}</button>
            </div>
          </div>
        </div>
      `;
    }

    function renderTesTileHTML() {
      const blocks = state.tesBlocks || [];
      return blocks.map(t => {
        if (!t.built && t.buildLeftH > 0) {
          const pct = ((t.buildTotalH - t.buildLeftH) / t.buildTotalH) * 100;
          return `<div class="card"><div class="flex justify-between" style="font-size:10.5px; font-weight:700; color:var(--amber);"><span>🏗️ Будівництво ${t.name}</span><span class="mono">${fmtHoursMin(t.buildLeftH)}</span></div><div class="bar-track"><div class="bar-fill" style="width:${pct.toFixed(1)}%; background:var(--amber);"></div></div></div>`;
        }
        if (!t.built) {
          return `
            <div class="card flex-col gap-1">
              <div class="flex justify-between items-center gap-1" style="flex-wrap:wrap;">
                <span style="font-size:11px; color:var(--muted);">🏭 ${t.name} (Вільний слот)</span>
                <div class="flex gap-1">
                  <button class="action-btn cyan mono" style="font-size:9.5px;" onclick="startBuildTes(${t.id})">Буд. ₴2.2M</button>
                  <button class="action-btn amber mono" style="font-size:9.5px;" onclick="buyReadyTes(${t.id})">Готова ₴3.2M</button>
                </div>
              </div>
              <div style="font-size:8.5px; color:var(--muted);">Нова: 24г (вік 0д) • Готова: миттєво (б/в ~4.5д)</div>
            </div>
          `;
        }

        const tesMax = getTesBlockMaxMW(t);
        const locked = t.maintLeftH > 0;
        const curMW = locked ? 0 : tesMax * (t.actualPct / 100);
        const diff = t.targetPct - t.actualPct;
        const isRamping = !locked && Math.abs(diff) > 0.6;
        const fillCls = !isRamping ? 'steady-amber' : diff > 0 ? 'up' : 'down';
        const hasFloor = state.temp < 0;
        const pctText = locked ? 'РЕМОНТ'
          : isRamping ? `${Math.round(t.actualPct)}% ${diff > 0 ? '▲' : '▼'} ${t.targetPct}%`
          : `${Math.round(t.actualPct)}%`;
        const statusText = locked
          ? `🛠️ Ремонт: ${t.maintLeftH.toFixed(1)} год`
          : `Стан: ${Math.round(t.health)}%${hasFloor ? ' • Мін 60% (мороз)' : ' • Крок ±20%'}`;
        const ticksHTML = [20, 40, 60, 80].map(p => `<div class="gen-tick" style="left:${p}%;"></div>`).join('');
        const stepsHTML = [0, 20, 40, 60, 80, 100].map(p =>
          `<span class="${t.targetPct === p ? 'gen-step-active' : ''}">${p}</span>`
        ).join('·');
        const ageD = (t.ageDays || 0).toFixed(1);
        const maintH = fmtMoney(getTesMaintPerHour(t));
        const sellV = fmtMoney(getTesSellValue(t));
        const ageCol = (t.ageDays || 0) >= 8 ? 'var(--crimson)' : (t.ageDays || 0) >= 5 ? 'var(--amber)' : 'var(--muted)';

        return `
          <div class="gen-tile-wrap">
            <div class="gen-tile ${locked ? 'locked' : ''}">
              <div class="gen-fill ${fillCls}" style="width:${locked ? 0 : t.actualPct.toFixed(1)}%;"></div>
              ${hasFloor ? `<div class="gen-floor-zone" style="width:60%;"></div>` : ''}
              <div class="gen-ticks">${ticksHTML}</div>
              ${isRamping ? `<div class="gen-target-mark" style="left:${t.targetPct}%;"></div>` : ''}
              <div class="gen-tap-zones">
                <button class="gen-tap-half left" onclick="stepTesTarget(-1, ${t.id})" ${locked ? 'disabled' : ''} aria-label="Зменшити ${t.name}">−</button>
                <button class="gen-tap-half right" onclick="stepTesTarget(1, ${t.id})" ${locked ? 'disabled' : ''} aria-label="Збільшити ${t.name}">+</button>
              </div>
              <div class="gen-content">
                <div class="flex justify-between items-center">
                  <span style="font-size:11.5px; font-weight:800;">🏭 ${t.name} <span class="mono text-amber">${curMW.toFixed(1)}/${tesMax.toFixed(0)} МВт</span></span>
                  <span class="mono" style="font-size:10.5px; font-weight:800; color:${isRamping ? (diff > 0 ? '#67e8f9' : '#fcd34d') : '#e2e8f0'};">${pctText}</span>
                </div>
                <div class="flex justify-between items-center">
                  <span style="font-size:9px; color:${t.health < 35 || hasFloor ? 'var(--amber)' : 'var(--muted)'};">${statusText}</span>
                  <span class="gen-steps mono">${stepsHTML}%</span>
                </div>
              </div>
            </div>
            <div class="flex justify-between items-center" style="padding:0 2px; font-size:9px;">
              <span class="mono" style="color:${ageCol};">Вік ${ageD}д • Сервіс ${maintH}/г</span>
              <div class="flex gap-1">
                <button class="action-btn amber" style="padding:2px 7px; font-size:8.5px;" onclick="startTesMaintenance(${t.id})" ${locked ? 'disabled' : ''}>Рем. ₴220т</button>
                <button class="action-btn red" style="padding:2px 7px; font-size:8.5px;" onclick="sellTes(${t.id})">Продати +${sellV}</button>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }

    function renderGesTileHTML() {
      const gesMax = getGesMaxMW();
      const curMW = gesMax * (state.ges.actualPct / 100);
      const diff = state.ges.targetPct - state.ges.actualPct;
      const isRamping = Math.abs(diff) > 0.8;
      const fillCls = !isRamping ? 'steady-cyan' : diff > 0 ? 'up' : 'down';
      const cyber = hasEmergency('cyberattack');

      const resPct = Math.round(typeof state.ges.reservoirPct === 'number' ? state.ges.reservoirPct : 85);
      const resCol = resPct < 12 ? 'var(--crimson)' : resPct < 30 ? 'var(--amber)' : '#67e8f9';
      const pctText = `${Math.round(state.ges.actualPct)}%`;
      const statusText = resPct <= 1
        ? '💧 Водосховище порожнє (відновлення)'
        : state.ges.auto
          ? (cyber ? '👾 АВТО заморожено (SCADA)' : `💧 Вода: ${resPct}% • АВТО-баланс`)
          : `💧 Вода: ${resPct}% • Ручний (±20%)`;

      const ticksHTML = [20, 40, 60, 80].map(p => `<div class="gen-tick" style="left:${p}%;"></div>`).join('');
      const stepsHTML = [0, 20, 40, 60, 80, 100].map(p =>
        `<span class="${!state.ges.auto && state.ges.targetPct === p ? 'gen-step-active' : ''}">${p}</span>`
      ).join('·');

      return `
        <div class="gen-tile-wrap">
          <div class="gen-tile">
            <div class="gen-fill ${fillCls}" style="width:${state.ges.actualPct.toFixed(1)}%;"></div>
            <div class="gen-ticks">${ticksHTML}</div>
            ${!state.ges.auto ? `<div class="gen-target-mark" style="left:${state.ges.targetPct}%;"></div>` : ''}
            <div class="gen-tap-zones">
              <button class="gen-tap-half left" onclick="stepGesTarget(-1)" aria-label="Зменшити ГЕС-3">−</button>
              <button class="gen-tap-half right" onclick="stepGesTarget(1)" aria-label="Збільшити ГЕС-3">+</button>
            </div>
            <div class="gen-content">
              <div class="flex justify-between items-center">
                <span style="font-size:11.5px; font-weight:800;">💧 ГЕС-3 <span class="mono text-cyan">${curMW.toFixed(1)}/${gesMax.toFixed(1)} МВт</span></span>
                <div class="flex items-center gap-15">
                  <button class="gen-auto-btn ${state.ges.auto ? 'active' : ''}" onclick="toggleGesAuto(event)">${state.ges.auto ? 'АВТО ON' : 'АВТО OFF'}</button>
                  <span class="mono" style="font-size:10.5px; font-weight:800; color:#67e8f9;">${pctText}</span>
                </div>
              </div>
              <div class="flex justify-between items-center">
                <span style="font-size:9px; color:${resPct < 12 || (cyber && state.ges.auto) ? 'var(--crimson)' : resPct < 30 ? 'var(--amber)' : 'var(--muted)'};">${statusText}</span>
                <span class="gen-steps mono">${stepsHTML}%</span>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    function openSheet(type, extraId) {
      SoundFX.playClick(680);
      activeSheet = type;
      activeDrFeederId = extraId || null;
      document.getElementById('sheet-backdrop').classList.remove('hidden');
      renderSheetContent();
    }
    function closeSheet() {
      activeSheet = null;
      document.getElementById('sheet-backdrop').classList.add('hidden');
    }

    function renderSheetContent() {
      if (!activeSheet) return;
      const box = document.getElementById('sheet-box');

      if (activeSheet === 'aes') {
        const blockMW = getAesBlockMW();
        const anyBS = state.aesBlocks.some(b => b.built && b.actualPct === 0 && b.needsBlackStartSync);
        const freqOk = state.freq >= 49.50 && state.freq <= 50.50;
        const resMW = getBlackStartReserveMW();
        const resOk = resMW >= 4.0;
        const bsReady = freqOk && resOk;

        box.innerHTML = `
          <div class="sheet-handle"></div>
          <div class="flex justify-between items-center">
            <div style="font-size:14px; font-weight:800;">☢️ Керування блоками АЕС</div>
            <button class="action-btn" onclick="closeSheet()">Готово</button>
          </div>
          <div style="font-size:9.5px; color:var(--cyan); background:rgba(6,182,212,0.10); border:1px solid rgba(6,182,212,0.28); border-radius:9px; padding:5px 8px;">
            Торкніться зліва (−) або справа (+) плитки: <b>0% ↔ 50% ↔ 100%</b>
          </div>
          ${anyBS ? `
            <div class="card" style="border-color:rgba(245,158,11,0.5); background:rgba(45,30,10,0.45); font-size:10px;">
              <div style="font-weight:800; color:#fcd34d; margin-bottom:4px;">⚡ Чекліст власних потреб (ГЦН) Чорного старту:</div>
              <div class="mono ${freqOk ? 'text-green' : 'text-red'}">${freqOk ? '✓' : '✗'} Частота 49.5–50.5 Гц (зараз ${state.freq.toFixed(2)} Гц)</div>
              <div class="mono ${resOk ? 'text-green' : 'text-red'}">${resOk ? '✓' : '✗'} Резерв ≥ 4.0 МВт на насоси (зараз ${resMW.toFixed(1)} МВт)</div>
              <div style="font-size:9px; color:var(--muted); margin-top:3px;">Розгін триває 15 ігр. хв (-4 МВт). При &lt;48.8 Гц запуск зривається.</div>
            </div>
          ` : ''}
          <div class="flex-col gap-2">
            ${state.aesBlocks.map(b => renderAesTileHTML(b, blockMW, bsReady)).join('')}
          </div>
        `;
      } else if (activeSheet === 'maneuver') {
        const curPct = Math.round(state.solarCurtailment * 100);
        box.innerHTML = `
          <div class="sheet-handle"></div>
          <div class="flex justify-between items-center">
            <div style="font-size:14px; font-weight:800;">🏭 Маневрування ТЕЦ, ГЕС та СЕС</div>
            <button class="action-btn" onclick="closeSheet()">Готово</button>
          </div>
          <div style="font-size:9.5px; color:var(--cyan); background:rgba(6,182,212,0.10); border:1px solid rgba(6,182,212,0.28); border-radius:9px; padding:5px 8px;">
            Тап зліва (−20%) або справа (+20%) змінює цільову потужність турбін.
          </div>
          <div class="flex-col gap-2">
            ${renderTesTileHTML()}
            ${renderGesTileHTML()}
            <div class="card flex justify-between items-center">
              <div>
                <div style="font-size:11px; font-weight:800;">☀️ Сонячна генерація (СЕС) <span class="mono text-green">${state.solarMW.toFixed(1)} МВт</span></div>
                <div style="font-size:9px; color:var(--muted);">Ліміт диспетчера: ${curPct}% (компенсація ₴1.8т/МВт·г)</div>
              </div>
              <button class="action-btn ${curPct < 100 ? 'amber' : 'green'}" onclick="cycleSolarCurtail()">СЕС ${curPct}%</button>
            </div>
          </div>
        `;
      } else if (activeSheet === 'diesel') {
        const fuelPct = Math.round((state.dieselFuelMWh / state.dieselMaxFuelMWh) * 100);
        const g = state.gaes;
        const gPct = Math.round((g.energyMWh / g.capMWh) * 100);
        box.innerHTML = `
          <div class="sheet-handle"></div>
          <div class="flex justify-between items-center">
            <div style="font-size:14px; font-weight:800;">⛽ Дизель та 💧 ГАЕС</div>
            <button class="action-btn" onclick="closeSheet()">Готово</button>
          </div>
          <div class="card flex-col gap-2">
            <div class="flex justify-between items-center">
              <div>
                <div style="font-size:12px; font-weight:800;">⛽ Дизель-генератори (${state.dieselCount} шт • ${(state.dieselCount * 2.5).toFixed(1)} МВт)</div>
                <div class="mono" style="font-size:9.5px; color:var(--muted);">Цистерна: ${state.dieselFuelMWh.toFixed(1)} / ${state.dieselMaxFuelMWh} МВт·г (${fuelPct}%)</div>
              </div>
              <button class="action-btn ${state.dieselTargetOn ? 'red' : 'green'}" onclick="toggleDiesel()">${state.dieselTargetOn ? 'СТОП' : 'СТАРТ'}</button>
            </div>
            <div class="bar-track"><div class="bar-fill" style="width:${fuelPct}%; background:${fuelPct < 25 ? 'var(--crimson)' : 'var(--amber)'};"></div></div>
            <button class="action-btn amber" style="width:100%;" onclick="orderDieselRefill()" ${state.dieselRefillLeftH > 0 ? 'disabled' : ''}>
              ${state.dieselRefillLeftH > 0 ? `🚚 Бензовоз у дорозі (${fmtHoursMin(state.dieselRefillLeftH)})` : '🚚 Замовити бензовоз (₴320т • 4 год)'}
            </button>
          </div>
          <div class="card flex-col gap-2">
            <div class="flex justify-between items-center">
              <div style="font-size:12px; font-weight:800;">💧 ГАЕС (25 МВт / 120 МВт·г • ККД 73%)</div>
              ${g.built ? `<span class="mono text-cyan" style="font-weight:800;">${gPct}%</span>` : ''}
            </div>
            ${!g.built ? `
              <div style="font-size:10px; color:var(--muted);">Великий гідроакумулятор: вбирає нічний профіцит АЕС/ТЕЦ і віддає в піки (розгін 5 ігр. хв).</div>
              <button class="primary-cta" onclick="buildGaes()">Побудувати ГАЕС (₴3.20M)</button>
            ` : `
              <div class="bar-track"><div class="bar-fill" style="width:${gPct}%; background:var(--cyan);"></div></div>
              <div class="mono" style="font-size:9.5px; color:var(--muted);">Потік: <b style="color:#fff;">${g.powerMW > 0.1 ? `+${g.powerMW.toFixed(1)} МВт (Турбіна)` : g.powerMW < -0.1 ? `${g.powerMW.toFixed(1)} МВт (Насос)` : '0.0 МВт'}</b></div>
              <div style="display:grid; grid-template-columns:repeat(5,1fr); gap:4px;">
                ${[{k:'auto',l:'АВТО'},{k:'peak',l:'ПІК'},{k:'pump',l:'НАСОС'},{k:'turb',l:'ТУРБ'},{k:'off',l:'ВИМК'}].map(m =>
                  `<button class="action-btn ${g.mode===m.k?'cyan':''}" style="padding:5px 2px; font-size:9px; text-align:center;" onclick="setGaesMode('${m.k}')">${m.l}</button>`
                ).join('')}
              </div>
            `}
          </div>
        `;
      } else if (activeSheet === 'import') {
        const interCut = hasEmergency('interconnector_cut');
        const baseLim = Math.min(20, state.interconnectorLimitMW);
        const effImpLim = getEffectiveImportLimitMW();
        const stdImpPrice = Math.round(state.spotPrice * 1.5);
        const emgImpPrice = stdImpPrice * 2;
        box.innerHTML = `
          <div class="sheet-handle"></div>
          <div class="flex justify-between items-center">
            <div style="font-size:14px; font-weight:800;">🌐 Імпорт / Експорт ENTSO-E</div>
            <button class="action-btn" onclick="closeSheet()">Готово</button>
          </div>
          <div class="card flex-col gap-2">
            <div class="flex justify-between items-center">
              <div>
                <div style="font-size:11.5px; font-weight:800;">Штатний авто-імпорт <span class="mono text-cyan">(до ${baseLim} МВт)</span></div>
                <div style="font-size:9.5px; color:var(--muted);">Тариф імпорту: <b class="text-amber">${fmtMoney(stdImpPrice)}/МВт·г</b> (×1.5 до експорту ${fmtMoney(state.spotPrice)})</div>
              </div>
              <button class="action-btn ${state.autoImportEnabled ? 'cyan' : ''}" onclick="toggleAutoImport()" ${interCut ? 'disabled' : ''}>
                ${state.autoImportEnabled ? 'АВТО ON' : 'ВИМК'}
              </button>
            </div>
            <div class="mono" style="font-size:10px; color:var(--muted);">
              Поточний потік: <b style="color:#fff;">${state.importMW > 0.1 ? `Імпорт ↓${state.importMW.toFixed(1)} / ${effImpLim} МВт` : state.exportMW > 0.1 ? `Експорт ↑${state.exportMW.toFixed(1)} / ${baseLim} МВт` : '0.0 МВт'}</b>
            </div>
          </div>
          <div class="card flex-col gap-2" style="border-color:rgba(245,158,11,0.45);">
            <div class="flex justify-between items-center">
              <div style="font-size:11.5px; font-weight:800; color:#fcd34d;">🚨 Аварійний імпорт (+50 МВт на 4 год)</div>
              ${state.emergencyImportLeftH > 0 ? `<span class="badge b-crit mono">${fmtHoursMin(state.emergencyImportLeftH)}</span>` : ''}
            </div>
            <div style="font-size:10px; color:#cbd5e1; line-height:1.35;">
              Екстрене розширення ліміту імпорту до <b>${baseLim + 50} МВт</b> на 4 ігрові години. Понад ліміт ${baseLim} МВт ціна становить <b>×2 від стандартного імпорту</b> (<span class="mono text-red">${fmtMoney(emgImpPrice)}/МВт·г</span>).
            </div>
            <button class="action-btn amber" style="width:100%; padding:8px;" onclick="activateEmergencyImport()" ${interCut || state.emergencyImportLeftH > 0 ? 'disabled' : ''}>
              ${interCut ? '⚡ Інтерконектор обірвано' : state.emergencyImportLeftH > 0 ? `Аварійний імпорт активний (${fmtHoursMin(state.emergencyImportLeftH)})` : '🚨 Затребувати аварійний імпорт (+50 МВт)'}
            </button>
          </div>
        `;
      } else if (activeSheet === 'dr') {
        const f = state.feeders.find(x => x.id === activeDrFeederId);
        if (!f) { closeSheet(); return; }
        const canDr = f.on && f.outageLeftH === 0 && f.microOutageLeftH === 0 && f.drLeftH === 0 && f.drCooldownH === 0;
        box.innerHTML = `
          <div class="sheet-handle"></div>
          <div class="flex justify-between items-center">
            <div style="font-size:14px; font-weight:800;">🤝 Demand Response: ${f.name}</div>
            <button class="action-btn" onclick="closeSheet()">Закрити</button>
          </div>
          <div class="card flex-col gap-2">
            <div style="font-size:11px; color:#cbd5e1; line-height:1.4;">
              Компенсація <b>₴45 000</b> за добровільне зниження споживання на <b>−50%</b> на <b>3 ігрові години</b> — без втрати довіри, без зриву контракту і без пускового стрибка.
            </div>
            <div class="mono" style="font-size:10px; color:var(--muted);">
              Зараз: <b style="color:#fff;">${f.actualMW.toFixed(1)} МВт</b> → після DR: <b class="text-green">~${(f.actualMW * 0.5).toFixed(1)} МВт</b>
            </div>
            ${f.drLeftH > 0
              ? `<div class="badge b-guar" style="padding:6px; text-align:center;">✅ DR активний: ${fmtHoursMin(f.drLeftH)}</div>`
              : f.drCooldownH > 0
              ? `<div class="badge b-q" style="padding:6px; text-align:center;">⏳ Перезарядка DR: ${fmtHoursMin(f.drCooldownH)}</div>`
              : `<button class="primary-cta" onclick="activateDR('${f.id}')" ${!canDr ? 'disabled' : ''}>Активувати DR −50% (₴45т)</button>`}
          </div>
        `;
      } else if (activeSheet === 'logs') {
        box.innerHTML = `
          <div class="sheet-handle"></div>
          <div class="flex justify-between items-center">
            <div style="font-size:14px; font-weight:800;">📋 Журнал диспетчера</div>
            <button class="action-btn" onclick="closeSheet()">Закрити</button>
          </div>
          <div class="flex-col gap-15">
            ${(state.eventLog || []).map(item => `
              <div class="card" style="padding:6px 9px; border-left:3px solid ${item.type === 'danger' ? 'var(--crimson)' : item.type === 'warn' ? 'var(--amber)' : item.type === 'success' ? 'var(--emerald)' : 'var(--cyan)'};">
                <div class="flex justify-between items-center" style="font-size:9px; color:var(--muted);">
                  <span class="mono">${item.time}</span>
                  <span>${item.type === 'danger' ? 'КРИТИЧНО' : item.type === 'warn' ? 'УВАГА' : 'ПОДІЯ'}</span>
                </div>
                <div style="font-size:10.5px; font-weight:700; color:#f1f5f9; margin-top:2px;">${item.text}</div>
              </div>
            `).join('')}
          </div>
        `;
      } else if (activeSheet === 'auto') {
        const a = state.automation;
        const rules = [
          { k: 'autoGpv', upg: 'scadaGpv', price: '₴450т', title: 'Авто-ГПВ за порогом', desc: 'Вмикає 1 чергу при дефіциті >3.2 МВт або BESS <22%, вимикає при профіциті.' },
          { k: 'autoDr', upg: 'scadaDr', price: '₴350т', title: 'Авто-DR щит (💎)', desc: 'Автоматично вмикає DR −50% на заводі при дефіциті або ротації ГПВ.' },
          { k: 'autoGpuPeak', upg: 'scadaGpu', price: '₴400т', title: 'Авто-ГПУ під пік', desc: 'Прогріває ГПУ о 16:40 на вечірній пік та вимикає вдень при профіциті.' },
          { k: 'hydroReserve', upg: 'scadaHydro', price: '₴350т', title: 'Резерв води ГЕС 35%', desc: 'Береже мінімум 35% водосховища вдень для вечірнього піку 17:00–22:00.' },
          { k: 'autoRestoreAchr', upg: 'scadaRestore', price: '₴500т', title: 'Авто-повернення АЧР', desc: 'По черзі повертає вибиті АЧР-1 райони, коли є запас >6 МВт.' }
        ];
        box.innerHTML = `
          <div class="sheet-handle"></div>
          <div class="flex justify-between items-center">
            <div style="font-size:14px; font-weight:800;">🤖 Автоматика та Merit Order</div>
            <button class="action-btn" onclick="closeSheet()">Готово</button>
          </div>
          <div class="card flex-col gap-15">
            <div style="font-size:10.5px; font-weight:800; color:#67e8f9;">Порядок запуску при дефіциті (Merit Order)</div>
            <div class="flex gap-1">
              <button class="action-btn ${a.meritOrder === 'economy' ? 'cyan' : ''}" style="flex:1; font-size:9.5px;" onclick="setMeritOrder('economy')">Економ (BESS→Імп)</button>
              <button class="action-btn ${a.meritOrder === 'balance' ? 'cyan' : ''}" style="flex:1; font-size:9.5px;" onclick="setMeritOrder('balance')">Баланс (Імп→BESS)</button>
              <button class="action-btn ${a.meritOrder === 'reserve' ? 'cyan' : ''}" style="flex:1; font-size:9.5px;" onclick="setMeritOrder('reserve')">Резерв (BESS пік)</button>
            </div>
          </div>
          <div class="card flex-col gap-2">
            <div style="font-size:10.5px; font-weight:800; color:#fcd34d;">Модулі Smart SCADA (купіть і перемикайте)</div>
            ${rules.map(r => `
              <div class="flex justify-between items-center gap-2" style="font-size:10px; border-top:1px solid rgba(148,163,184,0.12); padding-top:6px;">
                <div style="flex:1;">
                  <div style="font-weight:800; color:#f1f5f9;">${r.title}</div>
                  <div style="font-size:9px; color:var(--muted); margin-top:1px;">${r.desc}</div>
                </div>
                ${state.upgrades[r.upg]
                  ? `<button class="action-btn ${a[r.k] ? 'green' : ''}" style="min-width:62px;" onclick="toggleAutoRule('${r.k}')">${a[r.k] ? 'ON' : 'OFF'}</button>`
                  : `<button class="action-btn cyan mono" style="min-width:62px;" onclick="buyAsset('${r.upg}')">${r.price}</button>`}
              </div>
            `).join('')}
          </div>
        `;
      } else if (activeSheet === 'help') {
        box.innerHTML = `
          <div class="sheet-handle"></div>
          <div class="flex justify-between items-center">
            <div style="font-size:14px; font-weight:800;">❓ Довідка диспетчера</div>
            <button class="action-btn" onclick="closeSheet()">Зрозуміло</button>
          </div>
          <div class="card flex-col gap-15" style="font-size:10.5px; line-height:1.4; color:#cbd5e1;">
            <div><b class="text-green">1. Частота та прогноз (47.5–51.5 Гц):</b> смужка під шкалою показує прогноз частоти на 12 с уперед. При &lt;49.10 Гц спрацьовує АЧР-1.</div>
            <div><b class="text-cyan">2. Інтерактивна схема (Пн / Пд):</b> натисніть вузол Пн чи Пд для фільтрації, або об'єкт на схемі, щоб підсвітити його картку.</div>
            <div><b class="text-amber">3. КРИТ та черги (Ч1–Ч3):</b> відключення критичних об'єктів знімає <b>−2.4% довіри/год</b> і може спричинити штраф. Планові вимкнення за графіком позначаються бейджем <b>ГПВ</b>.</div>
            <div><b class="text-purple">4. Генерація (АЕС / ТЕЦ / ГЕС):</b> натискайте ліву (−) або праву (+) половину плиток станцій для плавної зміни потужності.</div>
          </div>
        `;
      }
    }

    function showEventModal(badge, title, body, actions) {
      document.getElementById('ev-badge').textContent = badge;
      document.getElementById('ev-title').textContent = title;
      document.getElementById('ev-body').textContent = body;
      const box = document.getElementById('ev-actions');
      box.innerHTML = '';
      actions.forEach(a => {
        const btn = document.createElement('button');
        btn.className = a.cls || 'action-btn';
        btn.style.width = '100%';
        btn.style.padding = '10px';
        btn.textContent = a.label;
        btn.onclick = a.fn;
        box.appendChild(btn);
      });
      document.getElementById('modal-event').classList.remove('hidden');
    }
    function closeEventModal() {
      document.getElementById('modal-event').classList.add('hidden');
    }

    function showToast(msg, type) {
      if (state && Array.isArray(state.eventLog)) {
        const stamp = `Д${state.day} ${fmtTime(state.hour)}`;
        const cleanMsg = String(msg).replace(/^[^\p{L}\p{N}«"'\-]+/u, '').trim();
        if (!state.eventLog[0] || state.eventLog[0].text !== cleanMsg) {
          state.eventLog.unshift({ time: stamp, text: cleanMsg, type: type || 'info' });
          if (state.eventLog.length > 25) state.eventLog.pop();
        }
      }
      const box = document.getElementById('toast-box');
      if (!box) return;
      // Route routine info/success to the 1-line status ticker so toasts never clutter cards or modals;
      // show floating top toast only for warn / danger alerts
      if (type !== 'danger' && type !== 'warn') {
        const tMsg = document.getElementById('ticker-msg');
        if (tMsg) tMsg.textContent = String(msg).replace(/^[^\p{L}\p{N}«"'\-]+/u, '').trim();
        return;
      }
      const el = document.createElement('div');
      el.className = 'toast ' + (type ? 't-' + type : '');
      el.textContent = msg;
      el.title = 'Натисніть, щоб закрити';
      el.onclick = () => { if (el.parentNode) el.parentNode.removeChild(el); };
      box.appendChild(el);
      while (box.children.length > 2) box.removeChild(box.firstChild);
      setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 2700);
    }

    // =========================================================================
    // 9. UI RENDERERS
    // =========================================================================
    function updateAllUI() {
      if (!state) return;
      updateHeroHUD();
      updateStickyTelemetry();
      updateEmergencyBanner();
      updateSubstationBars();
      updateRiskAndMiniLog();
      updateFilterButtons();
      renderFeedersGrid();
      updateDock();
      updateEdgeEffects();
      updateNavDot();
      if (activeSheet) renderSheetContent();
    }

    function applyTrustPillHighlight(pillEl) {
      if (!pillEl) return;
      pillEl.classList.remove('trust-warn-10', 'trust-crit-5');
      if (state.trust < 5) pillEl.classList.add('trust-crit-5');
      else if (state.trust < 10) pillEl.classList.add('trust-warn-10');
    }

    function updateStickyTelemetry() {
      const strip = document.getElementById('sticky-telemetry');
      if (!strip) return;
      strip.classList.toggle('hidden', activeTab === 'pult');
      if (activeTab === 'pult') return;

      const isDanger = state.freq < 47.50 || state.freq > 51.50;
      const isStage1 = !isDanger && (state.freq < 49.10 || state.freq > 50.80);
      const isWarn = !isDanger && !isStage1 && (state.freq < 49.40 || state.freq > 50.50);

      const stFreq = document.getElementById('st-freq');
      stFreq.textContent = `${state.freq.toFixed(2)} Гц`;
      stFreq.style.color = isDanger ? 'var(--crimson)' : isStage1 ? 'var(--amber)' : isWarn ? '#fde047' : 'var(--emerald)';

      const stBadge = document.getElementById('st-achr-badge');
      if (state.alarmSec > 0.05 && state.blackoutRealLeft === 0) {
        stBadge.textContent = 'РОЗВАЛ';
        stBadge.className = 'achr-badge';
        stBadge.style.fontSize = '7px';
        stBadge.style.padding = '0 4px';
      } else if (state.achr1Sec > 0.05 && state.blackoutRealLeft === 0) {
        stBadge.textContent = 'АЧР-1';
        stBadge.className = 'achr-badge stage1';
        stBadge.style.fontSize = '7px';
        stBadge.style.padding = '0 4px';
      } else {
        stBadge.classList.add('hidden');
      }

      const stTrust = document.getElementById('st-trust');
      stTrust.textContent = `${Math.round(state.trust)}%`;
      stTrust.className = 'st-val mono ' + (state.trust < 40 ? 'text-red' : state.trust < 60 ? 'text-amber' : 'text-green');
      applyTrustPillHighlight(document.getElementById('st-trust-pill'));

      const bal = state.pGen - state.pDem;
      const stBal = document.getElementById('st-balance');
      if (state.blackoutRealLeft > 0) {
        stBal.textContent = 'БЛЕКАУТ'; stBal.className = 'st-val mono text-red';
      } else if (bal < -0.5) {
        stBal.textContent = `ДЕФ ${bal.toFixed(1)}`; stBal.className = 'st-val mono text-red';
      } else if (bal > 0.5) {
        stBal.textContent = `+${bal.toFixed(1)} МВт`; stBal.className = 'st-val mono text-cyan';
      } else {
        stBal.textContent = `${bal >= 0 ? '+' : ''}${bal.toFixed(1)} МВт`; stBal.className = 'st-val mono text-green';
      }

      const stBud = document.getElementById('st-budget');
      stBud.textContent = fmtMoney(state.budget);
      stBud.className = 'st-val mono ' + (state.budget < 0 ? 'text-red' : 'text-green');
    }

    function updateHeroHUD() {
      document.getElementById('hdr-clock').textContent = state.day <= 20
        ? `День ${state.day}/20 • ${fmtTime(state.hour)}`
        : `День ${state.day} • ${fmtTime(state.hour)}`;
      const tSign = state.temp > 0 ? `+${state.temp}` : `${state.temp}`;
      document.getElementById('hdr-temp').textContent = `${tSign}°C`;

      const fEl = document.getElementById('hud-freq');
      fEl.textContent = state.freq.toFixed(2);
      const isDanger = state.freq < 47.50 || state.freq > 51.50;
      const isStage1 = !isDanger && (state.freq < 49.10 || state.freq > 50.80);
      const isWarn = !isDanger && !isStage1 && (state.freq < 49.40 || state.freq > 50.50);
      fEl.style.color = isDanger ? 'var(--crimson)' : isStage1 ? 'var(--amber)' : isWarn ? '#fde047' : 'var(--emerald)';

      const cells = document.getElementById('seg-bar').querySelectorAll('.seg-cell');
      const norm = state.freq < 50.0 ? Math.max(-1, (state.freq - 50.0) / 2.5) : Math.min(1, (state.freq - 50.0) / 1.5);
      const activeIdx = Math.round((norm + 1) * 5);
      cells.forEach((c, idx) => {
        const lit = (idx === 5) || (activeIdx < 5 && idx >= activeIdx && idx < 5) || (activeIdx > 5 && idx <= activeIdx && idx > 5);
        if (!lit) {
          c.style.background = (idx <= 1 || idx >= 9) ? 'rgba(239, 68, 68, 0.22)' : 'rgba(148,163,184,0.14)';
          c.style.boxShadow = 'none';
        } else {
          const d = Math.abs(idx - 5);
          const col = d >= 4 ? 'var(--crimson)' : d >= 2 ? 'var(--amber)' : 'var(--emerald)';
          c.style.background = col; c.style.boxShadow = `0 0 6px ${col}`;
        }
      });

      const a1 = document.getElementById('hud-achr1'), a2 = document.getElementById('hud-achr'), l50 = document.getElementById('hud-50-lbl');
      if (state.alarmSec > 0.05 && state.blackoutRealLeft === 0) {
        a2.textContent = `РОЗВАЛ: ${Math.max(0, ACHR_LIMIT_SEC - state.alarmSec).toFixed(1)}с`;
        a2.classList.remove('hidden'); a1.classList.add('hidden'); l50.classList.add('hidden');
      } else if (state.achr1Sec > 0.05 && state.blackoutRealLeft === 0) {
        a1.textContent = `АЧР-1: ${Math.max(0, ACHR1_LIMIT_SEC - state.achr1Sec).toFixed(1)}с`;
        a1.classList.remove('hidden'); a2.classList.add('hidden'); l50.classList.add('hidden');
      } else {
        a1.classList.add('hidden'); a2.classList.add('hidden'); l50.classList.remove('hidden');
      }

      // 12s Forecast Vector Bar
      const pred = state.predictedFreq || state.freq;
      const toPct = f => Math.max(0, Math.min(100, ((f - 47.5) / 4.0) * 100));
      const curPct = toPct(state.freq);
      const predPct = toPct(pred);
      const vecEl = document.getElementById('freq-forecast-vec');
      const predLbl = document.getElementById('hud-freq-pred');
      if (vecEl && predLbl) {
        const left = Math.min(curPct, predPct);
        const width = Math.max(2, Math.abs(predPct - curPct));
        const predDanger = pred < 48.2 || pred > 51.2;
        const predWarn = !predDanger && (pred < 49.2 || pred > 50.6);
        const vCol = predDanger ? 'var(--crimson)' : predWarn ? 'var(--amber)' : 'var(--emerald)';
        vecEl.style.left = `${left.toFixed(1)}%`;
        vecEl.style.width = `${width.toFixed(1)}%`;
        vecEl.style.background = vCol;
        const arrow = pred - state.freq > 0.04 ? '▲' : pred - state.freq < -0.04 ? '▼' : '→';
        predLbl.textContent = `${pred.toFixed(2)} Гц (${arrow})`;
        predLbl.style.color = vCol;
      }

      const bal = state.pGen - state.pDem;
      const bPill = document.getElementById('hud-balance-pill');
      if (state.blackoutRealLeft > 0) {
        bPill.textContent = 'БЛЕКАУТ'; bPill.className = 'stat-val mono text-red';
      } else if (bal < -0.5) {
        bPill.textContent = `ДЕФ ${bal.toFixed(1)} МВт`; bPill.className = 'stat-val mono text-red';
      } else if (bal > 0.5) {
        bPill.textContent = `ПРОФ +${bal.toFixed(1)}`; bPill.className = 'stat-val mono text-cyan';
      } else {
        bPill.textContent = `БАЛАНС ${bal >= 0 ? '+' : ''}${bal.toFixed(1)}`; bPill.className = 'stat-val mono text-green';
      }

      const budEl = document.getElementById('hud-budget');
      budEl.textContent = fmtMoney(state.budget);
      budEl.className = 'stat-val mono ' + (state.budget < 0 ? 'text-red' : 'text-green');

      const trEl = document.getElementById('hud-trust');
      trEl.textContent = `${Math.round(state.trust)}%`;
      trEl.className = 'stat-val mono ' + (state.trust < 40 ? 'text-red' : state.trust < 60 ? 'text-amber' : 'text-green');
      applyTrustPillHighlight(document.getElementById('hud-trust-pill'));

      const ieEl = document.getElementById('hud-impexp');
      if (state.exportMW > 0.1) {
        ieEl.textContent = `↑${state.exportMW.toFixed(0)}/${getEffectiveExportLimitMW()}`;
        ieEl.className = 'stat-val mono text-green';
      } else {
        ieEl.textContent = `↓${state.importMW.toFixed(0)}/${getEffectiveImportLimitMW()}`;
        ieEl.className = 'stat-val mono text-cyan';
      }

      const bsBar = document.getElementById('hud-blackstart-bar');
      if (state.blackoutRealLeft > 0) {
        const pct = Math.round(((BLACKOUT_REAL_SEC - state.blackoutRealLeft) / BLACKOUT_REAL_SEC) * 100);
        bsBar.classList.remove('hidden');
        document.getElementById('hud-bs-text').textContent = `БЛЕКАУТ (${state.blackoutReason})`;
        document.getElementById('hud-bs-pct').textContent = `${pct}%`;
        document.getElementById('hud-bs-fill').style.width = `${pct}%`;
      } else {
        bsBar.classList.add('hidden');
      }
    }

    function updateEmergencyBanner() {
      const el = document.getElementById('emg-banner');
      if (state.emergencies.length === 0) { el.classList.add('hidden'); return; }
      el.classList.remove('hidden');
      const e = state.emergencies[0];
      const extra = state.emergencies.length > 1 ? ` (+${state.emergencies.length - 1})` : '';
      let right = `<span class="mono text-amber">${e.leftH.toFixed(1)}г</span>`;
      if (e.type === 'cyberattack') right = `<button class="action-btn red" onclick="payCyberDefense()">Захист ₴800т</button>`;
      else if (e.type === 'substation_dmg') right = `<span class="mono text-amber">${e.crewsAssigned}/2 бриг • ${e.leftH.toFixed(1)}г</span>`;
      el.innerHTML = `<div style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;"><b>🚨 ${e.title}${extra}:</b> ${e.desc}</div>${right}`;
    }

    function updateSubstationBars() {
      const heatDerate = state.temp > 30;
      ['N', 'S'].forEach(k => {
        const h = state.hubs[k];
        const lim = getEffectiveHubLimit(k);
        const pct = Math.round((h.loadMW / Math.max(1, lim)) * 100);
        const btn = document.getElementById(`hub-btn-${k}`);
        const txt = document.getElementById(`hub-${k.toLowerCase()}-pct`);
        const fill = document.getElementById(`hub-${k.toLowerCase()}-fill`);
        btn.className = 'hub-btn' + (activeFilter === k ? ' active-filter' : '') + (h.tripLeftH > 0 || pct >= 95 ? ' danger' : '');
        if (h.tripLeftH > 0) {
          txt.textContent = `ВИБИТО ${fmtHoursMin(h.tripLeftH)}`;
          txt.style.color = 'var(--crimson)';
          fill.style.width = '100%'; fill.style.background = 'var(--crimson)';
        } else {
          const lossTag = h.lossMW > 0.1 ? ` +${h.lossMW.toFixed(1)}I²R` : '';
          txt.textContent = `${heatDerate ? '☀️' : ''}${pct}% (${h.loadMW.toFixed(0)}/${lim}${lossTag})`;
          txt.style.color = pct >= 95 ? 'var(--crimson)' : pct >= 85 ? 'var(--amber)' : '#e2e8f0';
          fill.style.width = `${Math.min(100, pct)}%`;
          fill.style.background = pct >= 95 ? 'var(--crimson)' : pct >= 85 ? 'var(--amber)' : (k === 'N' ? 'var(--cyan)' : 'var(--purple)');
        }
      });
    }

    function updateRiskAndMiniLog() {
      const risk = Math.round(state.accidentRisk || 0);
      const tDot = document.getElementById('ticker-dot');
      const tRisk = document.getElementById('ticker-risk');
      const tMsg = document.getElementById('ticker-msg');
      if (tRisk && tDot && tMsg) {
        const col = risk >= 65 ? 'var(--crimson)' : risk >= 30 ? 'var(--amber)' : 'var(--emerald)';
        tDot.style.color = col;
        tRisk.style.color = col;
        tRisk.textContent = `${risk}%`;
        const latest = state.eventLog && state.eventLog[0] ? state.eventLog[0].text : 'Система стабільна';
        tMsg.textContent = latest;
      }
      const rCard = document.getElementById('risk-card');
      const rArc = document.getElementById('risk-arc');
      const rTxt = document.getElementById('risk-pct-svg');
      const rLvl = document.getElementById('risk-lvl-lbl');
      if (rCard && rArc && rTxt && rLvl) {
        const totalLen = 125.66;
        const offset = totalLen - (Math.min(100, Math.max(0, risk)) / 100) * totalLen;
        const col = risk >= 65 ? '#ef4444' : risk >= 30 ? '#f59e0b' : '#10b981';
        rArc.style.strokeDashoffset = offset.toFixed(1);
        rArc.style.stroke = col;
        rTxt.textContent = `${risk}%`;
        rLvl.textContent = risk >= 65 ? 'ВИСОКИЙ' : risk >= 30 ? 'УВАГА' : 'НОРМА';
        rLvl.style.color = col;
        rCard.className = 'risk-card' + (risk >= 65 ? ' risk-high' : risk >= 30 ? ' risk-med' : '');
      }

      const logBox = document.getElementById('mini-log-list');
      if (logBox && Array.isArray(state.eventLog)) {
        logBox.innerHTML = state.eventLog.slice(0, 3).map(ev => {
          const cls = ev.type === 'danger' ? 'l-danger' : ev.type === 'warn' ? 'l-warn' : ev.type === 'success' ? 'l-success' : '';
          return `<div class="log-mini-row ${cls}"><span class="mono" style="opacity:0.65;">${ev.time.split(' ')[1] || ev.time}</span> ${ev.text}</div>`;
        }).join('');
      }

      const autoBtn = document.getElementById('btn-map-auto');
      if (autoBtn) {
        const isAuto = state.ges.auto && state.autoImportEnabled;
        autoBtn.textContent = isAuto ? '⚙️ АВТО-БАЛАНС' : '🖐️ РУЧНИЙ';
        autoBtn.className = 'map-overlay-btn ' + (isAuto ? 'active-cyan' : 'active-amber');
      }
      const drBtn = document.getElementById('btn-map-dr');
      if (drBtn) {
        const anyDr = state.feeders.some(f => f.drLeftH > 0);
        drBtn.textContent = anyDr ? '⚡ DR АКТИВНИЙ' : '⚡ DR −50%';
        drBtn.className = 'map-overlay-btn' + (anyDr ? ' active-cyan' : '');
      }
    }

    function updateFilterButtons() {
      const alertsCount = state.feeders.filter(f => f.outageLeftH > 0 || f.microOutageLeftH > 0 || f.freezeH > 1.0 || state.hubs[f.hub].tripLeftH > 0).length;
      document.getElementById('flt-all').textContent = `Усі (${state.feeders.length})`;
      document.getElementById('flt-alerts').textContent = `Аварії (${alertsCount})`;
      ['all', 'N', 'S', 'alerts'].forEach(k => {
        const b = document.getElementById(`flt-${k}`);
        b.className = 'flt-chip' + (activeFilter === k ? ' active' : '') + (k === 'alerts' && alertsCount > 0 ? ' has-alert' : '');
      });
    }

    function renderFeedersGrid() {
      const grid = document.getElementById('feeders-grid');
      if (!grid) return;
      const offQs = getOffQueues();
      const list = state.feeders.filter(f => {
        if (activeFilter === 'N' || activeFilter === 'S') return f.hub === activeFilter;
        if (activeFilter === 'alerts') return f.outageLeftH > 0 || f.microOutageLeftH > 0 || f.freezeH > 1.0 || state.hubs[f.hub].tripLeftH > 0;
        return true;
      });
      if (list.length === 0) {
        if (grid.dataset.keys !== '__empty__') {
          grid.dataset.keys = '__empty__';
          grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:18px; color:var(--muted); font-size:11px;">Немає об'єктів за цим фільтром</div>`;
        }
        return;
      }

      const nextKeys = list.map(f => f.id).join(',');
      if (grid.dataset.keys !== nextKeys) {
        grid.dataset.keys = nextKeys;
        grid.innerHTML = list.map(f => `
          <div id="fcard-${f.id}" class="f-card" onclick="onFeederTap('${f.id}')">
            <div class="f-bg-fill" data-role="bg"></div>
            <div class="f-card-inner">
              <div class="flex justify-between items-center gap-1">
                <div class="f-name" data-role="name"></div>
                <div class="flex items-center gap-1" data-role="right"></div>
              </div>
              <div class="f-meta">
                <span data-role="left"></span>
                <span data-role="sub"></span>
              </div>
              <div class="f-bar"><div class="f-bar-fill" data-role="bar"></div></div>
            </div>
          </div>
        `).join('');
      }

      const setHtml = (el, val) => {
        if (el && el.dataset.cached !== val) {
          el.dataset.cached = val;
          el.innerHTML = val;
        }
      };

      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        const card = document.getElementById(`fcard-${f.id}`);
        if (!card) continue;

        const isConstructing = !!f.constructing;
        const hubTripped = state.hubs[f.hub].tripLeftH > 0;
        const isOutage = !isConstructing && f.outageLeftH > 0;
        const isPartialOutage = isOutage && f.outagePartial;
        const isMicro = !isConstructing && f.microOutageLeftH > 0 && !isOutage;
        const isWaiting = isOutage && !f.crewAssigned;
        const isFreezing = !isConstructing && f.freezeH > 0.5 && !isOutage && !isMicro;
        const isPlannedGpv = !isConstructing && !f.on && !isOutage && !isMicro && !hubTripped && getFeederQueues(f).length > 0 && isFeederInQueues(f, offQs) && f.manualOverride === null;
        const isOvertime = !isConstructing && f.on && (!isOutage || isPartialOutage) && !isMicro && !hubTripped && f.overtime && f.overtime.active && f.overtime.currentBonus > 0.02;
        const isWave = !isConstructing && f.on && (!isOutage || isPartialOutage) && !isMicro && !hubTripped && f.waveMult > 1.12;
        const effectivelyOn = !isConstructing && f.on && (!isOutage || isPartialOutage) && !isMicro && !hubTripped;

        let stCls = isConstructing ? 'st-gpv' : f.on ? 'st-on' : (isPlannedGpv ? 'st-gpv' : 'st-off');
        if (isOutage || hubTripped) stCls = isPartialOutage ? 'st-micro' : 'st-outage';
        else if (isMicro) stCls = 'st-micro';
        else if (isFreezing) stCls = 'st-frost';
        else if (isOvertime) stCls = 'st-overtime';
        else if (isWave) stCls = 'st-wave';

        const accentCls = f.queue === 0 ? ' accent-crit' : f.contract ? ' accent-contract' : '';
        const hlCls = highlightedFeederId === f.id ? ' hl-map' : '';
        const nextCardCls = `f-card ${stCls}${accentCls}${hlCls}`;
        if (card.className !== nextCardCls) card.className = nextCardCls;

        const qTxt = isConstructing ? 'БУД' : formatFeederQueues(f);
        const qCls = isConstructing ? 'b-gpv' : getFeederQueues(f).length === 0 ? 'b-crit' : 'b-q';
        const gpvTag = isConstructing ? '' : isPlannedGpv ? ` <span class="badge b-gpv">📅 ГПВ</span>` : (!f.on && !isOutage && !isMicro && !hubTripped && f.achrShed ? ` <span class="badge b-crit">АЧР</span>` : '');
        // Show −2.4%/г warning when a critical feeder is actually OFF and draining trust
        const critPenaltyTag = !isConstructing && f.baseCrit && !effectivelyOn
          ? `<span class="mono text-red" style="font-size:8px; font-weight:800;">−2.4%/г</span>`
          : '';
        const growthRatio = f.initialBaseMW ? f.baseMW / f.initialBaseMW : 1;
        const phaseBadge = growthRatio > 1.05 ? ` <span class="badge b-ph">×${growthRatio.toFixed(1)}</span>` : (f.phase > 1 ? ` <span class="badge b-ph">${toRoman(f.phase)}</span>` : '');
        const otBadge = isOvertime ? `<span class="badge b-ot mono">▲+${Math.round(f.overtime.currentBonus * 100)}%</span>` : '';
        const isDrEligible = (f.type === 'biz' || f.type === 'contract') && f.on && !isOutage && !isMicro && !hubTripped;
        const drHtml = isDrEligible
          ? `<span class="dr-pill ${f.drLeftH > 0 ? 'active' : ''}" onclick="event.stopPropagation(); openSheet('dr', '${f.id}')">${f.drLeftH > 0 ? `DR ${fmtHoursMin(f.drLeftH)}` : 'DR'}</span>`
          : (f.contract ? '💎' : '');

        let subTxt = '';
        let barPct = 0, barCol = 'var(--emerald)';
        let bgFillPct = 0, bgFillCol = 'rgba(16, 185, 129, 0.07)';

        if (isConstructing) {
          const totalH = f.buildTotalH || 30;
          const pct = Math.max(0, Math.min(100, ((totalH - (f.buildLeftH || 0)) / totalH) * 100));
          subTxt = `<span class="text-cyan">🏗️ ~${(f.buildEstMW || f.baseMW).toFixed(1)}М • ${fmtHoursMin(f.buildLeftH || 0)}</span>`;
          barPct = Math.round(pct);
          barCol = 'var(--cyan)';
          bgFillPct = Math.round(pct);
          bgFillCol = 'rgba(6, 182, 212, 0.08)';
        } else if (hubTripped) {
          subTxt = `<span class="text-red">ВУЗОЛ ВИБИТО</span>`; barPct = 100; barCol = 'var(--crimson)';
        } else if (isPartialOutage) {
          const crewTag = f.crewAssigned ? `РЕМ ${fmtHoursMin(f.outageLeftH)}` : 'ОЧІКУЄ БРИГ.';
          subTxt = `<span class="text-amber">½ (${f.actualMW.toFixed(1)}М) ${crewTag}</span>`;
          barPct = 50; barCol = 'var(--amber)'; bgFillPct = 50; bgFillCol = 'rgba(245, 158, 11, 0.10)';
        } else if (isWaiting) {
          subTxt = `<span class="text-red">ОЧІКУЄ БРИГАДУ</span>`; barPct = 100; barCol = 'var(--crimson)';
        } else if (isOutage) {
          subTxt = `<span class="text-amber">РЕМОНТ ${fmtHoursMin(f.outageLeftH)}</span>`; barPct = Math.round(((2 - f.outageLeftH) / 2) * 100); barCol = 'var(--amber)';
        } else if (isMicro) {
          subTxt = `<span class="text-amber">⚡ МІКРОЗБІЙ ${fmtHoursMin(f.microOutageLeftH)}</span>`; barPct = Math.round(((0.67 - f.microOutageLeftH) / 0.67) * 100); barCol = 'var(--amber)';
        } else if (isFreezing) {
          subTxt = `<span class="text-cyan">❄️ Мороз ${f.freezeH.toFixed(1)}/${state.cfg.freezeLimitH}г</span>`; barPct = Math.min(100, (f.freezeH / state.cfg.freezeLimitH) * 100); barCol = '#38bdf8';
        } else if (f.on) {
          const waveTag = isWave ? ` <span class="text-amber">+${Math.round((f.waveMult - 1) * 100)}%</span>` : '';
          subTxt = `<span class="mono" style="color:#e2e8f0; font-weight:700;">${f.actualMW.toFixed(1)} МВт</span>${waveTag}`;
          barPct = Math.min(100, (f.actualMW / (f.baseMW * 2)) * 100);
          barCol = isOvertime ? 'var(--purple)' : isWave ? 'var(--amber)' : 'var(--emerald)';
          bgFillPct = barPct;
          bgFillCol = isOvertime ? 'rgba(168, 85, 247, 0.12)' : isWave ? 'rgba(245, 158, 11, 0.11)' : 'rgba(16, 185, 129, 0.08)';
        } else if (isPlannedGpv) {
          const inrushPct = Math.round((f.type === 'res' ? 0.45 : 0.32) * (state.upgrades.smartGrid ? 0.55 : 1.0) * (1 - Math.exp(-f.offHours / 3.0)) * 100);
          subTxt = inrushPct >= 15
            ? `<span class="text-amber">ГПВ ${f.offHours.toFixed(1)}г • ▲+${inrushPct}%</span>`
            : `<span class="text-amber">ГПВ ${f.offHours.toFixed(1)}г</span>`;
          barPct = Math.min(100, (f.offHours / 4.0) * 100);
          barCol = 'var(--amber)';
        } else {
          const inrushPct = Math.round((f.type === 'res' ? 0.85 : 0.32) * (state.upgrades.smartGrid ? 0.55 : 1.0) * (1 - Math.exp(-f.offHours / 3.0)) * 100);
          const estMW = (getFeederSteadyDemand(f) * (1 + inrushPct / 100)).toFixed(0);
          subTxt = inrushPct >= 18
            ? `<span class="text-amber">⚡+${inrushPct}% (~${estMW}М)</span>`
            : `<span class="text-muted">ВИМК ${f.offHours.toFixed(1)}г</span>`;
          barPct = inrushPct >= 18 ? Math.min(100, inrushPct) : 0;
          barCol = inrushPct >= 40 ? 'var(--crimson)' : 'var(--amber)';
        }

        const bgEl = card.querySelector('[data-role="bg"]');
        const barEl = card.querySelector('[data-role="bar"]');
        if (bgEl) {
          const bgW = `${bgFillPct}%`;
          if (bgEl.style.width !== bgW) bgEl.style.width = bgW;
          if (bgEl.style.background !== bgFillCol) bgEl.style.background = bgFillCol;
        }
        if (barEl) {
          const barW = `${barPct}%`;
          if (barEl.style.width !== barW) barEl.style.width = barW;
          if (barEl.style.background !== barCol) barEl.style.background = barCol;
        }
        setHtml(card.querySelector('[data-role="name"]'), `${f.name}${phaseBadge}`);
        setHtml(card.querySelector('[data-role="right"]'), `${critPenaltyTag}${otBadge}${drHtml}`);
        setHtml(card.querySelector('[data-role="left"]'), `<span class="badge ${qCls}">${qTxt}</span>${gpvTag} <span class="mono">${f.hub === 'N' ? 'Пн' : 'Пд'}</span>`);
        setHtml(card.querySelector('[data-role="sub"]'), subTxt);
      }
    }

    function updateDock() {
      const cyber = hasEmergency('cyberattack');
      const interCut = hasEmergency('interconnector_cut');

      [0, 1, 2].forEach(m => {
        document.getElementById(`gpv-${m}`).className = 'gpv-btn' + (state.gpvMode === m ? ` active-${m}` : '');
      });
      const offQs = getOffQueues();
      document.getElementById('gpv-info').textContent = state.gpvMode === 0 ? 'Усі ON' : `Вимк: Ч${offQs.join(',')}`;

      const avail = getAvailableBaseBreakdown();
      const builtAes = state.aesBlocks.filter(b => b.built).length;
      const onAes = state.aesBlocks.filter(b => b.built && b.actualPct > 0.1 && b.pprLeftH === 0).length;
      const readyBS = state.aesBlocks.some(b => b.built && b.actualPct === 0 && b.blackStartLeftH === 0 && b.lockoutH === 0 && b.pprLeftH === 0);
      const rampingUp = state.aesBlocks.some(b => b.built && b.pprLeftH === 0 && b.targetPct - b.actualPct > 0.5);
      const rampingDown = state.aesBlocks.some(b => b.built && b.pprLeftH === 0 && b.actualPct - b.targetPct > 0.5);
      const rampArrow = rampingUp ? ' ▲' : rampingDown ? ' ▼' : '';
      const dAes = document.getElementById('dock-aes');
      dAes.className = 'dock-chip ' + (readyBS ? 'dc-amber' : rampingUp ? 'dc-cyan' : rampingDown ? 'dc-amber' : onAes > 0 ? 'dc-green' : 'dc-red');
      dAes.innerHTML = `<span class="dc-top ${onAes > 0 ? 'text-green' : 'text-amber'}">АЕС ${onAes}/${builtAes}${rampArrow}</span><span class="dc-sub mono">${avail.aes.toFixed(1)} МВт</span>`;

      const dMan = document.getElementById('dock-maneuver');
      dMan.className = 'dock-chip ' + (state.tes.maintLeftH > 0 ? 'dc-red' : state.ges.auto ? 'dc-cyan' : 'dc-amber');
      dMan.innerHTML = `<span class="dc-top ${state.ges.auto ? 'text-cyan' : 'text-amber'}">ТЕЦ/ГЕС${state.ges.auto ? ' ⚡' : ''}</span><span class="dc-sub mono">${avail.tes.toFixed(0)}+${avail.ges.toFixed(1)} МВт</span>`;

      const dGpu = document.getElementById('dock-gpu');
      dGpu.className = 'dock-chip' + (state.gpuTargetOn ? ' dc-amber' : '');
      dGpu.innerHTML = `<span class="dc-top ${state.gpuTargetOn ? 'text-amber' : ''}">ГПУ (${state.gpuCount})</span><span class="dc-sub mono">${state.gpuTargetOn ? state.gpuMW.toFixed(1) + ' МВт' : 'ВИМК'}</span>`;

      const fuelPct = Math.round((state.dieselFuelMWh / state.dieselMaxFuelMWh) * 100);
      const gPct = Math.round((state.gaes.energyMWh / state.gaes.capMWh) * 100);
      const dDies = document.getElementById('dock-diesel');
      dDies.className = 'dock-chip' + (state.dieselTargetOn ? ' dc-amber' : state.gaes.built ? ' dc-cyan' : fuelPct < 25 ? ' dc-red' : '');
      dDies.innerHTML = `<span class="dc-top">Диз / ГАЕС</span><span class="dc-sub mono">⛽${fuelPct}% ${state.gaes.built ? '💧' + gPct + '%' : ''}</span>`;

      const cap = state.bessCount * 20;
      const soc = cap > 0 ? Math.round((state.bessEnergyMWh / cap) * 100) : 0;
      const arr = state.bessPowerMW > 0.2 ? '↓' : state.bessPowerMW < -0.2 ? '↑' : '';
      const mLbl = cyber ? 'КІБЕР' : { auto: 'АВТО', peak: 'ПІК', arb: 'АРБ' }[state.bessMode];
      const dBess = document.getElementById('dock-bess');
      dBess.className = 'dock-chip ' + (cyber ? 'dc-red' : state.bessPowerMW > 0.2 ? 'dc-amber' : 'dc-cyan');
      dBess.innerHTML = `<span class="dc-top ${cyber ? 'text-red' : 'text-cyan'}">BESS ${soc}%${arr}</span><span class="dc-sub mono">${mLbl}</span>`;

      const effImpLim = getEffectiveImportLimitMW();
      const isEmgImp = state.emergencyImportLeftH > 0;
      const dImp = document.getElementById('dock-imp');
      dImp.className = 'dock-chip' + (interCut || cyber ? ' dc-red' : isEmgImp ? ' dc-amber' : state.autoImportEnabled ? ' dc-cyan' : '');
      dImp.innerHTML = `<span class="dc-top ${interCut || cyber ? 'text-red' : isEmgImp ? 'text-amber' : 'text-cyan'}">Імп ${effImpLim}М${isEmgImp ? ' 🚨' : ''}</span><span class="dc-sub mono">${interCut ? 'ОБРИВ' : isEmgImp ? fmtHoursMin(state.emergencyImportLeftH) : cyber ? 'КІБЕР' : state.autoImportEnabled ? 'АВТО' : 'ВИМК'}</span>`;
    }

    function updateEdgeEffects() {
      const fx = document.getElementById('edge-fx');
      if (state.freq < 49.10 || state.freq > 51.00 || state.blackoutRealLeft > 0 || state.trust < 5) fx.className = 'fx-alarm';
      else if (hasEmergency('cyberattack')) fx.className = 'fx-cyber';
      else if (state.temp < -5 && state.feeders.some(f => f.freezeH > 1.0)) fx.className = 'fx-frost';
      else fx.className = '';
    }

    function updateNavDot() {
      const warn = state.tes.health < 30 || state.aesBlocks.some(b => b.built && b.campaignLeftH <= 24);
      document.getElementById('nav-stations-dot').classList.toggle('hidden', !warn);
    }

    // TAB 2: STATIONS
    function renderStationsTab() {
      const box = document.getElementById('view-stations');
      if (!box) return;
      const blockMW = getAesBlockMW();
      const bsReady = state.freq >= 49.50 && state.freq <= 50.50 && getBlackStartReserveMW() >= 4.0;
      const curPct = Math.round(state.solarCurtailment * 100);

      box.innerHTML = `
        <div class="sec-title">1. Атомна генерація (АЕС • ${blockMW} МВт/блок)</div>
        <div class="card flex-col gap-2">
          <div style="font-size:9.5px; color:var(--cyan);">Торкніться зліва (−) або справа (+) плитки: <b>0% ↔ 50% ↔ 100%</b></div>
          ${state.aesBlocks.map(b => renderAesTileHTML(b, blockMW, bsReady)).join('')}
        </div>

        <div class="sec-title">2. Маневрові станції (крок ±20%) та ГАЕС</div>
        <div class="card flex-col gap-2">
          ${renderTesTileHTML()}
          ${renderGesTileHTML()}

          <div style="border-top:1px solid var(--border); padding-top:6px;" class="flex justify-between items-center">
            <div>
              <div style="font-size:11px; font-weight:800;">☀️ СЕС (Сонячні парки) <span class="mono text-green">${state.solarMW.toFixed(1)} / ${state.solarMaxMW} МВт</span></div>
              <div style="font-size:9px; color:var(--muted);">Обмеження диспетчера: ${curPct}% (компенсація ₴1.8т/МВт·г)</div>
            </div>
            <button class="action-btn ${curPct < 100 ? 'amber' : 'green'}" onclick="cycleSolarCurtail()">СЕС ${curPct}%</button>
          </div>

          <div style="border-top:1px solid var(--border); padding-top:6px;" class="flex justify-between items-center">
            <div>
              <div style="font-size:11px; font-weight:800;">💧 ГАЕС <span class="mono text-cyan">${state.gaes.built ? `${state.gaes.energyMWh.toFixed(0)}/${state.gaes.capMWh} МВт·г` : 'Не побудовано'}</span></div>
              <div style="font-size:9px; color:var(--muted);">25 МВт / 120 МВт·г • ККД 73% • Розгін 5 хв</div>
            </div>
            ${state.gaes.built ? `<button class="action-btn cyan" onclick="openSheet('diesel')">${state.gaes.mode.toUpperCase()}</button>` : `<button class="action-btn green mono" onclick="buildGaes()">₴3.20M</button>`}
          </div>
        </div>

        <div class="sec-title">3. Інвестиції та модернізація</div>
        <div class="card flex-col gap-2">
          ${[
            { k: 'gpu',         n: `🔥 +1 ГПУ (5 МВт) • є ${state.gpuCount}`,               p: '₴1.80M', done: false },
            { k: 'bess',        n: `🔋 +1 BESS (10 МВт / 20 МВт·г) • є ${state.bessCount}`, p: '₴2.20M', done: false },
            { k: 'solar',       n: `☀️ +10 МВт СЕС • є ${state.solarMaxMW} МВт`,           p: '₴2.40M', done: false },
            { k: 'diesel',      n: `⛽ +1 Дизель (2.5 МВт) • є ${state.dieselCount}`,       p: '₴400т',  done: false },
            { k: 'crew',        n: `🔧 +1 Бригада (макс 4) • є ${state.totalCrews}`,        p: '₴650т',  done: state.totalCrews >= 4 },
            { k: 'hubN',        n: `⚡ +15 МВт Вузол Північ (${state.hubs.N.limitMW} МВт)`, p: '₴1.60M', done: false },
            { k: 'hubS',        n: `⚡ +15 МВт Вузол Південь (${state.hubs.S.limitMW} МВт)`,p: '₴1.60M', done: false },
            { k: 'inter',       n: `🌐 +5 МВт Інтерконектор (макс 20 МВт • є ${Math.min(20, state.interconnectorLimitMW)} МВт)`, p: '₴1.50M', done: state.upgrades.interLevel >= 2 || state.interconnectorLimitMW >= 20 },
            { k: 'aesUpgrade',  n: '☢️ Апгрейд АЕС до 40 МВт/блок',                        p: '₴2.80M', done: state.upgrades.aesUpgrade },
            { k: 'tesTurbines', n: '🏭 Турбіни ТЕЦ-2 (+6 МВт, менший знос)',               p: '₴1.40M', done: state.upgrades.tesTurbines },
            { k: 'gesTurbines', n: '💧 Гідроагрегат ГЕС-3 (+4 МВт потужності)',            p: '₴1.30M', done: state.upgrades.gesTurbines },
            { k: 'compressor',  n: '💨 Компресорна станція (тиск газу в мороз)',            p: '₴1.10M', done: state.upgrades.compressor },
            { k: 'smartGrid',   n: '🧠 Smart Grid (пусковий струм −45%)',                  p: '₴1.20M', done: state.upgrades.smartGrid },
            { k: 'surgeRelay',  n: '🛡️ Реле захисту (локальні аварії −60%)',               p: '₴950т',  done: state.upgrades.surgeRelay },
            { k: 'nightTariff', n: '🌙 Нічний тариф (пік житла −20%)',                     p: '₴600т',  done: state.upgrades.nightTariff },
            { k: 'scadaGpv',    n: '🤖 SCADA: Авто-ГПВ за порогом дефіциту/BESS',          p: '₴450т',  done: state.upgrades.scadaGpv },
            { k: 'scadaDr',     n: '🤖 SCADA: Авто-DR щит для контрактів 💎',              p: '₴350т',  done: state.upgrades.scadaDr },
            { k: 'scadaGpu',    n: '🤖 SCADA: Авто-ГПУ на вечірній пік (17–22)',           p: '₴400т',  done: state.upgrades.scadaGpu },
            { k: 'scadaHydro',  n: '🤖 SCADA: Резерв води ГЕС 35% на вечір',               p: '₴350т',  done: state.upgrades.scadaHydro },
            { k: 'scadaRestore',n: '🤖 SCADA: Авто-повернення районів після АЧР-1',        p: '₴500т',  done: state.upgrades.scadaRestore }
          ].map(it => `
            <div class="flex justify-between items-center gap-15" style="font-size:10.5px;">
              <span>${it.n}</span>
              ${it.done ? `<span class="badge b-guar">Є</span>` : `<button class="action-btn cyan mono" onclick="buyAsset('${it.k}')">${it.p}</button>`}
            </div>
          `).join('')}
        </div>

        <div class="sec-title">4. Черги ГПВ (можна обрати кілька: Ч1+Ч3 • КРИТ захищено)</div>
        <div class="card flex-col gap-15">
          ${state.feeders.map(f => {
            const qs = getFeederQueues(f);
            return `
            <div class="flex justify-between items-center gap-1" style="font-size:10.5px;">
              <span>${f.name}${f.phase > 1 ? ` (${toRoman(f.phase)})` : ''} <span class="mono text-muted">(${f.hub === 'N' ? 'Пн' : 'Пд'} • ${f.constructing ? `буд. ~${(f.buildEstMW || f.baseMW).toFixed(1)}М` : `${f.baseMW}М`})</span></span>
              <div class="flex items-center gap-1">
                ${[1, 2, 3, 0].map(q => {
                  const active = q === 0 ? qs.length === 0 : qs.includes(q);
                  return `<button class="action-btn ${active ? (q === 0 ? 'amber' : 'cyan') : ''}" style="padding:3px 6px; font-size:9px; ${active ? 'font-weight:800;' : 'opacity:0.58;'}" onclick="setFeederQueue('${f.id}', ${q})">${q === 0 ? 'КРИТ' : 'Ч' + q}</button>`;
                }).join('')}
              </div>
            </div>
          `;
          }).join('')}
        </div>
      `;
    }

    // TAB 3: REPORT
    function renderReportTab() {
      const box = document.getElementById('view-report');
      if (!box) return;
      const ft = state.finToday, fa = state.finTotal;
      const netT = ft.revTariff + ft.revExport + ft.revFees - ft.costBase - ft.costFuel - ft.costImport - ft.costOpex - ft.costCurtail - ft.costDR - ft.fines;
      const netA = fa.revTariff + fa.revExport + fa.revFees - fa.costBase - fa.costFuel - fa.costImport - fa.costOpex - fa.costCurtail - fa.costDR - fa.fines;
      const adapt = Math.round(state.adaptationPct);
      const nonPay = Math.round(getNonPaymentRate() * 100);

      box.innerHTML = `
        ${state.lastDayDigest ? `
          <div class="sec-title">Діагностика минулої доби (День ${state.lastDayDigest.day})</div>
          <div class="card flex-col gap-1" style="font-size:10.5px; border-color:rgba(6,182,212,0.4);">
            <div class="flex justify-between"><b>Чистий підсумок</b><span class="mono ${state.lastDayDigest.net >= 0 ? 'text-green' : 'text-red'}">${state.lastDayDigest.net >= 0 ? '+' : ''}${fmtMoney(state.lastDayDigest.net)}</span></div>
            <div style="font-size:10px; color:#cbd5e1;">💡 ${state.lastDayDigest.tip}</div>
          </div>
        ` : ''}
        <div class="sec-title">Погодинні ціни біржі (Імпорт / Експорт)</div>
        <div class="card" style="padding:8px;">
          <canvas id="price-canvas" style="width:100%; height:105px; display:block;"></canvas>
        </div>

        <div class="sec-title">Фінанси (Сьогодні / Усього)</div>
        <div class="card flex-col gap-15" style="font-size:10.5px;">
          <div class="flex justify-between"><span class="text-muted">Тарифи міста ${nonPay > 0 ? `(-${nonPay}% неплат.)` : ''}</span><span class="mono text-green">+${fmtMoney(ft.revTariff)} / +${fmtMoney(fa.revTariff)}</span></div>
          <div class="flex justify-between"><span class="text-muted">Експорт (${state.exportedMWhTotal.toFixed(0)} МВт·г)</span><span class="mono text-cyan">+${fmtMoney(ft.revExport)} / +${fmtMoney(fa.revExport)}</span></div>
          <div class="flex justify-between"><span class="text-muted">Внески за приєднання</span><span class="mono text-green">+${fmtMoney(ft.revFees)} / +${fmtMoney(fa.revFees)}</span></div>
          <div class="flex justify-between"><span class="text-muted">Базова генерація (АЕС/ТЕЦ/ГЕС)</span><span class="mono text-amber">-${fmtMoney(ft.costBase)} / -${fmtMoney(fa.costBase)}</span></div>
          <div class="flex justify-between"><span class="text-muted">Паливо (ГПУ, Дизель, BESS)</span><span class="mono text-amber">-${fmtMoney(ft.costFuel)} / -${fmtMoney(fa.costFuel)}</span></div>
          <div class="flex justify-between"><span class="text-muted">Імпорт з біржі</span><span class="mono text-red">-${fmtMoney(ft.costImport)} / -${fmtMoney(fa.costImport)}</span></div>
          <div class="flex justify-between"><span class="text-muted">Фікс. OPEX (${fmtMoney(getFixedOpexPerHour())}/г)</span><span class="mono text-amber">-${fmtMoney(ft.costOpex)} / -${fmtMoney(fa.costOpex)}</span></div>
          <div class="flex justify-between"><span class="text-muted">Обмеження СЕС + DR</span><span class="mono text-amber">-${fmtMoney(ft.costCurtail + ft.costDR)} / -${fmtMoney(fa.costCurtail + fa.costDR)}</span></div>
          <div class="flex justify-between"><span class="text-muted">Ремонти та штрафи</span><span class="mono text-red">-${fmtMoney(ft.fines)} / -${fmtMoney(fa.fines)}</span></div>
          <div class="flex justify-between" style="border-top:1px solid var(--border); padding-top:6px; font-weight:800;">
            <span>Чистий результат</span>
            <span class="mono ${netT >= 0 ? 'text-green' : 'text-red'}">${netT >= 0 ? '+' : ''}${fmtMoney(netT)} / ${netA >= 0 ? '+' : ''}${fmtMoney(netA)}</span>
          </div>
        </div>

        <div class="sec-title">Статистика диспетчера (${state.cfg.name})</div>
        <div class="card flex-col gap-15" style="font-size:10.5px;">
          <div class="flex justify-between"><span class="text-muted">Сезон / Погода</span><span class="mono">${SEASONS[state.seasonIdx].name} • ${WEATHERS[state.weatherIdx].name}</span></div>
          <div class="flex justify-between"><span class="text-muted">Рівень ескалації</span><span class="mono text-amber">Рівень ${getEscalationLevel()} / 3</span></div>
          <div class="flex justify-between"><span class="text-muted">Пережито / Активних НС</span><span class="mono text-cyan">${state.survivedEmergencies} / ${state.emergencies.length}</span></div>
          <div class="flex justify-between"><span class="text-muted">АЧР-1 / Системних розвалів</span><span class="mono ${state.blackoutCount ? 'text-red' : 'text-amber'}">${state.achr1Count} / ${state.blackoutCount}</span></div>
          ${state.lastAchr1Log ? `<div style="font-size:9px; color:var(--amber);">Останнє АЧР-1: ${state.lastAchr1Log}</div>` : ''}
          <div class="flex justify-between"><span class="text-muted">Адаптація населення</span><span class="mono text-cyan">${adapt}% (−${Math.round(adapt * 0.25)}% довіри / +${Math.round(adapt * 0.15)}% хвиля)</span></div>
        </div>

        <div class="sec-title">Резервний сейв (перенесення прогресу)</div>
        <div class="card flex-col gap-2">
          <div class="flex gap-15">
            <button class="action-btn cyan" style="flex:1;" onclick="exportSaveCode()">📋 Скопіювати сейв</button>
            <button class="action-btn green" style="flex:1;" onclick="importSaveCode()">📥 Завантажити</button>
          </div>
          <input id="save-code-input" class="save-input" type="text" placeholder="Вставте Base64 код сейву для відновлення..." />
        </div>

        <button class="action-btn amber" style="width:100%; padding:10px;" onclick="resetGame()">🔄 Нова гра / Змінити складність</button>
      `;

      drawPriceChart();
    }

    function drawPriceChart() {
      const c = document.getElementById('price-canvas');
      if (!c) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = c.clientWidth || 340, h = c.clientHeight || 105;
      c.width = w * dpr; c.height = h * dpr;
      const g = c.getContext('2d');
      g.scale(dpr, dpr);
      g.clearRect(0, 0, w, h);

      const padL = 28, padR = 18, padT = 10, padB = 18;
      const gw = w - padL - padR, gh = h - padT - padB;
      const maxP = 17000;

      g.strokeStyle = 'rgba(148,163,184,0.16)';
      g.beginPath();
      g.moveTo(padL, padT); g.lineTo(padL, padT + gh); g.lineTo(padL + gw, padT + gh);
      g.stroke();

      const drawCurve = (mult, col) => {
        g.beginPath(); g.strokeStyle = col; g.lineWidth = 2;
        for (let hr = 0; hr < 24; hr++) {
          const p = getSpotPrice(hr, state.seasonIdx, state.temp) * mult;
          const x = padL + (hr / 23) * gw;
          const y = padT + (1 - Math.min(1, p / (maxP * 1.5))) * gh;
          if (hr === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.stroke();
      };
      drawCurve(1.5, '#06b6d4');
      drawCurve(1.0, '#10b981');

      const curX = padL + (state.hour / 24) * gw;
      g.strokeStyle = 'rgba(245,158,11,0.75)';
      g.setLineDash([3, 3]);
      g.beginPath(); g.moveTo(curX, padT); g.lineTo(curX, padT + gh); g.stroke();
      g.setLineDash([]);

      g.fillStyle = '#94a3b8'; g.font = '600 8px monospace'; g.textAlign = 'right';
      g.fillText('17т', padL - 3, padT + 6);
      g.fillText('0', padL - 3, padT + gh);
      g.textAlign = 'center';
      [0, 6, 12, 18, 23].forEach(hr => g.fillText(`${hr}:00`, padL + (hr / 23) * gw, h - 4));
    }

    // =========================================================================
    // 10. 60FPS SCADA CANVAS (INTERACTIVE MAP, OSCILLOSCOPE & SPARKLINE)
    // =========================================================================
    const mapCanvas = document.getElementById('map-canvas');
    const sparkCanvas = document.getElementById('spark-canvas');
    let ctx = mapCanvas.getContext('2d');
    let sCtx = sparkCanvas.getContext('2d');

    function resizeCanvas() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (!mapCollapsed && mapCanvas.parentElement) {
        const w = mapCanvas.clientWidth || mapCanvas.parentElement.clientWidth || 360;
        const h = mapCanvas.clientHeight || 116;
        mapCanvas.width = w * dpr; mapCanvas.height = h * dpr;
        ctx = mapCanvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      } else if (mapCollapsed && sparkCanvas.parentElement) {
        const w = sparkCanvas.clientWidth || 200;
        const h = sparkCanvas.clientHeight || 22;
        sparkCanvas.width = w * dpr; sparkCanvas.height = h * dpr;
        sCtx = sparkCanvas.getContext('2d');
        sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }

    mapCanvas.addEventListener('click', (ev) => {
      if (canvasMode !== 'map' || !state) return;
      const r = mapCanvas.getBoundingClientRect();
      const mx = ev.clientX - r.left, my = ev.clientY - r.top;

      for (let i = 0; i < hitPlants.length; i++) {
        const pNode = hitPlants[i];
        if (Math.hypot(mx - pNode.x, my - pNode.y) <= 14) {
          SoundFX.playClick(660);
          if (pNode.id === 'aes') openSheet('aes');
          else if (pNode.id === 'tes' || pNode.id === 'ges') openSheet('maneuver');
          else if (pNode.id === 'gpu') toggleGPU();
          return;
        }
      }

      for (let i = 0; i < hitHubs.length; i++) {
        const hNode = hitHubs[i];
        if (Math.hypot(mx - hNode.x, my - hNode.y) <= 15) {
          toggleHubFilter(hNode.key);
          return;
        }
      }

      for (let i = 0; i < hitNodes.length; i++) {
        const n = hitNodes[i];
        if (Math.hypot(mx - n.x, my - n.y) <= 14) {
          if (highlightedFeederId === n.id) {
            onFeederTap(n.id);
          } else {
            SoundFX.playClick(640);
            highlightedFeederId = n.id;
            if (activeFilter !== 'all') activeFilter = 'all';
            renderFeedersGrid();
            updateFilterButtons();
            const cardEl = document.getElementById(`fcard-${n.id}`);
            if (cardEl) cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
          return;
        }
      }
    });

    function drawCanvas(dtReal) {
      if (!state || activeTab !== 'pult') return;
      animPhase += dtReal * (state.speed > 0 ? 1.8 : 0.3);

      if (mapCollapsed) {
        drawSparkline();
        return;
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = mapCanvas.width / dpr, h = mapCanvas.height / dpr;
      if (w < 10 || h < 10) return;
      ctx.clearRect(0, 0, w, h);

      if (canvasMode === 'osc') drawOscilloscope(w, h);
      else drawScadaMap(w, h);
    }

    function drawScadaMap(w, h) {
      if (window.CityDiorama && typeof window.CityDiorama.draw === 'function') {
        const refs = { hitNodes: [], hitHubs: [], hitPlants: [] };
        window.CityDiorama.draw(ctx, w, h, state, animPhase, highlightedFeederId, refs);
        hitNodes = refs.hitNodes;
        hitHubs = refs.hitHubs;
        hitPlants = refs.hitPlants;
        return;
      }
      ctx.strokeStyle = 'rgba(148,163,184,0.05)';
      ctx.lineWidth = 1;
      for (let x = 20; x < w; x += 28) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = 20; y < h; y += 28) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

      const hubPos = {
        N: { x: w * 0.42, y: h * 0.32 },
        S: { x: w * 0.46, y: h * 0.70 }
      };

      // Interactive 3-Column SCADA: Generation Plant Nodes (left column)
      const baseAvailMap = getAvailableBaseBreakdown();
      const tesMaxInstalled = Math.round(getTesMaxMW());
      const pxLeft = 36;
      const plants = [
        {
          id: 'aes', label: 'АЕС', hub: 'N', x: pxLeft, y: h * 0.16,
          mw: baseAvailMap.aes,
          txt: state.aesBlocks.some(b => b.built) ? `АЕС ${Math.round(baseAvailMap.aes)}` : 'АЕС —',
          built: state.aesBlocks.some(b => b.built),
          fault: state.aesBlocks.some(b => b.built && (b.pprLeftH > 0 || b.lockoutH > 0 || b.blackStartLeftH > 0)),
          col: '#f59e0b'
        },
        {
          id: 'tes', label: 'ТЕЦ', hub: 'N', x: pxLeft, y: h * 0.39,
          mw: baseAvailMap.tes,
          txt: tesMaxInstalled > 0 ? `ТЕЦ ${Math.round(baseAvailMap.tes)}/${tesMaxInstalled}` : 'ТЕЦ —',
          built: tesMaxInstalled > 0,
          fault: state.tes.maintLeftH > 0 || state.tes.emergency || hasEmergency('tes_fire'),
          col: '#fb923c'
        },
        {
          id: 'ges', label: 'ГЕС', hub: 'S', x: pxLeft, y: h * 0.62,
          mw: baseAvailMap.ges,
          txt: `ГЕС ${Math.round(baseAvailMap.ges)}`,
          built: true,
          fault: hasEmergency('hydro_drop') || (typeof state.ges.reservoirPct === 'number' && state.ges.reservoirPct < 15),
          col: '#06b6d4'
        },
        {
          id: 'gpu', label: 'ГПУ', hub: 'S', x: pxLeft, y: h * 0.85,
          mw: state.gpuMW,
          txt: state.gpuCount > 0 ? `ГПУ ${Math.round(state.gpuMW)}` : 'ГПУ —',
          built: state.gpuCount > 0,
          fault: hasEmergency('gas_pipe'),
          col: '#a855f7'
        }
      ];
      hitPlants = plants.map(p => ({ id: p.id, x: p.x, y: p.y }));
      plants.forEach(p => {
        const hp = hubPos[p.hub];
        const active = p.built && p.mw > 0.2 && state.blackoutRealLeft === 0;
        const lineCol = p.fault ? 'rgba(239,68,68,0.78)' : active ? p.col : 'rgba(100,116,139,0.28)';
        ctx.strokeStyle = lineCol;
        ctx.lineWidth = p.fault ? 2.2 : active ? 1.8 : 1;
        ctx.setLineDash(active ? [] : [3, 3]);
        ctx.beginPath();
        ctx.moveTo(p.x + 24, p.y);
        ctx.lineTo(hp.x, hp.y);
        ctx.stroke();
        ctx.setLineDash([]);

        if (active && !p.fault) {
          const t = (animPhase * 0.72 + p.y * 0.01) % 1;
          const lx = (p.x + 24) + (hp.x - (p.x + 24)) * t;
          const ly = p.y + (hp.y - p.y) * t;
          ctx.fillStyle = '#fef08a';
          ctx.beginPath(); ctx.arc(lx, ly, 2.0, 0, Math.PI * 2); ctx.fill();
        }

        // Fault pulse ring & rising smoke dot
        if (p.fault) {
          const pulseR = 14 + Math.sin(animPhase * 5) * 4;
          ctx.strokeStyle = 'rgba(239,68,68,0.55)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(p.x - 24 - (pulseR - 12), p.y - 9 - (pulseR - 12) * 0.5, 48 + (pulseR - 12) * 2, 18 + (pulseR - 12), 7);
          else ctx.rect(p.x - 25, p.y - 10, 50, 20);
          ctx.stroke();
          const smY = p.y - 10 - ((animPhase * 8) % 10);
          ctx.fillStyle = `rgba(148,163,184,${Math.max(0, 0.7 - ((animPhase * 8) % 10) / 14)})`;
          ctx.beginPath(); ctx.arc(p.x - 10, smY, 2.6, 0, Math.PI * 2); ctx.fill();
        }

        // Plant pill badge
        ctx.fillStyle = p.fault ? 'rgba(127,29,29,0.95)' : active ? 'rgba(15,23,42,0.94)' : 'rgba(15,23,42,0.70)';
        ctx.strokeStyle = p.fault ? '#ef4444' : active ? p.col : 'rgba(148,163,184,0.32)';
        ctx.lineWidth = p.fault ? 1.7 : 1.2;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(p.x - 28, p.y - 9, 56, 18, 6);
        else ctx.rect(p.x - 28, p.y - 9, 56, 18);
        ctx.fill(); ctx.stroke();

        ctx.fillStyle = p.fault ? '#fca5a5' : active ? '#f8fafc' : '#64748b';
        ctx.font = '800 7.5px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${p.fault ? '🔥' : ''}${p.txt}`, p.x, p.y + 0.5);
      });

      const flowMW = state.blackoutRealLeft > 0 ? 0 : (state.interHubFlowMW || 0);
      const highFlow = Math.abs(flowMW) > 18;
      ctx.strokeStyle = state.blackoutRealLeft > 0 ? 'rgba(239, 68, 68, 0.35)' : highFlow ? 'rgba(245, 158, 11, 0.72)' : 'rgba(6, 182, 212, 0.52)';
      ctx.lineWidth = highFlow ? 2.8 : 2.0;
      ctx.beginPath();
      ctx.moveTo(hubPos.N.x, hubPos.N.y);
      ctx.lineTo(hubPos.S.x, hubPos.S.y);
      ctx.stroke();

      if (state.blackoutRealLeft === 0 && Math.abs(flowMW) > 0.5) {
        const dir = flowMW >= 0 ? 1 : -1;
        const t = dir > 0 ? (animPhase * 0.7) % 1 : 1 - ((animPhase * 0.7) % 1);
        const tx = hubPos.N.x + (hubPos.S.x - hubPos.N.x) * t;
        const ty = hubPos.N.y + (hubPos.S.y - hubPos.N.y) * t;
        ctx.fillStyle = highFlow ? '#fde047' : '#67e8f9';
        ctx.beginPath(); ctx.arc(tx, ty, 2.5, 0, Math.PI * 2); ctx.fill();
      }

      const flowTxt = state.blackoutRealLeft > 0
        ? 'РОЗВАЛ • 0 МВт'
        : flowMW >= 0
          ? `Пн→Пд: ${Math.abs(flowMW).toFixed(0)} МВт`
          : `Пд→Пн: ${Math.abs(flowMW).toFixed(0)} МВт`;
      const midX = (hubPos.N.x + hubPos.S.x) / 2 - 4;
      const midY = (hubPos.N.y + hubPos.S.y) / 2;
      ctx.fillStyle = 'rgba(9, 14, 24, 0.86)';
      ctx.strokeStyle = highFlow ? 'rgba(245, 158, 11, 0.55)' : 'rgba(6, 182, 212, 0.40)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(midX - 38, midY - 7, 76, 14, 5);
      else ctx.rect(midX - 38, midY - 7, 76, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = highFlow ? '#fcd34d' : '#67e8f9';
      ctx.font = '700 7.5px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(flowTxt, midX, midY + 0.5);

      const interCut = hasEmergency('interconnector_cut');
      ctx.strokeStyle = interCut ? 'rgba(239,68,68,0.65)' : state.exportMW > 0.1 ? 'rgba(16,185,129,0.75)' : state.importMW > 0.1 ? 'rgba(6,182,212,0.75)' : 'rgba(148,163,184,0.25)';
      ctx.lineWidth = 2;
      ctx.setLineDash(interCut ? [4, 4] : []);
      ctx.beginPath();
      ctx.moveTo(4, h * 0.50);
      ctx.lineTo(hubPos.N.x, hubPos.N.y);
      ctx.stroke();
      ctx.setLineDash([]);

      const offQs = getOffQueues();
      hitNodes = [];
      const labelPos = {
        hosp:  { x: -10, y: 11, align: 'center' },
        water: { x: 0,   y: -9, align: 'center' },
        titan: { x: -8,  y: -8, align: 'right' },
        res1:  { x: 0,   y: 11, align: 'center' }
      };
      state.feeders.forEach(f => {
        const hp = hubPos[f.hub];
        // Cleanly map feeder nodes into right column (w * 0.64 .. w * 0.92)
        const fx = w * (0.64 + Math.max(0, Math.min(1, f.x)) * 0.28);
        const fy = h * (0.16 + Math.max(0, Math.min(1, f.y)) * 0.68);
        hitNodes.push({ id: f.id, x: fx, y: fy });

        const isConstructing = !!f.constructing;
        const hubTripped = state.hubs[f.hub].tripLeftH > 0;
        const isOut = !isConstructing && (f.outageLeftH > 0 || hubTripped);
        const isMicro = !isConstructing && f.microOutageLeftH > 0 && !isOut;
        const isPlannedGpv = !isConstructing && !f.on && !isOut && !isMicro && f.queue > 0 && offQs.includes(f.queue) && f.manualOverride === null;
        const isOvertime = !isConstructing && f.on && !isOut && !isMicro && f.overtime && f.overtime.active && f.overtime.currentBonus > 0.02;
        const active = !isConstructing && f.on && !isOut && !isMicro;
        const col = isConstructing ? 'rgba(6,182,212,0.52)' : isOut ? '#ef4444' : isMicro ? '#f59e0b' : isPlannedGpv ? 'rgba(245,158,11,0.52)' : !active ? 'rgba(100,116,139,0.28)' : isOvertime ? '#a855f7' : f.waveMult > 1.12 ? '#f59e0b' : '#10b981';

        ctx.strokeStyle = col;
        ctx.lineWidth = active ? 1.6 : 1;
        if (isPlannedGpv || isConstructing) ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(hp.x, hp.y);
        ctx.lineTo(fx, fy);
        ctx.stroke();
        ctx.setLineDash([]);

        if (active && state.blackoutRealLeft === 0) {
          const t = (animPhase * 0.65 + f.x) % 1;
          const px = hp.x + (fx - hp.x) * t;
          const py = hp.y + (fy - hp.y) * t;
          ctx.fillStyle = isOvertime ? '#e9d5ff' : f.waveMult > 1.12 ? '#fde047' : '#6ee7b7';
          ctx.beginPath(); ctx.arc(px, py, 2.0, 0, Math.PI * 2); ctx.fill();
        }

        ctx.fillStyle = isOut ? '#ef4444' : isMicro ? '#f59e0b' : isPlannedGpv ? '#451a03' : active ? col : '#1e293b';
        ctx.strokeStyle = highlightedFeederId === f.id ? '#38bdf8' : f.baseCrit ? '#fcd34d' : isPlannedGpv ? '#f59e0b' : f.contract ? '#c084fc' : 'rgba(255,255,255,0.42)';
        ctx.lineWidth = highlightedFeederId === f.id ? 2.2 : 1.2;
        ctx.beginPath(); ctx.arc(fx, fy, f.baseCrit ? 5.0 : 4.0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

        if (['hosp', 'water', 'titan', 'res1'].includes(f.id)) {
          const lp = labelPos[f.id] || { x: 0, y: 10, align: 'center' };
          ctx.fillStyle = highlightedFeederId === f.id ? '#67e8f9' : isPlannedGpv ? '#fcd34d' : 'rgba(226, 232, 240, 0.85)';
          ctx.font = '700 7px sans-serif';
          ctx.textAlign = lp.align;
          const lblTxt = `${f.name.split(' ')[0]} ${active ? f.actualMW.toFixed(0) + 'М' : isPlannedGpv ? 'ГПВ' : 'ВИМК'}`;
          ctx.fillText(lblTxt, fx + lp.x, fy + lp.y);
        }

        if (!active && f.type === 'res') {
          ctx.fillStyle = `rgba(251,191,36,${0.4 + 0.4 * Math.sin(animPhase * 3 + f.x * 10)})`;
          ctx.beginPath(); ctx.arc(fx + 5, fy - 4, 1.6, 0, Math.PI * 2); ctx.fill();
        }
      });

      hitHubs = [];
      ['N', 'S'].forEach(k => {
        const hp = hubPos[k];
        hitHubs.push({ key: k, x: hp.x, y: hp.y });
        const hObj = state.hubs[k];
        const ratio = Math.min(1.15, hObj.loadMW / Math.max(1, getEffectiveHubLimit(k)));

        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(hp.x, hp.y, 11.5, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = hObj.tripLeftH > 0 ? '#ef4444' : ratio >= 0.90 ? '#ef4444' : ratio >= 0.80 ? '#f59e0b' : (k === 'N' ? '#06b6d4' : '#a855f7');
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(hp.x, hp.y, 11.5, -Math.PI / 2, -Math.PI / 2 + Math.min(1, ratio) * Math.PI * 2);
        ctx.stroke();

        if (ratio >= 0.85 || hObj.tripLeftH > 0) {
          const pulseR = 13 + 3.5 * Math.sin(animPhase * 4);
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(hp.x, hp.y, pulseR, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = hObj.tripLeftH > 0 ? '#ef4444' : ratio >= 0.9 ? '#f59e0b' : (k === 'N' ? '#06b6d4' : '#a855f7');
        ctx.beginPath(); ctx.arc(hp.x, hp.y, 7.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#061018'; ctx.font = '800 8px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(k === 'N' ? 'Пн' : 'Пд', hp.x, hp.y + 0.5);
      });
    }

    function drawOscilloscope(w, h) {
      const cyber = hasEmergency('cyberattack');
      const padL = 28, padR = 8, padT = 10, padB = 26;
      const gw = w - padL - padR, gh = h - padT - padB;
      const minF = 47.0, maxF = 52.0;
      const yOf = f => padT + (1 - Math.max(0, Math.min(1, (f - minF) / (maxF - minF)))) * gh;
      const y515 = yOf(51.5), y50 = yOf(50.0), y491 = yOf(49.1), y475 = yOf(47.5);

      ctx.fillStyle = 'rgba(239,68,68,0.16)';
      ctx.fillRect(padL, padT, gw, y515 - padT);
      ctx.fillRect(padL, y475, gw, padT + gh - y475);

      ctx.strokeStyle = 'rgba(239,68,68,0.5)'; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(padL, y515); ctx.lineTo(padL + gw, y515); ctx.moveTo(padL, y475); ctx.lineTo(padL + gw, y475); ctx.stroke();
      ctx.strokeStyle = 'rgba(245,158,11,0.55)';
      ctx.beginPath(); ctx.moveTo(padL, y491); ctx.lineTo(padL + gw, y491); ctx.stroke();
      ctx.strokeStyle = 'rgba(16,185,129,0.35)';
      ctx.beginPath(); ctx.moveTo(padL, y50); ctx.lineTo(padL + gw, y50); ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#94a3b8'; ctx.font = '600 7.5px monospace'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText('51.5', padL - 3, y515);
      ctx.fillText('50.0', padL - 3, y50);
      ctx.fillStyle = '#f59e0b'; ctx.fillText('49.1', padL - 3, y491);
      ctx.fillStyle = '#ef4444'; ctx.fillText('47.5', padL - 3, y475);

      const arr = state.history.freq;
      ctx.beginPath();
      ctx.strokeStyle = cyber ? '#ef4444' : '#10b981';
      ctx.lineWidth = 2;
      arr.forEach((v, i) => {
        const x = padL + (i / (arr.length - 1)) * gw;
        const j = cyber ? (Math.random() - 0.5) * 10 : 0;
        const y = yOf(v) + j;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    function drawForecast24h() {
      const c = document.getElementById('forecast-24h-canvas');
      if (!c || !state) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = c.clientWidth || 220, h = c.clientHeight || 24;
      if (w < 20 || h < 8) return;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      const g = c.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);

      const loadArr = [];
      const solArr = [];
      let peakHr = 19, peakVal = -1;
      for (let hr = 0; hr < 24; hr++) {
        const sp = getSpotPrice(hr, state.seasonIdx, state.temp) / 10000;
        const loadEst = 0.45 + Math.min(0.55, sp * 0.35) + ((hr >= 17 && hr < 22) ? 0.12 : 0) + ((hr >= 7 && hr < 10) ? 0.06 : 0);
        const solEst = Math.min(1, getRawSolarOutput(hr, Math.max(1, state.solarMaxMW), state.seasonIdx, state.weatherIdx) / Math.max(1, state.solarMaxMW * 1.1));
        loadArr.push(loadEst);
        solArr.push(solEst);
        if (loadEst > peakVal) { peakVal = loadEst; peakHr = hr; }
      }

      const maxV = Math.max(1.1, ...loadArr);
      const pad = 2;
      const drawLine = (arr, col, fillCol) => {
        g.beginPath();
        arr.forEach((v, i) => {
          const x = (i / 23) * w;
          const y = h - pad - (v / maxV) * (h - pad * 2);
          if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
        });
        g.strokeStyle = col;
        g.lineWidth = 1.6;
        g.stroke();
        if (fillCol) {
          g.lineTo(w, h); g.lineTo(0, h); g.closePath();
          g.fillStyle = fillCol;
          g.fill();
        }
      };
      drawLine(solArr, 'rgba(245,158,11,0.85)', 'rgba(245,158,11,0.12)');
      drawLine(loadArr, '#38bdf8', 'rgba(56,189,248,0.10)');

      const cx = (state.hour / 24) * w;
      g.strokeStyle = '#ef4444';
      g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, h); g.stroke();

      const lbl = document.getElementById('forecast-24h-peak');
      if (lbl) lbl.textContent = `Пік ~${String(peakHr).padStart(2, '0')}:00`;
    }

    function drawSparkline() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = sparkCanvas.width / dpr, h = sparkCanvas.height / dpr;
      if (w < 10 || h < 6) return;
      sCtx.clearRect(0, 0, w, h);
      const arr = state.history.freq;
      sCtx.strokeStyle = 'rgba(16,185,129,0.28)';
      sCtx.beginPath(); sCtx.moveTo(0, h * 0.5); sCtx.lineTo(w, h * 0.5); sCtx.stroke();

      sCtx.beginPath();
      sCtx.strokeStyle = state.freq < 49.1 ? '#ef4444' : state.freq < 49.5 ? '#f59e0b' : '#10b981';
      sCtx.lineWidth = 1.6;
      arr.forEach((v, i) => {
        const x = (i / (arr.length - 1)) * w;
        const y = (1 - Math.max(0, Math.min(1, (v - 47.5) / 4.0))) * h;
        if (i === 0) sCtx.moveTo(x, y); else sCtx.lineTo(x, y);
      });
      sCtx.stroke();
    }

    // =========================================================================
    // 11. MAIN LOOP & INIT
    // =========================================================================
    function loop(ts) {
      if (!lastFrameTime) lastFrameTime = ts;
      const dtReal = Math.min(0.1, (ts - lastFrameTime) / 1000);
      lastFrameTime = ts;

      try {
        stepSimulation(dtReal);
        // Battery-saving canvas throttle on pause (~10 FPS when paused, 60 FPS when playing)
        if (!state || state.speed > 0) {
          drawCanvas(dtReal);
        } else {
          pausedDrawAccum += dtReal;
          if (pausedDrawAccum >= 0.1) {
            drawCanvas(pausedDrawAccum);
            pausedDrawAccum = 0;
          }
        }
        if (state) {
          SoundFX.updateHum(state.freq, state.started && !state.ended && state.speed > 0 && state.blackoutRealLeft <= 0);
        }

        if (state && state.started && !state.ended && state.speed > 0) {
          autoSaveAccum += dtReal;
          if (autoSaveAccum >= 10.0) {
            autoSaveAccum = 0;
            saveGame(true);
          }
        }

        uiAccum += dtReal;
        stationsAccum += dtReal;
        if (uiAccum >= 0.25) {
          uiAccum = 0;
          updateHeroHUD();
          updateStickyTelemetry();
          updateEmergencyBanner();
          updateSubstationBars();
          updateRiskAndMiniLog();
          updateFilterButtons();
          renderFeedersGrid();
          updateDock();
          updateEdgeEffects();
          updateNavDot();
          updateOnboardPill();
          if (activeTab === 'pult') drawForecast24h();
          if (activeSheet) renderSheetContent();
        }
        if (stationsAccum >= 1.2) {
          stationsAccum = 0;
          // Skip destructive innerHTML re-render while user is actively pressing a button
          if (!isPointerDown) {
            if (activeTab === 'stations') renderStationsTab();
            else if (activeTab === 'report') renderReportTab();
          }
        }
      } catch (err) {
        showCrashBanner(err && err.message ? err.message : err);
      }

      requestAnimationFrame(loop);
    }

    // Horizontal Swipe Navigation between Пульт <-> Станції <-> Звіт (v2.8.1)
    (function setupTabSwipe() {
      const TABS = ['pult', 'stations', 'report'];
      let sx = 0, sy = 0, st = 0, tracking = false;
      const appEl = document.getElementById('app');
      if (!appEl) return;

      appEl.addEventListener('touchstart', (e) => {
        if (!state || !state.started || state.ended || activeSheet) return;
        const startModal = document.getElementById('modal-start');
        const eventModal = document.getElementById('modal-event');
        if ((startModal && !startModal.classList.contains('hidden')) || (eventModal && !eventModal.classList.contains('hidden'))) return;
        if (e.touches.length !== 1) return;
        const t = e.target;
        if (t && (t.closest('#map-toolbar') || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
        sx = e.touches[0].clientX;
        sy = e.touches[0].clientY;
        st = Date.now();
        tracking = true;
      }, { passive: true });

      appEl.addEventListener('touchend', (e) => {
        if (!tracking || !e.changedTouches || !e.changedTouches.length) return;
        tracking = false;
        const dx = e.changedTouches[0].clientX - sx;
        const dy = e.changedTouches[0].clientY - sy;
        const dt = Date.now() - st;
        if (dt > 650 || Math.abs(dx) < 58 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
        const idx = TABS.indexOf(activeTab);
        if (idx < 0) return;
        const nextIdx = dx < 0 ? idx + 1 : idx - 1;
        if (nextIdx >= 0 && nextIdx < TABS.length) {
          SoundFX.vibrate(10);
          switchTab(TABS[nextIdx]);
        }
      }, { passive: true });

      appEl.addEventListener('touchcancel', () => { tracking = false; }, { passive: true });
    })();

    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('keydown', function (e) {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!state) return;

      if (e.key === 'Escape') {
        if (activeSheet) closeSheet();
        return;
      }

      const startModal = document.getElementById('modal-start');
      const eventModal = document.getElementById('modal-event');
      const modalOpen = (startModal && !startModal.classList.contains('hidden')) || (eventModal && !eventModal.classList.contains('hidden'));
      if (!state.started || state.ended || modalOpen) return;

      const k = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        togglePause();
      } else if (e.key === '1') {
        setSpeed(0.5);
      } else if (e.key === '2') {
        setSpeed(1);
      } else if (e.key === '3') {
        setSpeed(2);
      } else if (e.key === '4') {
        setSpeed(4);
      } else if (k === 'g' || k === 'п') {
        setGpvMode((state.gpvMode + 1) % 3);
      } else if (k === 'm' || k === 'ь') {
        toggleSound();
      }
    });
    window.onload = function () {
      state = createInitialState('standard');
      refreshStartModalSave();
      resizeCanvas();
      updateAllUI();
      requestAnimationFrame(loop);
    };
