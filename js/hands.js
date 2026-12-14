/* LITO — leitura da mão via MediaPipe Tasks Vision (HandLandmarker) */
(function () {
  'use strict';

  const VERSION = '0.10.14';
  const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + VERSION;
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

  const CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20],
    [0, 17]
  ];

  let landmarker = null;
  let loading = null;

  function clamp(v, a, b) {
    return Math.min(b, Math.max(a, v));
  }

  async function load() {
    if (landmarker) return landmarker;
    if (loading) return loading;

    loading = (async function () {
      const vision = await import(CDN + '/vision_bundle.mjs');
      const fileset = await vision.FilesetResolver.forVisionTasks(CDN + '/wasm');

      const options = function (delegate) {
        return {
          baseOptions: { modelAssetPath: MODEL, delegate: delegate },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5
        };
      };

      try {
        landmarker = await vision.HandLandmarker.createFromOptions(fileset, options('GPU'));
      } catch (e) {
        landmarker = await vision.HandLandmarker.createFromOptions(fileset, options('CPU'));
      }
      return landmarker;
    })();

    try {
      return await loading;
    } catch (err) {
      loading = null;
      throw err;
    }
  }

  function detect(video, timestamp) {
    if (!landmarker) return null;
    try {
      return landmarker.detectForVideo(video, timestamp);
    } catch (e) {
      return null;
    }
  }

  /**
   * Converte os 21 pontos normalizados em controles de voo.
   * x/y do vídeo são normalizados (0..1, y para baixo). O vídeo é espelhado
   * para o piloto, então o eixo x é invertido aqui.
   */
  function metrics(lm, aspect) {
    const palmIds = [0, 5, 9, 13, 17];
    let px = 0;
    let py = 0;
    for (let i = 0; i < palmIds.length; i++) {
      px += lm[palmIds[i]].x;
      py += lm[palmIds[i]].y;
    }
    px /= palmIds.length;
    py /= palmIds.length;

    const d = function (a, b) {
      return Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y);
    };

    const handSize = Math.max(d(0, 9), 0.0001);
    const pinch = d(4, 8) / handSize;
    const openness = clamp((pinch - 0.18) / (1.35 - 0.18), 0, 1);

    // Vetor entre os nós dos dedos indicador e mindinho (linha dos nós),
    // já no referencial espelhado do piloto. Gira junto com a mão e serve
    // de profundidade (frente/trás). Em mãos canhotas o vetor aponta para o
    // lado oposto, então ele é normalizado para o mesmo sentido.
    let rx = -(lm[17].x - lm[5].x) * aspect;
    let ry = lm[17].y - lm[5].y;
    if (rx < 0) {
      rx = -rx;
      ry = -ry;
    }
    const angle = Math.atan2(ry, rx);
    const pitch = clamp(angle / 0.75, -1, 1);

    return {
      palm: { x: 1 - px, y: py },
      pinch: pinch,
      openness: openness,
      pitch: pitch,
      angle: angle,
      handSize: handSize
    };
  }

  function drawOverlay(ctx, width, height, lm, m, accent) {
    ctx.clearRect(0, 0, width, height);
    if (!lm) return;

    const px = function (p) { return p.x * width; };
    const py = function (p) { return p.y * height; };

    // esqueleto (desenhado espelhado para coincidir com o vídeo)
    ctx.save();
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.lineWidth = Math.max(2, width * 0.004);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(56, 208, 255, 0.75)';
    ctx.shadowColor = 'rgba(56, 208, 255, 0.55)';
    ctx.shadowBlur = 10;

    for (let i = 0; i < CONNECTIONS.length; i++) {
      const a = lm[CONNECTIONS[i][0]];
      const b = lm[CONNECTIONS[i][1]];
      ctx.beginPath();
      ctx.moveTo(px(a), py(a));
      ctx.lineTo(px(b), py(b));
      ctx.stroke();
    }

    ctx.shadowBlur = 0;
    for (let i = 0; i < lm.length; i++) {
      const big = i === 0 || i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      ctx.beginPath();
      ctx.arc(px(lm[i]), py(lm[i]), big ? width * 0.012 : width * 0.007, 0, Math.PI * 2);
      ctx.fillStyle = big ? accent : 'rgba(230, 245, 255, 0.9)';
      ctx.fill();
    }
    ctx.restore();

    if (!m) return;

    // pinça (polegar + indicador) em laranja
    const tx = (1 - lm[4].x) * width;
    const ty = lm[4].y * height;
    const ix = (1 - lm[8].x) * width;
    const iy = lm[8].y * height;
    const mx = (tx + ix) / 2;
    const my = (ty + iy) / 2;

    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 122, 26, 0.95)';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(ix, iy);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(mx, my, width * (0.014 + 0.03 * m.openness), 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 200, 74, ' + (0.35 + 0.5 * m.openness) + ')';
    ctx.stroke();

    // etiqueta do acelerador
    const label = 'ACELERADOR ' + Math.round(m.openness * 100) + '%';
    ctx.font = '600 ' + Math.max(10, Math.round(width * 0.028)) + 'px "Space Grotesk", system-ui, sans-serif';
    const tw = ctx.measureText(label).width;
    const boxW = tw + 18;
    const boxH = Math.max(20, width * 0.052);
    let bx = mx - boxW / 2;
    let by = my - boxH - width * 0.05;
    bx = clamp(bx, 4, width - boxW - 4);
    by = clamp(by, 4, height - boxH - 4);

    ctx.fillStyle = 'rgba(7, 12, 20, 0.82)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, boxW, boxH, 7);
    else ctx.rect(bx, by, boxW, boxH);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 122, 26, 0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#ffb877';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + boxW / 2, by + boxH / 2 + 0.5);
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';

    // centro da palma
    const cx = m.palm.x * width;
    const cy = m.palm.y * height;
    ctx.strokeStyle = 'rgba(230, 245, 255, 0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, width * 0.035, 0, Math.PI * 2);
    ctx.moveTo(cx - width * 0.05, cy);
    ctx.lineTo(cx + width * 0.05, cy);
    ctx.moveTo(cx, cy - width * 0.05);
    ctx.lineTo(cx, cy + width * 0.05);
    ctx.stroke();
  }

  window.LitoHands = {
    load: load,
    detect: detect,
    metrics: metrics,
    drawOverlay: drawOverlay,
    CONNECTIONS: CONNECTIONS
  };
})();
