// Testes do Modo Missão: node --test tests/missao.test.mjs (ou: node --test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import missao from '../js/missao.js';

const {
  DIFFICULTIES, TARGET_COUNT, generateTargets, createMission,
  loadBestTime, saveBestTime, directionHint, formatTime, normalizeDifficulty
} = missao;

function fakeStorage(initial) {
  const map = new Map(Object.entries(initial || {}));
  return {
    map,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); }
  };
}

test('determinismo: mesma seed+dificuldade gera a mesma sequência', () => {
  const a = generateTargets('medio', 42);
  const b = generateTargets('medio', 42);
  assert.deepEqual(a, b);
});

test('seed/dificuldade diferentes geram sequências diferentes', () => {
  assert.notDeepEqual(generateTargets('medio', 42), generateTargets('medio', 43));
  assert.notDeepEqual(generateTargets('facil', 42), generateTargets('dificil', 42));
});

test('sequência: 5 alvos ordenados, dentro da área da dificuldade, com raio certo', () => {
  for (const key of ['facil', 'medio', 'dificil']) {
    const diff = DIFFICULTIES[key];
    const targets = generateTargets(key, 'seed-x');
    assert.equal(targets.length, TARGET_COUNT);
    targets.forEach((t, i) => {
      assert.equal(t.index, i);
      assert.equal(t.raio, diff.raio);
      assert.ok(t.x >= diff.x[0] && t.x <= diff.x[1], `${key} x fora: ${t.x}`);
      assert.ok(t.y >= diff.y[0] && t.y <= diff.y[1], `${key} y fora: ${t.y}`);
      assert.ok(t.z >= diff.z[0] && t.z <= diff.z[1], `${key} z fora: ${t.z}`);
    });
  }
});

test('alvos consecutivos respeitam a separação mínima da dificuldade', () => {
  for (const key of ['facil', 'medio', 'dificil']) {
    const targets = generateTargets(key, 7);
    for (let i = 1; i < targets.length; i++) {
      assert.ok(missao.distance(targets[i - 1], targets[i]) >= DIFFICULTIES[key].minSep - 1e-9,
        `${key} alvo ${i} perto demais`);
    }
  }
});

test('normalização de dificuldade aceita acento/caixa e cai p/ médio no inválido', () => {
  assert.equal(normalizeDifficulty('Fácil'), 'facil');
  assert.equal(normalizeDifficulty('DIFÍCIL'), 'dificil');
  assert.equal(normalizeDifficulty('???'), 'medio');
  assert.equal(normalizeDifficulty(undefined), 'medio');
});

test('passagem só vale no alvo atual (estar no próximo não conta)', () => {
  const targets = [
    { x: 0, y: 50, z: 100, raio: 10 },
    { x: 50, y: 50, z: 150, raio: 10 }
  ];
  const m = createMission({ targets });
  // sobre o 2º alvo, mas o atual é o 1º: nada acontece
  let ev = m.update(0.5, { x: 50, y: 50, z: 150 }, { started: true });
  assert.equal(ev.passed, false);
  assert.equal(m.completed, 0);
  assert.equal(m.currentTarget().index, 0);
  // sobre o 1º: avança
  ev = m.update(0.5, targets[0], { started: true });
  assert.equal(ev.passed, true);
  assert.equal(ev.index, 0);
  assert.equal(m.completed, 1);
  assert.equal(m.currentTarget().index, 1);
  // agora o 2º vale
  ev = m.update(0.5, targets[1], { started: true });
  assert.equal(ev.passed, true);
  assert.equal(ev.finished, true);
});

test('a fronteira é estrita: distância == raio não passa', () => {
  const m = createMission({ targets: [{ x: 10, y: 50, z: 100, raio: 10 }] });
  const ev = m.update(0.1, { x: 0, y: 50, z: 100 }, { started: true });
  assert.equal(ev.passed, false);
  assert.equal(m.status, 'running');
});

test('cronômetro: não corre antes da decolagem; pausa com paused; congela no fim', () => {
  const m = createMission({ targets: [{ x: 0, y: 50, z: 100, raio: 10 }] });
  m.update(2, { x: 0, y: 0, z: 0 }, { started: false });
  assert.equal(m.status, 'waiting');
  assert.equal(m.elapsed, 0);

  m.update(2, { x: 0, y: 3, z: 0 }, { started: true });
  assert.equal(m.status, 'running');
  assert.equal(m.elapsed, 2);

  m.update(5, { x: 0, y: 3, z: 0 }, { started: true, paused: true });
  assert.equal(m.elapsed, 2);

  m.update(1.5, { x: 0, y: 50, z: 100 }, { started: true });
  assert.equal(m.status, 'done');
  assert.equal(m.totalTime, 3.5);

  m.update(10, { x: 0, y: 50, z: 100 }, { started: true });
  assert.equal(m.elapsed, 3.5);
  assert.equal(m.totalTime, 3.5);
});

