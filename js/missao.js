/* LITO — Modo Missão: sequência de alvos, cronômetro e melhor tempo.
   Módulo puro (sem DOM): carrega como script clássico no navegador
   (window.LitoMissao) e como CommonJS no Node (module.exports),
   seguindo o mesmo estilo dos demais arquivos de js/. */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'lito-missao-melhores-v1';
  var TARGET_COUNT = 5;

  // Espaço de voo da simulação (js/drone.js): x -300..300, y 0..140,
  // z -140..430. Os alvos ficam dentro dessa área, com folga.
  var DIFFICULTIES = {
    facil: {
      label: 'Fácil',
      raio: 18,
      x: [-120, 120],
      y: [35, 80],
      z: [40, 200],
      minSep: 70
    },
    medio: {
      label: 'Médio',
      raio: 14,
      x: [-180, 180],
      y: [25, 105],
      z: [30, 300],
      minSep: 80
    },
    dificil: {
      label: 'Difícil',
      raio: 10.5,
      x: [-220, 220],
      y: [20, 120],
      z: [20, 340],
      minSep: 90
    }
  };

  function normalizeDifficulty(d) {
    var key = String(d == null ? '' : d).toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (key === 'facil' || key === 'easy') return 'facil';
    if (key === 'medio' || key === 'medium') return 'medio';
    if (key === 'dificil' || key === 'hard') return 'dificil';
    return 'medio';
  }

  // Hash simples de seed (número ou texto) -> inteiro de 32 bits.
  function hashSeed(seed) {
    var s = String(seed == null ? 'padrao' : seed);
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // PRNG determinístico (mulberry32): mesma seed = mesma sequência.
  function createRng(seed) {
    var state = hashSeed(seed) || 1;
    return function () {
      state = (state + 0x6D2B79F5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function distance(a, b) {
    var dx = a.x - b.x;
    var dy = a.y - b.y;
    var dz = a.z - b.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function inRange(rng, range) {
    return range[0] + rng() * (range[1] - range[0]);
  }

  /* Gera TARGET_COUNT alvos em ordem, determinísticos por dificuldade+seed.
     Alvos consecutivos ficam a pelo menos minSep um do outro (com número
     limitado de tentativas para nunca travar). */
  function generateTargets(difficulty, seed, count) {
    var diff = DIFFICULTIES[normalizeDifficulty(difficulty)];
    var total = count == null ? TARGET_COUNT : Math.max(1, Math.floor(count) || TARGET_COUNT);
    var rng = createRng(normalizeDifficulty(difficulty) + ':' + (seed == null ? 'padrao' : seed));
    var targets = [];
    for (var i = 0; i < total; i++) {
      var best = null;
      var bestDist = -1;
      for (var tentativa = 0; tentativa < 60; tentativa++) {
        var cand = {
          x: inRange(rng, diff.x),
          y: inRange(rng, diff.y),
          z: inRange(rng, diff.z)
        };
        var minDist = Infinity;
        for (var j = 0; j < targets.length; j++) {
          minDist = Math.min(minDist, distance(cand, targets[j]));
        }
        if (minDist >= diff.minSep) { best = cand; break; }
        if (minDist > bestDist) { bestDist = minDist; best = cand; }
      }
      targets.push({
        index: i,
        id: 'alvo-' + (i + 1),
        x: best.x,
        y: best.y,
        z: best.z,
        raio: diff.raio
      });
    }
    return targets;
  }

  /* ---------- melhor tempo (localStorage com leitura segura) ---------- */

  function loadBestTimes(storage) {
    var best = { facil: null, medio: null, dificil: null };
    if (!storage || typeof storage.getItem !== 'function') return best;
    try {
      var raw = storage.getItem(STORAGE_KEY);
      if (!raw) return best;
      var parsed = JSON.parse(raw);
      ['facil', 'medio', 'dificil'].forEach(function (key) {
        var v = parsed ? Number(parsed[key]) : NaN;
        if (Number.isFinite(v) && v > 0) best[key] = v;
      });
    } catch (e) { /* armazenamento indisponível/corrompido: segue sem recorde */ }
    return best;
  }

  function loadBestTime(storage, difficulty) {
    return loadBestTimes(storage)[normalizeDifficulty(difficulty)];
  }

  // Grava só se for recorde. Retorna {bestTime, isNewBest}.
  function saveBestTime(storage, difficulty, time) {
    var key = normalizeDifficulty(difficulty);
    var t = Number(time);
    var atual = loadBestTime(storage, key);
    if (!Number.isFinite(t) || t <= 0) return { bestTime: atual, isNewBest: false };
    if (atual !== null && t >= atual) return { bestTime: atual, isNewBest: false };
    if (storage && typeof storage.setItem === 'function') {
      try {
        var all = loadBestTimes(storage);
        all[key] = t;
        storage.setItem(STORAGE_KEY, JSON.stringify(all));
        return { bestTime: t, isNewBest: true };
      } catch (e) {
        return { bestTime: t, isNewBest: true };
      }
    }
    return { bestTime: t, isNewBest: true };
  }

  /* ---------- direção até o alvo (para a seta do HUD) ---------- */

  // angleDeg: 0 = à frente (↑), positivo = à direita (horário, p/ CSS rotate).
  function directionHint(pos, target) {
    var dx = target.x - pos.x;
    var dy = target.y - pos.y;
    var dz = target.z - pos.z;
    return {
      dx: dx,
      dy: dy,
      dz: dz,
      dist: Math.sqrt(dx * dx + dy * dy + dz * dz),
      angleDeg: Math.atan2(dx, dz) * 180 / Math.PI,
      ahead: dz > 0,
      up: dy > 8,
      down: dy < -8
    };
  }

  function formatTime(seconds) {
    var t = Math.max(0, Number(seconds) || 0);
    var min = Math.floor(t / 60);
    var seg = t - min * 60;
    var segNum = seg.toFixed(1);
    if (min > 0) {
      var segStr = (seg < 10 ? '0' : '') + segNum;
      return min + ':' + segStr.replace('.', ',');
    }
    return segNum.replace('.', ',') + ' s';
  }

  /* ------------------------------------------------------------------ */
  /* Missão                                                              */
  /* status: 'waiting' (aguardando decolar) -> 'running' -> 'done'      */
  /*         'waiting'/'running' -> 'abandoned'                         */
  /* ------------------------------------------------------------------ */
  function createMission(options) {
    var opts = options || {};
    var storage = opts.storage || null;
    var difficulty = normalizeDifficulty(opts.difficulty);
    var seed = opts.seed == null ? 'padrao' : opts.seed;
    var customTargets = Array.isArray(opts.targets) && opts.targets.length
      ? opts.targets.map(function (t, i) {
          return {
            index: i,
            id: t.id || ('alvo-' + (i + 1)),
            x: Number(t.x) || 0,
            y: Number(t.y) || 0,
            z: Number(t.z) || 0,
            raio: Number(t.raio) > 0 ? Number(t.raio) : DIFFICULTIES[difficulty].raio
          };
        })
      : generateTargets(difficulty, seed);

    var mission = {
      difficulty: difficulty,
      seed: seed,
      targets: customTargets,
      status: 'waiting',
      currentIndex: 0,
      completed: 0,
      elapsed: 0,
      totalTime: null,
      splits: [],
      isNewBest: false,
      bestTime: loadBestTime(storage, difficulty)
    };

    mission.currentTarget = function () {
      return mission.currentIndex < mission.targets.length
        ? mission.targets[mission.currentIndex]
        : null;
    };
    mission.nextTarget = function () {
      return mission.currentIndex + 1 < mission.targets.length
        ? mission.targets[mission.currentIndex + 1]
        : null;
    };
    mission.progress = function () {
      return { done: mission.completed, total: mission.targets.length };
    };
    mission.snapshot = function () {
      return {
        status: mission.status,
        difficulty: mission.difficulty,
        seed: mission.seed,
        targets: mission.targets,
        currentIndex: mission.currentIndex,
        currentTarget: mission.currentTarget(),
        nextTarget: mission.nextTarget(),
        completed: mission.completed,
        total: mission.targets.length,
        elapsed: mission.elapsed,
        totalTime: mission.totalTime,
        bestTime: mission.bestTime,
        isNewBest: mission.isNewBest,
        splits: mission.splits.slice()
      };
    };

    /* Avança o cronômetro (dt em segundos, já limitado/pausado pelo loop
       principal) e verifica passagem pelo alvo ATUAL.
       opts.started: o app indica a decolagem (drone.y > 0,08, mesmo critério
       do gravador de voo). Sem opts, usa pos.y > 0,08 como sinal.
       opts.paused: congela tudo (ex.: simulação pausada). */
    mission.update = function (dt, pos, updateOpts) {
      var o = updateOpts || {};
      var ev = { passed: false, finished: false, started: false };
      if (mission.status === 'done' || mission.status === 'abandoned' || o.paused) return ev;
      if (!pos) return ev;

      var started = o.started !== undefined ? !!o.started : (Number(pos.y) || 0) > 0.08;
      if (mission.status === 'waiting') {
        if (!started) return ev;
        mission.status = 'running';
        ev.started = true;
      }

      var step = Math.max(0, Number(dt) || 0);
      mission.elapsed += step;

      var target = mission.currentTarget();
      if (!target) return ev;
      if (distance(pos, target) < target.raio) {
        ev.passed = true;
        ev.target = target;
        ev.index = target.index;
        mission.splits.push(mission.elapsed);
        mission.completed += 1;
        mission.currentIndex += 1;

        if (mission.currentIndex >= mission.targets.length) {
          mission.status = 'done';
          mission.totalTime = mission.elapsed;
          var saved = saveBestTime(storage, mission.difficulty, mission.totalTime);
          mission.bestTime = saved.bestTime;
          mission.isNewBest = saved.isNewBest;
          ev.finished = true;
          ev.totalTime = mission.totalTime;
          ev.bestTime = mission.bestTime;
          ev.isNewBest = mission.isNewBest;
        }
        ev.nextTarget = mission.nextTarget();
        ev.elapsed = mission.elapsed;
      }
      return ev;
    };

    mission.abandon = function () {
      if (mission.status === 'waiting' || mission.status === 'running') {
        mission.status = 'abandoned';
      }
      return mission.snapshot();
    };

    mission.restart = function (restartOpts) {
      var r = restartOpts || {};
      return createMission({
        storage: storage,
        difficulty: r.difficulty !== undefined ? r.difficulty : mission.difficulty,
        seed: r.seed !== undefined ? r.seed : mission.seed,
        targets: r.targets
      });
    };

    return mission;
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    TARGET_COUNT: TARGET_COUNT,
    DIFFICULTIES: DIFFICULTIES,
    normalizeDifficulty: normalizeDifficulty,
    hashSeed: hashSeed,
    createRng: createRng,
    distance: distance,
    generateTargets: generateTargets,
    loadBestTimes: loadBestTimes,
    loadBestTime: loadBestTime,
    saveBestTime: saveBestTime,
    directionHint: directionHint,
    formatTime: formatTime,
    createMission: createMission
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.LitoMissao = api;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null));
