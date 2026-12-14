/* LITO — integração: duas mãos, mouse, teclado, HUD e loop principal */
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
    hudAlt: $('hud-alt'),
    hudSpeed: $('hud-speed'),
    hudVs: $('hud-vs'),
    hudBat: $('hud-bat'),
    statusChip: $('status-chip'),
    throttleFill: $('throttle-fill'),
    modeBadge: $('mode-badge'),
    cmdBadge: $('cmd-badge'),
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
    // mãos
    hands: [],
    cmd: null,
    lastHandCount: -1,
    lastAnyHand: 0,
    lastDetection: 0,
    videoTime: -1,
    landNotice: false,
    // controles (suavizados)
    ctrl: { roll: 0, pitch: 0, vertical: 0 },
    mouse: { x: 0.5, y: 0.5, inside: false, left: false, right: false },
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
    const hide = state.mode !== 'idle' || state.keys.size > 0 || drone.y > 0.05 || state.hands.length > 0;
    if (hide === state.hintHidden) return;
    state.hintHidden = hide;
    els.stageHint.classList.toggle('is-hidden', hide);
  }

  function updateModeUi() {
    const badge = els.modeBadge;
    const kbOnly = state.mode === 'idle' && state.keys.size > 0;
    badge.dataset.mode = kbOnly ? 'keyboard' : state.mode;

    if (state.mode === 'camera') {
      const n = state.hands.length;
      badge.textContent = n >= 2
        ? 'Câmera · duas mãos'
        : n === 1
          ? 'Câmera · uma mão'
          : 'Câmera · procurando mãos';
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

    state.hudSig = '';
    updateHud();
  }

  /* ------------------------------------------------------------------ */
  /* câmera + mãos                                                       */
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
      state.hands = [];
      state.cmd = null;
      state.lastHandCount = -1;
      state.lastAnyHand = performance.now();
      state.videoTime = -1;
      state.landNotice = false;

      els.camPlaceholderText.textContent = 'Mostre as duas mãos para a câmera';
      els.camNote.textContent = 'Aponte as duas mãos para a câmera. A imagem é processada no seu navegador — nada é enviado para servidores.';
      toast('Câmera ligada! Duas mãos abertas = frente · fechadas = trás · com indicador e polegar dobrados, suba/desça movendo uma mão acima da outra.', 6200);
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
    state.hands = [];
    state.cmd = null;
    state.lastHandCount = -1;
    state.landNotice = false;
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
      state.mouse.left = false;
      state.mouse.right = false;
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

    if (cw <= 0 || ch <= 0) return;

    const pw = Math.round(cw * dpr);
    const ph = Math.round(ch * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (video.readyState >= 2 && video.videoWidth > 0 && video.currentTime !== state.videoTime) {
      state.videoTime = video.currentTime;
      const res = LitoHands.detect(video, now);
      const hands = LitoHands.readHands(res, video.videoWidth / video.videoHeight);

      if (hands.length) {
        state.lastAnyHand = now;
        state.landNotice = false;
      }
      state.hands = hands;
      state.cmd = LitoHands.interpret(hands);

      if (hands.length !== state.lastHandCount) {
        state.lastHandCount = hands.length;
        updateModeUi();
      }
    }

    LitoHands.drawOverlay(ctx, cw, ch, state.hands, state.cmd);
  }

  /* ------------------------------------------------------------------ */
  /* controles                                                           */
  /* ------------------------------------------------------------------ */
  function computeControl(dt) {
    let roll = 0;
    let pitch = 0;
    let vertical = 0;

    if (state.mode === 'camera') {
      const cmd = state.cmd;
      if (cmd && cmd.ready) {
        roll = cmd.roll;
        pitch = cmd.pitch;
        vertical = cmd.vertical;
      }
      // sem um gesto válido: paira no lugar
    } else if (state.mode === 'mouse') {
      if (state.mouse.inside) {
        roll = dead(clamp((state.mouse.x - 0.5) * 2 * 1.9, -1, 1), 0.08);
        vertical = dead(clamp((0.5 - state.mouse.y) * 2.4, -1, 1), 0.1);
      }
      pitch = (state.mouse.left ? 1 : 0) - (state.mouse.right ? 1 : 0);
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
      vertical = kUp ? 1 : kDown ? -1 : 0;
    }

    state.ctrl.roll = lerp(state.ctrl.roll, roll, ease(dt, 10));
    state.ctrl.pitch = lerp(state.ctrl.pitch, pitch, ease(dt, 10));
    state.ctrl.vertical = lerp(state.ctrl.vertical, vertical, ease(dt, 8));
  }

  /* ------------------------------------------------------------------ */
  /* HUD                                                                 */
  /* ------------------------------------------------------------------ */
  function fmt(v, digits) {
    return v.toFixed(digits).replace('.', ',');
  }

  function updateCmdBadge() {
    const badge = els.cmdBadge;

    if (state.mode === 'camera') {
      badge.hidden = false;
      const cmd = state.cmd;
      if (!cmd) {
        badge.textContent = 'AGUARDANDO MÃOS';
        badge.dataset.command = 'hover';
        badge.dataset.ready = '0';
        return;
      }
      const pct = cmd.ready && cmd.intensity > 0.02 ? ' · ' + Math.round(cmd.intensity * 100) + '%' : '';
      badge.textContent = cmd.arrow + ' ' + cmd.label + pct;
      badge.dataset.command = cmd.command;
      badge.dataset.ready = cmd.ready ? '1' : '0';
    } else if (state.mode === 'mouse') {
      badge.hidden = false;
      badge.textContent = 'MOUSE · botão esq. = frente · botão dir. = trás';
      badge.dataset.command = 'hover';
      badge.dataset.ready = '1';
    } else {
      badge.hidden = true;
    }
  }

  function updateHud() {
    updateCmdBadge();

    const sig = [
      drone.altitudeMeters.toFixed(1),
      Math.round(drone.speedKmh),
      drone.verticalMps.toFixed(1),
      Math.round(drone.battery),
      state.mode,
      state.hands.length,
      state.cmd ? state.cmd.command + ':' + state.cmd.intensity.toFixed(2) : '-'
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

    computeControl(dt);

    // pouso automático de segurança quando as mãos somem
    let landing = false;
    if (state.mode === 'camera' && state.hands.length === 0) {
      landing = now - state.lastAnyHand > 1200;
      if (landing && !state.landNotice && drone.y > 0.2) {
        state.landNotice = true;
        toast('Mãos fora de vista — pousando por segurança.', 2600);
      }
    }

    drone.landing = landing;
    drone.setInput(state.ctrl.roll, state.ctrl.pitch, state.ctrl.vertical);
    drone.update(dt);
    drone.render();
    syncHint();

    audio.update(drone.throttle, drone.vy, drone.y > 0.5);

    els.throttleFill.style.height = (clamp(0.5 + 0.5 * state.ctrl.vertical, 0, 1) * 100).toFixed(1) + '%';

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
      toast('Modo mouse: eixo X = esquerda/direita · eixo Y = sobe/desce · botão esquerdo = frente · botão direito = trás.', 5200);
    }
  });

  els.btnReset.addEventListener('click', function () {
    drone.reset();
    state.ctrl.roll = 0;
    state.ctrl.pitch = 0;
    state.ctrl.vertical = 0;
    state.lowBatWarned = false;
    state.landNotice = false;
    state.hudSig = '';
    toast('Voo reiniciado — drone de volta ao ponto de decolagem.', 2200);
  });

  els.btnSound.addEventListener('click', function () {
    audio.setEnabled(!audio.enabled);
    els.btnSound.setAttribute('aria-pressed', String(audio.enabled));
    els.btnSound.textContent = audio.enabled ? 'Som: ligado' : 'Som: desligado';
    if (audio.enabled) audio.resume();
  });

  // mouse / toque sobre a cena
  function pointerPos(e) {
    const r = els.stage.getBoundingClientRect();
    state.mouse.x = clamp((e.clientX - r.left) / r.width, 0, 1);
    state.mouse.y = clamp((e.clientY - r.top) / r.height, 0, 1);
    state.mouse.inside = true;
    state.mouse.left = (e.buttons & 1) === 1;
    state.mouse.right = (e.buttons & 2) === 2;
  }

  els.stage.addEventListener('pointermove', pointerPos);
  els.stage.addEventListener('pointerdown', function (e) {
    audio.resume();
    pointerPos(e);
  });
  els.stage.addEventListener('pointerleave', function () {
    state.mouse.inside = false;
    state.mouse.left = false;
    state.mouse.right = false;
  });
  els.stage.addEventListener('pointercancel', function () {
    state.mouse.inside = false;
    state.mouse.left = false;
    state.mouse.right = false;
  });
  els.stage.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  window.addEventListener('pointerup', function () {
    state.mouse.left = false;
    state.mouse.right = false;
  });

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