test('sem opts.started, a decolagem é inferida por y > 0,08 (padrão do gravador)', () => {
  const m = createMission({ targets: [{ x: 0, y: 50, z: 100, raio: 10 }] });
  m.update(1, { x: 0, y: 0, z: 0 });
  assert.equal(m.status, 'waiting');
  m.update(1, { x: 0, y: 20, z: 0 });
  assert.equal(m.status, 'running');
  assert.equal(m.elapsed, 1);
});

test('conclusão registra splits em ordem e zera o alvo atual', () => {
  const targets = [
    { x: 0, y: 50, z: 100, raio: 10 },
    { x: 30, y: 60, z: 160, raio: 10 }
  ];
  const m = createMission({ targets });
  assert.equal(m.currentTarget().index, 0);
  assert.equal(m.nextTarget().index, 1);
  m.update(2, targets[0], { started: true });
  assert.equal(m.nextTarget(), null);
  const ev = m.update(3, targets[1], { started: true });
  assert.equal(ev.finished, true);
  assert.deepEqual(m.splits, [2, 5]);
  assert.deepEqual(m.progress(), { done: 2, total: 2 });
  assert.equal(m.currentTarget(), null);
  assert.equal(m.snapshot().totalTime, 5);
});

test('melhor tempo: grava, só troca se for menor, por dificuldade', () => {
  const storage = fakeStorage();
  assert.equal(loadBestTime(storage, 'facil'), null);

  let r = saveBestTime(storage, 'facil', 30);
  assert.deepEqual(r, { bestTime: 30, isNewBest: true });
  r = saveBestTime(storage, 'facil', 40);
  assert.deepEqual(r, { bestTime: 30, isNewBest: false });
  r = saveBestTime(storage, 'facil', 25);
  assert.deepEqual(r, { bestTime: 25, isNewBest: true });
  assert.equal(loadBestTime(storage, 'facil'), 25);

  // dificuldade vizinha independente
  assert.equal(loadBestTime(storage, 'medio'), null);
  saveBestTime(storage, 'medio', 50);
  assert.equal(loadBestTime(storage, 'medio'), 50);
  assert.equal(loadBestTime(storage, 'facil'), 25);
});

test('melhor tempo integrado: concluir a missão salva (e marca recorde)', () => {
  const storage = fakeStorage({ [missao.STORAGE_KEY]: '{"facil":99}' });
  const m = createMission({ storage, difficulty: 'facil', targets: [{ x: 0, y: 50, z: 100, raio: 10 }] });
  assert.equal(m.bestTime, 99);
  const ev = m.update(12, { x: 0, y: 50, z: 100 }, { started: true });
  assert.equal(ev.totalTime, 12);
  assert.equal(ev.isNewBest, true);
  assert.equal(ev.bestTime, 12);
  assert.equal(loadBestTime(storage, 'facil'), 12);
});

test('armazenamento corrompido ou que lança erro não quebra a missão', () => {
  const corrupt = fakeStorage({ [missao.STORAGE_KEY]: '{nao-json' });
  assert.equal(loadBestTime(corrupt, 'medio'), null);

  const throwing = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); }
  };
  assert.equal(loadBestTime(throwing, 'medio'), null);
  const m = createMission({ storage: throwing, targets: [{ x: 0, y: 50, z: 100, raio: 10 }] });
  const ev = m.update(3, { x: 0, y: 50, z: 100 }, { started: true });
  assert.equal(ev.finished, true);
  assert.equal(ev.totalTime, 3);
});

test('desistir encerra a missão; reiniciar gera nova missão em waiting', () => {
  const m = createMission({ seed: 5, difficulty: 'medio' });
  const snap = m.abandon();
  assert.equal(snap.status, 'abandoned');
  assert.equal(m.update(1, m.targets[0], { started: true }).passed, false);

  const m2 = m.restart({ seed: 6 });
  assert.equal(m2.status, 'waiting');
  assert.equal(m2.difficulty, 'medio');
  assert.deepEqual(m2.targets, generateTargets('medio', 6));
  assert.equal(m2.elapsed, 0);
  assert.equal(m2.completed, 0);
});

test('directionHint: frente=0°, direita=90°, trás=180°, distância 3D', () => {
  const pos = { x: 0, y: 50, z: 0 };
  assert.equal(directionHint(pos, { x: 0, y: 50, z: 10 }).angleDeg, 0);
  assert.equal(directionHint(pos, { x: 10, y: 50, z: 0 }).angleDeg, 90);
  assert.equal(Math.abs(directionHint(pos, { x: 0, y: 50, z: -10 }).angleDeg), 180);
  assert.equal(directionHint(pos, { x: 3, y: 54, z: 4 }).dist, Math.hypot(3, 4, 4));
  assert.equal(directionHint(pos, { x: 0, y: 90, z: 10 }).up, true);
});

test('formatTime formata com vírgula decimal', () => {
  assert.equal(formatTime(0), '0,0 s');
  assert.equal(formatTime(12.3), '12,3 s');
  assert.equal(formatTime(75.2), '1:15,2');
});
