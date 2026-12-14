/* LITO — integração: câmera/mão, mouse, teclado, HUD e loop principal */
(function () {
  'use strict';

  const clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  const lerp = function (a, b, t) { return a + (b - a) * t; };
  const ease = function (dt, rate) { return 1 - Math.exp(-dt * rate); };

  function dead(v, zone) {
    if (Math.abs(v) <= zone) return 0;
    return (v - Math.sign(v) * zone) / (1 - zone);
  }

  const $ = function (id) { return document.getElementById(id); };

  const els = {
    stage: $('stage'),
    scene: $('scene'),
    video: $('video'),
    camCanvas: $('cam-canvas'),
    camPlaceholderText: $('cam-placeholder-text'),
    camNote: $('cam-note'),
    btnCamera: $('btn-camera'),
    btnMouse: $('btn-mouse'),
    btnReset: $('btn-reset'),
    btnSound: $('btn-sound'),
    chkInvert: $('chk-invert'),
    hudAlt: $('hud-alt'),
    hudSpeed: $('hud-speed'),
    hudVs: $('hud-vs'),
    hudBat: $('hud-bat'),
    statusChip: $('status-chip'),
    throttleFill: $('throttle-fill'),
    modeBadge: $('mode-badge'),
    stageHint: $('stage-hint'),
    toast: $('toast')
  };

  const drone = new LitoDrone.Drone(els.scene);
  const audio = new LitoAudio.Synth();

  const CONTROL_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight'];

  const state = {
    mode: 'idle',            // 'idle' | 'camera' | 'mouse'
    stream: null,
    cameraBusy: false,
    // mão
    lm: null,
    metrics: null,
    handPresent: false,
    lastHandTime: 0,
    videoTime: -1,
    // controles
    ctrl: { roll: 0, pitch: 0, throttle: 0 },
    invertPitch: false,
    mouse: { x: 0.5, y: 0.5, inside: false },
    keys: new Set(),
    // diversos
    lastFrame: performance.now(),
    hudAcc: 0,
    lastStatusKey: '',
    lowBatWarned: false,
    hudSig: '',
    hintHidden: false,
    toastTimer: null
  };

  /* ------------------------------------------------------------------ */
  /* utilidades de UI                                                    */
  /* ------------------------------------------------------------------ */
  function toast(msg, ms) {
    els.toast.textContent = msg;
    els.toast.classList.add('is-visible');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      els.toast.classList.remove('is-visible');
    }, ms || 3200);
  }

  function syncHint() {
    const hide = state.mode !== 'idle' || state.keys.size > 0 || drone.y > 0.05;
    if (hide === state.hintHidden) return;
    state.hintHidden = hide;
    els.stageHint.classList.toggle('is-hidden', hide);
  }

  function updateModeUi() {
    const badge = els.modeBadge;
    const kbOnly = state.mode === 'idle' && state.keys.size > 0;
    badge.dataset.mode = kbOnly ? 'keyboard' : state.mode;

    if (state.mode === 'camera') {
      badge.textContent = state.handPresent ? 'Câmera · mão detectada' : 'Câmera · procurando mão';
    } else if (state.mode === 'mouse') {
      badge.textContent = 'Controle pelo mouse';
    } else if (kbOnly) {
      badge.textContent = 'Controle pelo teclado';
    } else {
      badge.textContent = 'Aguardando piloto';
    }

    syncHint();

    if (state.mode === 'mouse') {
      els.btnMouse.textContent = 'Sair do modo mouse';
      els.btnMouse.classList.add('primary');
    } else {
      els.btnMouse.textContent = 'Pilotar no mouse';
      els.btnMouse.classList.remove('primary');
    }

    els.btnCamera.textContent = state.mode === 'camera' ? 'Desligar câmera' : 'Ativar câmera';
    els.btnCamera.disabled = state.cameraBusy;
  }

  /* ------------------------------------------------------------------ */
  /* câmera + mão                                                        */
  /* ------------------------------------------------------------------ */
  async function startCamera() {
    if (state.cameraBusy) return;
    if (state.mode === 'camera') { stopCamera(); return; }

    state.cameraBusy = true;
    updateModeUi();
    els.camPlaceholderText.textContent = 'Carregando leitura de mãos…';
    audio.resume();

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('a câmera não está disponível neste contexto');
      }

      await LitoHands.load();

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false
      });

      state.stream = stream;
      els.video.srcObject = stream;
      await els.video.play().catch(function () {});
      if (!els.video.videoWidth) {
        await new Promise(function (resolve) {
          els.video.onloadedmetadata = resolve;
          setTimeout(resolve, 1500);
        });
      }

      document.body.classList.add('is-camera');
      state.mode = 'camera';
      state.lastHandTime = 0;
      state.handPresent = false;
      state.metrics = null;
      state.videoTime = -1;

      els.camPlaceholderText.textContent = 'Mostre a mão para a câmera';
      els.camNote.textContent = 'Aponte a mão para a câmera. A imagem é processada no seu navegador — nada é enviado para servidores.';
      toast('Câmera ligada! Mostre a mão aberta para decolar e feche a pinça para descer.', 4600);
    } catch (err) {
      console.error('[LITO] falha ao iniciar câmera:', err);
      stopStream();
      els.camPlaceholderText.textContent = 'Câmera desligada';
      const msg = err && err.message ? err.message : String(err);
      toast('Não foi possível usar a câmera (' + msg + '). Sem problemas: o modo mouse já está ativo.', 5600);
      setMouseMode(true);
    } finally {
      state.cameraBusy = false;
      updateModeUi();
    }
  }

  function stopStream() {
    if (state.stream) {
      state.stream.getTracks().forEach(function (t) { t.stop(); });
      state.stream = null;
    }
    if (els.video.srcObject) els.video.srcObject = null;
    document.body.classList.remove('is-camera');
    state.lm = null;
    state.metrics = null;
    state.handPresent = false;
    state.lastHandTime = 0;
    clearCamCanvas();
  }

  function clearCamCanvas() {
    const c = els.camCanvas;
    const ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
  }

  function stopCamera() {
    stopStream();
    if (state.mode === 'camera') state.mode = 'idle';
    els.camPlaceholderText.textContent = 'Câmera desligada';
    els.camNote.textContent = 'A imagem é processada no seu próprio navegador — nada é enviado para servidores.';
    updateModeUi();
  }

  function setMouseMode(on) {
    if (on) {
      if (state.mode === 'camera') stopStream();
      state.mode = 'mouse';
      state.mouse.inside = false;
      els.camPlaceholderText.textContent = 'Câmera desligada';
    } else if (state.mode === 'mouse') {
      state.mode = 'idle';
    }
    updateModeUi();
  }

  function updateHand(now) {
    const video = els.video;
    const canvas = els.camCanvas;
    const ctx = canvas.getContext('2d');
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (cw > 0 && ch > 0) {
      const pw = Math.round(cw * dpr);
      const ph = Math.round(ch * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const wasPresent = state.handPresent;

      if (video.readyState >= 2 && video.videoWidth > 0 && video.currentTime !== state.videoTime) {
        state.videoTime = video.currentTime;
        const res = LitoHands.detect(video, now);
        const lm = res && res.landmarks && res.landmarks[0] ? res.landmarks[0] : null;
        state.lm = lm || null;

        if (lm) {
          state.metrics = LitoHands.metrics(lm, video.videoWidth / video.videoHeight);
          state.lastHandTime = now;
          state.handPresent = true;
        } else if (now - state.lastHandTime > 420) {
          state.handPresent = false;
          state.metrics = null;
        }
      }

      if (state.handPresent !== wasPresent) updateModeUi();

      LitoHands.drawOverlay(
        ctx,
        cw,
        ch,
        state.handPresent ? state.lm : null,
        state.handPresent ? state.metrics : null,
        '#ff7a1a'
      );
    }
  }

  /* ------------------------------------------------------------------ */
  /* controles                                                           */
  /* ------------------------------------------------------------------ */
  function computeControl(dt, now) {
    let roll = 0;
    let pitch = 0;
    let throttle = 0;

    if (state.mode === 'camera') {
      if (state.handPresent && state.metrics) {
        const m = state.metrics;
        roll = dead(clamp((m.palm.x - 0.5) * 2 * 1.9, -1, 1), 0.08);
        pitch = dead(clamp((state.invertPitch ? -m.pitch : m.pitch) * 2, -1, 1), 0.08);
        throttle = m.openness;
      }
      // sem mão por mais de ~0,4 s: controles neutros → o drone desce e pousa sozinho
    } else if (state.mode === 'mouse') {
      if (state.mouse.inside) {
        roll = dead(clamp((state.mouse.x - 0.5) * 2 * 1.9, -1, 1), 0.08);
        throttle = clamp((0.94 - state.mouse.y) / 0.86, 0, 1);
      }
    }

    // teclado tem prioridade quando alguma tecla de voo está pressionada
    const k = state.keys;
    const kRoll = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const kPitch = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const kUp = k.has('Space');
    const kDown = k.has('ShiftLeft') || k.has('ShiftRight');

    if (kRoll !== 0 || kPitch !== 0 || kUp || kDown) {
      roll = kRoll;
      pitch = kPitch;
      if (kUp) throttle = 1;
      else if (kDown) throttle = 0;
    }

    state.ctrl.roll = lerp(state.ctrl.roll, roll, ease(dt, 11));
    state.ctrl.pitch = lerp(state.ctrl.pitch, pitch, ease(dt, 11));
    state.ctrl.throttle = lerp(state.ctrl.throttle, throttle, ease(dt, 8));
  }

  /* ------------------------------------------------------------------ */
  /* HUD                                                                 */
  /* ------------------------------------------------------------------ */
  function fmt(v, digits) {
    return v.toFixed(digits).replace('.', ',');
  }

  function updateHud() {
    const sig = [
      drone.altitudeMeters.toFixed(1),
      Math.round(drone.speedKmh),
      drone.verticalMps.toFixed(1),
      Math.round(drone.battery),
      state.mode,
      state.handPresent ? 1 : 0
    ].join('|');
    if (sig === state.hudSig) return;
    state.hudSig = sig;

    els.hudAlt.textContent = fmt(drone.altitudeMeters, 1);
    els.hudSpeed.textContent = String(Math.round(drone.speedKmh));
    const vs = drone.verticalMps;
    els.hudVs.textContent = (vs > 0.05 ? '+' : vs < -0.05 ? '−' : '') + fmt(Math.abs(vs), 1);
    els.hudBat.textContent = String(Math.round(drone.battery));
    els.hudBat.style.color = drone.battery < 20 ? '#ff5d6c' : '';

    const st = drone.status;
    if (st.key !== state.lastStatusKey) {
      state.lastStatusKey = st.key;
      els.statusChip.dataset.state = st.key;
      els.statusChip.textContent = st.label;
    }

    if (!state.lowBatWarned && drone.battery < 20 && drone.battery > 0) {
      state.lowBatWarned = true;
      toast('Bateria baixa! O drone vai pousar sozinho em breve.', 3800);
    }
  }

  /* ------------------------------------------------------------------ */
  /* loop principal                                                      */
  /* ------------------------------------------------------------------ */
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - state.lastFrame) / 1000));
    state.lastFrame = now;

    if (state.mode === 'camera') updateHand(now);

    computeControl(dt, now);

    drone.landing = false;
    drone.setInput(state.ctrl.roll, state.ctrl.pitch, state.ctrl.throttle);
    drone.update(dt);
    drone.render();
    syncHint();

    audio.update(drone.throttle, drone.vy, drone.y > 0.5);

    els.throttleFill.style.height = (clamp(state.ctrl.throttle, 0, 1) * 100).toFixed(1) + '%';

    state.hudAcc += dt;
    if (state.hudAcc >= 0.08) {
      state.hudAcc = 0;
      updateHud();
    }

    requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------ */
  /* eventos                                                             */
  /* ------------------------------------------------------------------ */
  els.btnCamera.addEventListener('click', function () {
    audio.resume();
    startCamera();
  });

  els.btnMouse.addEventListener('click', function () {
    audio.resume();
    if (state.mode === 'mouse') {
      setMouseMode(false);
      toast('Modo mouse desligado.', 1800);
    } else {
      setMouseMode(true);
      toast('Modo mouse: mova o cursor sobre a cena. Altura = eixo vertical · direção = eixo horizontal.', 4600);
    }
  });

  els.btnReset.addEventListener('click', function () {
    drone.reset();
    state.ctrl.roll = 0;
    state.ctrl.pitch = 0;
    state.ctrl.throttle = 0;
    state.lowBatWarned = false;
    state.hudSig = '';
    toast('Voo reiniciado — drone de volta ao ponto de decolagem.', 2200);
  });

  els.btnSound.addEventListener('click', function () {
    audio.setEnabled(!audio.enabled);
    els.btnSound.setAttribute('aria-pressed', String(audio.enabled));
    els.btnSound.textContent = audio.enabled ? 'Som: ligado' : 'Som: desligado';
    if (audio.enabled) audio.resume();
  });

  els.chkInvert.addEventListener('change', function () {
    state.invertPitch = els.chkInvert.checked;
    toast(state.invertPitch ? 'Inclinação invertida: gire a mão ao contrário para ir para frente.' : 'Inclinação no sentido padrão.', 2200);
  });

  // mouse / toque sobre a cena
  function pointerPos(e) {
    const r = els.stage.getBoundingClientRect();
    state.mouse.x = clamp((e.clientX - r.left) / r.width, 0, 1);
    state.mouse.y = clamp((e.clientY - r.top) / r.height, 0, 1);
    state.mouse.inside = true;
  }

  els.stage.addEventListener('pointermove', pointerPos);
  els.stage.addEventListener('pointerdown', function (e) {
    audio.resume();
    pointerPos(e);
  });
  els.stage.addEventListener('pointerleave', function () { state.mouse.inside = false; });
  els.stage.addEventListener('pointercancel', function () { state.mouse.inside = false; });

  // teclado
  window.addEventListener('keydown', function (e) {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;

    if (e.code === 'KeyR') {
      els.btnReset.click();
      return;
    }
    if (CONTROL_KEYS.indexOf(e.code) !== -1) {
      if (e.code === 'Space' || e.code.indexOf('Arrow') === 0) e.preventDefault();
      audio.resume();
      const wasEmpty = state.keys.size === 0;
      state.keys.add(e.code);
      if (wasEmpty && state.mode === 'idle') updateModeUi();
    }
  });

  window.addEventListener('keyup', function (e) {
    state.keys.delete(e.code);
    if (state.keys.size === 0 && state.mode === 'idle') updateModeUi();
  });

  window.addEventListener('blur', function () {
    const had = state.keys.size > 0;
    state.keys.clear();
    if (had && state.mode === 'idle') updateModeUi();
  });

  document.addEventListener('visibilitychange', function () {
    state.lastFrame = performance.now();
  });

  window.addEventListener('resize', function () {
    drone.resize();
  });

  if (window.ResizeObserver) {
    new ResizeObserver(function () { drone.resize(); }).observe(els.stage);
  }

  // primeiro gesto do usuário libera o áudio
  window.addEventListener('pointerdown', function once() {
    audio.resume();
    window.removeEventListener('pointerdown', once);
  });

  /* ------------------------------------------------------------------ */
  /* início                                                              */
  /* ------------------------------------------------------------------ */
  updateModeUi();
  updateHud();
  requestAnimationFrame(function (t) {
    state.lastFrame = t;
    requestAnimationFrame(frame);
  });
})();
