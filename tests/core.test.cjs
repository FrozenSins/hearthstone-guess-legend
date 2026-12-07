const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeAnswer, matchesCardAnswer } = require('../.qa-dist/game/normalizeAnswer.js');
const { calculateScore } = require('../.qa-dist/game/score.js');
const { canAdvanceRound, createRound, submitAnswer, useHint, skipRound } = require('../.qa-dist/game/gameEngine.js');
const { xpForRoundStatus, roundEventId, belongsInMistakeCollection } = require('../.qa-dist/game/roundAccounting.js');
const { validateCardImport, verifyCardMedia, canCommitCardImport } = require('../.qa-dist/game/cardImport.js');
const { readCardArchive } = require('../.qa-dist/game/cardArchive.js');
const { zipSync, strToU8 } = require('fflate');
const { buildCatalogSearchIndex, filterCatalogIndex, paginateCatalog } = require('../.qa-dist/game/catalogIndex.js');
const { compareVersions, parseUpdateManifest } = require('../.qa-dist/updates/updateManifest.js');
const { mergeMistakeRows, mergeAchievementRows, mergeSessionRows, findDuplicateKeys } = require('../.qa-dist/backup/mergePolicy.js');
const { validatePersistedGame } = require('../.qa-dist/game/sessionValidation.js');
const { persistFinishedRound } = require('../.qa-dist/game/roundPersistence.js');
const { createPendingWriteBarrier } = require('../.qa-dist/db/pendingWriteBarrier.js');

const card = {
  id: 'qa-card-1', nameRu: 'Ёжик-маг', aliasesRu: ['Ежик маг', 'Маг ёж'], expansion: 'QA',
  cardClass: 'Нейтральный', cardType: 'Существо', manaCost: 3, attack: 2, health: 4,
  rarity: 'legendary', effect: '', flavourText: '', audioVerified: true,
  playable: true, audioPaths: ['./media/qa-card-1/play-ru.ogg']
};

test('индекс каталога ищет по названию, дополнению и псевдонимам, а страницы ограничивают выдачу', () => {
  const second = { ...card, id: 'qa-card-2', nameRu: 'Лесной страж', aliasesRu: ['Страж леса'], expansion: 'Новый поход' };
  const index = buildCatalogSearchIndex([card, second]);
  assert.deepEqual(filterCatalogIndex(index, 'Все классы', 'ежик').map(x => x.id), ['qa-card-1']);
  assert.deepEqual(filterCatalogIndex(index, 'Все классы', 'новый поход').map(x => x.id), ['qa-card-2']);
  assert.deepEqual(filterCatalogIndex(index, 'Нейтральный', 'страж').map(x => x.id), ['qa-card-2']);
  assert.deepEqual(paginateCatalog([1, 2, 3, 4, 5], 1, 2), [3, 4]);
  assert.deepEqual(paginateCatalog([1, 2], 8, 10), []);
  assert.throws(() => paginateCatalog([1], -1, 10), RangeError);
});

test('импорт принимает AAC-аудио и проверяет повторно используемый медиафайл только один раз', async () => {
  const aac = validateCardImport([{ ...card, audioPaths: ['./media/qa-card-1/play-ru.aac'] }]);
  assert.equal(aac.accepted, 1);
  let calls = 0;
  const twoCards = validateCardImport([card, { ...card, id: 'qa-card-2' }]);
  const checked = await verifyCardMedia(twoCards, async () => { calls += 1; return true; });
  assert.equal(checked.accepted, 2);
  assert.equal(calls, 1);
});

test('ZIP-каталог распаковывает JSON и локальные медиафайлы с проверкой путей', async () => {
  const zip = zipSync({
    'cards.json': strToU8(JSON.stringify({ cards: [{ ...card, artPath: './media/qa-card-1/art.webp', audioPaths: undefined, audioVerified: false }] })),
    'media/qa-card-1/art.webp': new Uint8Array([1, 2, 3, 4]),
    'README.txt': strToU8('Pilot catalog')
  });
  const archive = await readCardArchive(zip);
  assert.equal(archive.mediaFiles.size, 1);
  assert.deepEqual([...archive.mediaFiles.get('media/qa-card-1/art.webp')], [1, 2, 3, 4]);
  const parsed = validateCardImport(JSON.parse(archive.cardsJson), {
    availableMediaPaths: new Set([...archive.mediaFiles.keys()].map(path => `./${path}`))
  });
  assert.equal(parsed.accepted, 1);
  assert.equal(canCommitCardImport(parsed), true);
});

test('ZIP-каталог отклоняет попытки выхода из папки ресурсов', async () => {
  const zip = zipSync({
    'cards.json': strToU8(JSON.stringify({ cards: [card] })),
    'media/../outside.png': new Uint8Array([1, 2, 3])
  });
  await assert.rejects(readCardArchive(zip), /небезопасный путь/);
});

test('ответы нормализуются: ё/е, регистр, дефисы и лишние пробелы', () => {
  assert.equal(normalizeAnswer('  ЁЖИК—МАГ  '), 'ежик маг');
  assert.equal(matchesCardAnswer('ежик маг', card.nameRu, card.aliasesRu), true);
  assert.equal(matchesCardAnswer('ёжик', card.nameRu, card.aliasesRu), false);
});

test('очки учитывают ошибки и подсказки, нижняя граница — ноль', () => {
  assert.equal(calculateScore(0, []), 100);
  assert.equal(calculateScore(1, ['stats']), 60);
  assert.equal(calculateScore(3, ['stats', 'effect', 'flavour']), 0);
});

test('переход к следующему раунду доступен только после завершения текущего', () => {
  assert.equal(canAdvanceRound(null), false);
  assert.equal(canAdvanceRound(createRound(card)), false);
  assert.equal(canAdvanceRound(skipRound(createRound(card))), true);
  assert.equal(canAdvanceRound(submitAnswer(card, createRound(card), 'ежик маг')), true);
});

test('правильный ответ завершает раунд и начисляет ожидаемый результат', () => {
  const initial = createRound(card);
  const withHint = useHint(initial, 'stats');
  const won = submitAnswer(card, withHint, 'ежик маг');
  assert.equal(won.status, 'won');
  assert.equal(won.score, 90);
});

test('варианты одной ошибки с ё/е, регистром и дефисами не расходуют новые попытки', () => {
  const initial = createRound(card);
  const once = submitAnswer(card, initial, 'ЁЖИК—НЕВЕРНО');
  const twice = submitAnswer(card, once, 'ежик неверно');
  assert.equal(once.mistakes.length, 1);
  assert.equal(twice.mistakes.length, 1);
});

test('пунктуация без букв не считается отдельной ошибкой', () => {
  const initial = createRound(card);
  const next = submitAnswer(card, initial, '--- !!!');
  assert.equal(next.mistakes.length, 0);
  assert.equal(next.status, 'playing');
});

test('повтор одной и той же ошибки не расходует дополнительную попытку', () => {
  const initial = createRound(card);
  const once = submitAnswer(card, initial, 'неверно');
  const twice = submitAnswer(card, once, 'неверно');
  assert.equal(once.mistakes.length, 1);
  assert.equal(twice.mistakes.length, 1);
});

test('практика не заканчивается после трёх ошибок; пропуск меняет статус', () => {
  let state = createRound(card);
  for (let i = 0; i < 4; i++) state = submitAnswer(card, state, `ошибка ${i}`, Number.POSITIVE_INFINITY);
  assert.equal(state.status, 'playing');
  assert.equal(state.mistakes.length, 4);
  assert.equal(skipRound(state).status, 'skipped');
});

test('импорт допускает легендарные карты без аудио для обычных режимов', () => {
  const valid = validateCardImport([card]);
  assert.equal(valid.accepted, 1);
  assert.equal(valid.rejected, 0);
  const remoteAudio = validateCardImport([{ ...card, audioPaths: ['https://example.com/voice.ogg'] }]);
  assert.equal(remoteAudio.accepted, 0);
  const unverified = validateCardImport([{ ...card, audioVerified: false, audioPaths: undefined, playable: true }]);
  assert.equal(unverified.accepted, 1);
  assert.equal(unverified.cards[0].audioVerified, false);
  const wrongExtension = validateCardImport([{ ...card, audioPaths: ['./media/qa-card-1/voice.exe'] }]);
  assert.equal(wrongExtension.accepted, 0);
  const missingFile = validateCardImport([card], { availableMediaPaths: new Set() });
  assert.equal(missingFile.accepted, 0);
  assert.equal(missingFile.mediaCheck, 'performed');
  const presentFile = validateCardImport([card], { availableMediaPaths: new Set(['./media/qa-card-1/play-ru.ogg']) });
  assert.equal(presentFile.accepted, 1);
  assert.equal(presentFile.mediaCheck, 'performed');
});

test('импорт каталога атомарный: нельзя сохранять частичный набор при ошибках', () => {
  const complete = validateCardImport([card]);
  assert.equal(canCommitCardImport(complete), true);

  const partial = validateCardImport([card, { ...card, id: '../invalid' }]);
  assert.equal(partial.accepted, 1);
  assert.equal(partial.rejected, 1);
  assert.equal(canCommitCardImport(partial), false);

  const empty = validateCardImport([]);
  assert.equal(canCommitCardImport(empty), false);
});

test('фактическая проверка медиа исключает карты с отсутствующими файлами', async () => {
  const parsed = validateCardImport([card]);
  const missing = await verifyCardMedia(parsed, async () => false);
  assert.equal(missing.accepted, 0);
  assert.equal(missing.rejected, 1);
  assert.equal(missing.mediaCheck, 'performed');
  assert.equal(missing.issues.length, 1);
  const present = await verifyCardMedia(parsed, async () => true);
  assert.equal(present.accepted, 1);
});

test('сравнение версий и проверка манифеста', () => {
  assert.equal(compareVersions('0.14.0', '0.13.9'), 1);
  assert.equal(compareVersions('1.0.0-beta.1', '1.0.0'), -1);
  const manifest = parseUpdateManifest({ version: '0.15.0', publishedAt: '2026-12-04T10:00:00Z', sizeBytes: 1024,
    downloadUrl: 'https://updates.example.org/app.exe', sha256: 'a'.repeat(64), notes: ['Исправления'] });
  assert.equal(manifest.version, '0.15.0');
  assert.throws(() => parseUpdateManifest({ version: '0.15.0', publishedAt: '2026-12-04', sizeBytes: 100,
    downloadUrl: 'http://updates.example.org/app.exe', sha256: 'a'.repeat(64), notes: [] }));
});

test('импорт отклоняет отсутствующие медиафайлы и принимает существующие', async () => {
  const report = validateCardImport([card]);
  const missing = await verifyCardMedia(report, async () => false);
  assert.equal(missing.accepted, 0);
  assert.equal(missing.rejected, 1);
  assert.match(missing.issues[0].message, /не найден/);
  const present = await verifyCardMedia(report, async () => true);
  assert.equal(present.accepted, 1);
});

test('импорт отклоняет некорректные ID и повторные псевдонимы', () => {
  const malformed = validateCardImport([{ ...card, id: '../bad', aliasesRu: ['Один', ' Один '], health: undefined }]);
  assert.equal(malformed.accepted, 0);
  assert.ok(malformed.issues.some(x => x.field === 'id'));
  assert.ok(malformed.issues.some(x => x.field === 'aliasesRu'));
});

test('импорт принимает независимые характеристики героя и оружия', () => {
  const hero = validateCardImport([{ ...card, id: 'qa-hero', cardType: 'Герой', attack: undefined, health: 30, armor: 5 }]);
  assert.equal(hero.accepted, 1);
  assert.equal(hero.cards[0].armor, 5);
  const weapon = validateCardImport([{ ...card, id: 'qa-weapon', cardType: 'Оружие', attack: 3, health: undefined, durability: 2 }]);
  assert.equal(weapon.accepted, 1);
  assert.equal(weapon.cards[0].durability, 2);
});


test('объединение коллекции ошибок сохраняет более свежую запись и максимум ошибок', () => {
  const current = { card_id: 'a', card_json: 'old', last_status: 'lost', mistakes: 2, updated_at: '2026-01-01T10:00:00Z' };
  const incoming = { card_id: 'a', card_json: 'new', last_status: 'skipped', mistakes: 1, updated_at: '2026-01-02T10:00:00Z' };
  const merged = mergeMistakeRows(current, incoming);
  assert.equal(merged.card_json, 'new');
  assert.equal(merged.last_status, 'skipped');
  assert.equal(merged.mistakes, 2);
});

test('объединение достижений сохраняет исходную дату разблокировки', () => {
  const current = { achievement_id: 'a', unlocked_at: '2026-01-01T10:00:00Z' };
  const incoming = { achievement_id: 'a', unlocked_at: '2026-02-01T10:00:00Z' };
  assert.equal(mergeAchievementRows(current, incoming).unlocked_at, current.unlocked_at);
});

test('объединение активных сессий выбирает более позднее сохранение', () => {
  const current = { id: 'active', state_json: 'old', updated_at: '2026-01-01T10:00:00Z' };
  const incoming = { id: 'active', state_json: 'new', updated_at: '2026-01-02T10:00:00Z' };
  assert.equal(mergeSessionRows(current, incoming).state_json, 'new');
  assert.equal(mergeSessionRows(incoming, current).state_json, 'new');
});

test('валидация ключей обнаруживает дубликаты внутри резервной копии', () => {
  assert.deepEqual(findDuplicateKeys([{ id: 'x' }, { id: 'y' }, { id: 'x' }], 'id'), ['x']);
  assert.deepEqual(findDuplicateKeys([{ id: 'x' }, { id: 'y' }], 'id'), []);
});


test('XP начисляется только за выигранный раунд; поражение и пропуск не дают опыта', () => {
  assert.equal(xpForRoundStatus('won'), 25);
  assert.equal(xpForRoundStatus('lost'), 0);
  assert.equal(xpForRoundStatus('skipped'), 0);
  assert.equal(xpForRoundStatus('playing'), 0);
});

test('идентификатор раунда стабилен и проверяет номер последовательности', () => {
  assert.equal(roundEventId('session-a', 0), 'session-a:0');
  assert.equal(roundEventId('session-a', 27), 'session-a:27');
  assert.throws(() => roundEventId('', 0));
  assert.throws(() => roundEventId('session-a', -1));
  assert.throws(() => roundEventId('session-a', 1.5));
});

test('в коллекцию ошибок попадают только поражения и пропуски', () => {
  assert.equal(belongsInMistakeCollection('lost'), true);
  assert.equal(belongsInMistakeCollection('skipped'), true);
  assert.equal(belongsInMistakeCollection('won'), false);
  assert.equal(belongsInMistakeCollection('playing'), false);
});


test('восстановление принимает корректную активную сессию и завершённый последний раунд', () => {
  const state = { sessionId: 'session-qa', mode: 'classic', cards: [card], order: [card.id], index: 0, completed: 0,
    round: { cardId: card.id, status: 'playing', mistakes: ['ошибка'], usedHints: ['stats'], answer: 'ответ', score: 0 } };
  assert.equal(validatePersistedGame(state), true);
  assert.equal(validatePersistedGame({ ...state, round: { ...state.round, status: 'won' } }), true);
});

test('сессия без аудио допустима в обычном режиме, но не в голосовом', () => {
  const silentCard = { ...card, id: 'qa-silent-card', audioVerified: false, audioPaths: undefined };
  const classic = { sessionId: 'session-silent', mode: 'classic', cards: [silentCard], order: [silentCard.id], index: 0, completed: 0,
    round: { cardId: silentCard.id, status: 'playing', mistakes: [], usedHints: [], answer: '', score: 0 } };
  assert.equal(validatePersistedGame(classic), true);
  assert.equal(validatePersistedGame({ ...classic, mode: 'voice' }), false);
});

test('сохранённая сессия должна содержать полную перестановку карт и согласованный счётчик', () => {
  const state = { sessionId: 'session-qa', mode: 'classic', cards: [card], order: [card.id], index: 0,
    round: createRound(card), completed: 0 };
  assert.equal(validatePersistedGame(state), true);
  assert.equal(validatePersistedGame({ ...state, order: [] }), false);
  assert.equal(validatePersistedGame({ ...state, completed: -1 }), false);
  assert.equal(validatePersistedGame({ ...state, round: { ...state.round, score: 101 } }), false);
  assert.equal(validatePersistedGame({ ...state, mode: 'voice', round: { ...state.round, usedHints: ['stats'] } }), false);
});

test('восстановление отклоняет повреждённую сессию, несогласованный порядок и дубликаты карт', () => {
  const state = { sessionId: 'session-qa', mode: 'classic', cards: [card], order: [card.id], index: 0, completed: 0,
    round: { cardId: card.id, status: 'playing', mistakes: [], usedHints: [], answer: '', score: 0 } };
  assert.equal(validatePersistedGame({ ...state, index: 4 }), false);
  assert.equal(validatePersistedGame({ ...state, order: ['missing-card'] }), false);
  assert.equal(validatePersistedGame({ ...state, cards: [card, card] }), false);
  assert.equal(validatePersistedGame({ ...state, round: { ...state.round, usedHints: ['stats', 'stats'] } }), false);
  assert.equal(validatePersistedGame({ ...state, sessionId: '' }), false);
});


test('завершённый раунд и связанные награды сохраняются одной транзакцией', async () => {
  const state = { rounds: new Set(), xp: new Set(), mistakes: new Set(), achievements: 0, committed: 0, rolledBack: 0 };
  const port = {
    begin: async () => {},
    hasRound: async id => state.rounds.has(id),
    insertRound: async id => { state.rounds.add(id); },
    insertXp: async id => { state.xp.add(id); },
    upsertMistake: async record => { state.mistakes.add(record.card.id); },
    removeMistake: async id => { state.mistakes.delete(id); },
    refreshAchievements: async () => { state.achievements++; },
    commit: async () => { state.committed++; },
    rollback: async () => { state.rolledBack++; }
  };
  const saved = await persistFinishedRound(port, { sessionId: 's1', mode: 'classic', card, round: { cardId: card.id, status: 'won', mistakes: [], usedHints: [], answer: card.nameRu, score: 100 }, roundIndex: 0 });
  assert.equal(saved, true);
  assert.deepEqual([...state.rounds], ['s1:0']);
  assert.deepEqual([...state.xp], ['s1:0']);
  assert.equal(state.mistakes.size, 0);
  assert.equal(state.achievements, 1);
  assert.equal(state.committed, 1);
});

test('повторная запись одного раунда не начисляет XP и не обновляет побочные данные', async () => {
  const state = { rounds: new Set(['s1:0']), xp: new Set(), mistakes: new Set(), achievements: 0, committed: 0 };
  const port = {
    begin: async () => {}, hasRound: async id => state.rounds.has(id),
    insertRound: async id => { state.rounds.add(id); }, insertXp: async id => { state.xp.add(id); },
    upsertMistake: async r => { state.mistakes.add(r.card.id); }, removeMistake: async id => { state.mistakes.delete(id); },
    refreshAchievements: async () => { state.achievements++; }, commit: async () => { state.committed++; }, rollback: async () => {}
  };
  const saved = await persistFinishedRound(port, { sessionId: 's1', mode: 'classic', card, round: { cardId: card.id, status: 'won', mistakes: [], usedHints: [], answer: card.nameRu, score: 100 }, roundIndex: 0 });
  assert.equal(saved, false);
  assert.equal(state.xp.size, 0);
  assert.equal(state.achievements, 0);
  assert.equal(state.committed, 1);
});

test('ошибка обновления достижений откатывает транзакцию и возвращает ошибку', async () => {
  const calls = [];
  const port = {
    begin: async () => { calls.push('begin'); }, hasRound: async () => false,
    insertRound: async () => { calls.push('round'); }, insertXp: async () => { calls.push('xp'); },
    upsertMistake: async () => { calls.push('mistake'); }, removeMistake: async () => {},
    refreshAchievements: async () => { throw new Error('achievement failure'); },
    commit: async () => { calls.push('commit'); }, rollback: async () => { calls.push('rollback'); }
  };
  await assert.rejects(() => persistFinishedRound(port, { sessionId: 's2', mode: 'classic', card, round: { cardId: card.id, status: 'lost', mistakes: ['нет'], usedHints: [], answer: '', score: 0 }, roundIndex: 0 }), /achievement failure/);
  assert.deepEqual(calls, ['begin', 'round', 'mistake', 'rollback']);
});

test('нельзя записать незавершённый раунд как результат', async () => {
  let began = false;
  const port = { begin: async () => { began = true; }, hasRound: async () => false, insertRound: async () => {}, insertXp: async () => {}, upsertMistake: async () => {}, removeMistake: async () => {}, refreshAchievements: async () => {}, commit: async () => {}, rollback: async () => {} };
  await assert.rejects(() => persistFinishedRound(port, { sessionId: 's3', mode: 'classic', card, round: { cardId: card.id, status: 'playing', mistakes: [], usedHints: [], answer: '', score: 0 }, roundIndex: 0 }), /незавершённый/);
  assert.equal(began, false);
});

const { validateBackupPayload, BACKUP_FORMAT, BACKUP_VERSION } = require('../.qa-dist/backup/backupValidation.js');
const { applyBackupRows } = require('../.qa-dist/backup/backupRestore.js');
const { DatabaseSync } = require('node:sqlite');

function validBackupFixture() {
  const settings = { audio: { cardVoicesEnabled: true, musicEnabled: true, interfaceSoundsEnabled: true, correctAnswerEnabled: true, incorrectAnswerEnabled: true, hintsEnabled: true, voiceVolume: 80, musicVolume: 70, effectsVolume: 60 }, windowScale: 100 };
  const sessionState = { sessionId: 'session-backup', mode: 'classic', cards: [card], order: [card.id], index: 0, completed: 0,
    round: { cardId: card.id, status: 'playing', mistakes: [], usedHints: [], answer: '', score: 0 } };
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: new Date().toISOString(), appSettings: settings, data: {
    player_profile: [{ id: 1, profile_json: JSON.stringify({ displayName: 'Игрок', avatar: '🧙', avatarDataUrl: null, createdAt: '', updatedAt: '' }) }],
    xp_events: [{ source_id: 'session-backup:0', amount: 25, reason: 'Правильный ответ' }],
    game_sessions: [{ id: 'active', mode: 'classic', state_json: JSON.stringify(sessionState) }],
    game_rounds: [{ id: 'session-backup:0', session_id: 'session-backup', mode: 'classic', card_id: card.id, card_json: JSON.stringify(card), status: 'won', mistakes: 0, hints: 0, score: 100 }],
    mistake_collection: [], achievement_unlocks: [{ achievement_id: 'first-win' }], user_settings: [{ key: 'app_settings', value: JSON.stringify(settings) }]
  } };
}

test('резервная копия с согласованными данными проходит полную проверку', () => {
  assert.doesNotThrow(() => validateBackupPayload(validBackupFixture()));
});

test('резервная копия отклоняется при несоответствии ID карты в раунде', () => {
  const backup = validBackupFixture();
  const brokenCard = { ...card, id: 'different-id' };
  backup.data.game_rounds[0].card_json = JSON.stringify(brokenCard);
  assert.throws(() => validateBackupPayload(backup), /не соответствуют её ID/);
});

test('резервная копия отклоняется при недопустимом статусе раунда и отрицательном опыте', () => {
  const badStatus = validBackupFixture();
  badStatus.data.game_rounds[0].status = 'playing';
  assert.throws(() => validateBackupPayload(badStatus), /игрового раунда/);
  const badXp = validBackupFixture();
  badXp.data.xp_events[0].amount = -25;
  assert.throws(() => validateBackupPayload(badXp), /данные опыта/);
});

test('резервная копия отклоняется при XP, привязанном к проигранному раунду', () => {
  const backup = validBackupFixture();
  backup.data.game_rounds[0].status = 'lost';
  assert.throws(() => validateBackupPayload(backup), /без победы/);
});

test('резервная копия отклоняется при неизвестном достижении и повреждённой сессии', () => {
  const unknownAchievement = validBackupFixture();
  unknownAchievement.data.achievement_unlocks[0].achievement_id = 'not-a-real-achievement';
  assert.throws(() => validateBackupPayload(unknownAchievement), /Неизвестное достижение/);
  const invalidSession = validBackupFixture();
  invalidSession.data.game_sessions[0].state_json = '{broken';
  assert.throws(() => validateBackupPayload(invalidSession), /повреждён JSON/);
});


function createSqliteRestoreFixture() {
  const sqlite = new DatabaseSync(':memory:');
  const schema = [
    'CREATE TABLE player_profile (id INTEGER PRIMARY KEY, profile_json TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)',
    'CREATE TABLE xp_events (source_id TEXT PRIMARY KEY, amount INTEGER NOT NULL, reason TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP)',
    'CREATE TABLE game_sessions (id TEXT PRIMARY KEY, mode TEXT NOT NULL, state_json TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)',
    'CREATE TABLE game_rounds (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, mode TEXT NOT NULL, card_id TEXT NOT NULL, card_json TEXT NOT NULL, status TEXT NOT NULL, mistakes INTEGER NOT NULL, hints INTEGER NOT NULL, score INTEGER NOT NULL, completed_at TEXT DEFAULT CURRENT_TIMESTAMP)',
    'CREATE TABLE mistake_collection (card_id TEXT PRIMARY KEY, card_json TEXT NOT NULL, last_status TEXT NOT NULL, mistakes INTEGER NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)',
    'CREATE TABLE achievement_unlocks (achievement_id TEXT PRIMARY KEY, unlocked_at TEXT DEFAULT CURRENT_TIMESTAMP)',
    'CREATE TABLE user_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)'
  ];
  schema.forEach(sql => sqlite.exec(sql));
  const port = { execute: async (sql, values = []) => sqlite.prepare(sql.replace(/\$\d+/g, '?')).run(...values) };
  return { sqlite, port };
}

test('SQLite: replace атомарно заменяет данные всех разделов', async () => {
  const { sqlite, port } = createSqliteRestoreFixture();
  sqlite.prepare("INSERT INTO xp_events (source_id, amount, reason) VALUES ('old', 99, 'old')").run();
  const backup = validBackupFixture();
  await applyBackupRows(port, backup, 'replace', async () => {});
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM xp_events').get().n, 1);
  assert.equal(sqlite.prepare('SELECT source_id FROM xp_events').get().source_id, 'session-backup:0');
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM game_rounds').get().n, 1);
  assert.equal(sqlite.prepare("SELECT value FROM user_settings WHERE key = 'app_settings'").get().value, JSON.stringify(backup.appSettings));
  sqlite.close();
});

test('SQLite: merge сохраняет существующие раунды и XP, объединяет достижения и ошибки', async () => {
  const { sqlite, port } = createSqliteRestoreFixture();
  const backup = validBackupFixture();
  sqlite.prepare("INSERT INTO xp_events (source_id, amount, reason) VALUES ('session-backup:0', 25, 'existing')").run();
  sqlite.prepare("INSERT INTO game_rounds (id, session_id, mode, card_id, card_json, status, mistakes, hints, score) VALUES ('session-backup:0', 'session-backup', 'classic', ?, ?, 'won', 0, 0, 75)").run(card.id, JSON.stringify(card));
  sqlite.prepare("INSERT INTO achievement_unlocks (achievement_id, unlocked_at) VALUES ('first-win', '2026-01-01T00:00:00Z')").run();
  sqlite.prepare("INSERT INTO mistake_collection (card_id, card_json, last_status, mistakes, updated_at) VALUES (?, ?, 'lost', 2, '2026-01-01T00:00:00Z')").run(card.id, JSON.stringify(card));
  backup.data.mistake_collection = [{ card_id: card.id, card_json: JSON.stringify(card), last_status: 'skipped', mistakes: 1, updated_at: '2026-02-01T00:00:00Z' }];
  backup.data.achievement_unlocks[0].unlocked_at = '2026-03-01T00:00:00Z';
  await applyBackupRows(port, backup, 'merge', async () => {});
  assert.equal(sqlite.prepare("SELECT amount FROM xp_events WHERE source_id = 'session-backup:0'").get().amount, 25);
  assert.equal(sqlite.prepare("SELECT score FROM game_rounds WHERE id = 'session-backup:0'").get().score, 75);
  assert.equal(sqlite.prepare("SELECT unlocked_at FROM achievement_unlocks WHERE achievement_id = 'first-win'").get().unlocked_at, '2026-01-01T00:00:00Z');
  const mistake = sqlite.prepare('SELECT last_status, mistakes FROM mistake_collection WHERE card_id = ?').get(card.id);
  assert.equal(mistake.last_status, 'skipped');
  assert.equal(mistake.mistakes, 2);
  sqlite.close();
});

test('SQLite: ошибка внутри восстановления откатывает все изменения', async () => {
  const { sqlite, port } = createSqliteRestoreFixture();
  sqlite.prepare("INSERT INTO xp_events (source_id, amount, reason) VALUES ('preserve', 7, 'keep')").run();
  await assert.rejects(() => applyBackupRows(port, validBackupFixture(), 'replace', async () => { throw new Error('forced failure'); }), /forced failure/);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM xp_events').get().n, 1);
  assert.equal(sqlite.prepare("SELECT source_id FROM xp_events").get().source_id, 'preserve');
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM game_rounds').get().n, 0);
  sqlite.close();
});



function createSqliteRoundPersistencePort() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE game_rounds (
      id TEXT PRIMARY KEY, session_id TEXT NOT NULL, mode TEXT NOT NULL, card_id TEXT NOT NULL,
      card_json TEXT NOT NULL, status TEXT NOT NULL, mistakes INTEGER NOT NULL, hints INTEGER NOT NULL,
      score INTEGER NOT NULL, completed_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE xp_events (source_id TEXT PRIMARY KEY, amount INTEGER NOT NULL, reason TEXT NOT NULL);
    CREATE TABLE mistake_collection (
      card_id TEXT PRIMARY KEY, card_json TEXT NOT NULL, last_status TEXT NOT NULL,
      mistakes INTEGER NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE achievement_unlocks (achievement_id TEXT PRIMARY KEY);
  `);
  const run = (sql, values = []) => sqlite.prepare(sql.replace(/\$\d+/g, '?')).run(...values);
  const get = (sql, values = []) => sqlite.prepare(sql.replace(/\$\d+/g, '?')).get(...values);
  const port = {
    begin: async () => sqlite.exec('BEGIN'),
    hasRound: async id => Boolean(get('SELECT id FROM game_rounds WHERE id = $1', [id])),
    insertRound: async (id, record) => run(
      'INSERT INTO game_rounds (id, session_id, mode, card_id, card_json, status, mistakes, hints, score) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [id, record.sessionId, record.mode, record.card.id, JSON.stringify(record.card), record.round.status,
        record.round.mistakes.length, record.round.usedHints.length, record.round.score]
    ),
    insertXp: async (id, amount, reason) => run('INSERT OR IGNORE INTO xp_events (source_id, amount, reason) VALUES ($1,$2,$3)', [id, amount, reason]),
    upsertMistake: async record => run(
      'INSERT OR REPLACE INTO mistake_collection (card_id, card_json, last_status, mistakes) VALUES ($1,$2,$3,$4)',
      [record.card.id, JSON.stringify(record.card), record.round.status, record.round.mistakes.length]
    ),
    removeMistake: async id => run('DELETE FROM mistake_collection WHERE card_id = $1', [id]),
    refreshAchievements: async () => run("INSERT OR IGNORE INTO achievement_unlocks (achievement_id) VALUES ('first-round')"),
    commit: async () => sqlite.exec('COMMIT'),
    rollback: async () => sqlite.exec('ROLLBACK')
  };
  return { sqlite, port };
}

test('SQLite: победа сохраняет раунд, XP и достижения одной транзакцией', async () => {
  const { sqlite, port } = createSqliteRoundPersistencePort();
  const won = submitAnswer(card, createRound(card), 'ежик маг');
  assert.equal(await persistFinishedRound(port, { sessionId: 'session-sqlite', mode: 'classic', card, round: won, roundIndex: 0 }), true);
  assert.equal(sqlite.prepare('SELECT status, score FROM game_rounds').get().status, 'won');
  assert.equal(sqlite.prepare('SELECT amount FROM xp_events').get().amount, 25);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM achievement_unlocks').get().n, 1);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM mistake_collection').get().n, 0);
  // Duplicate callbacks must not award XP or duplicate the round.
  assert.equal(await persistFinishedRound(port, { sessionId: 'session-sqlite', mode: 'classic', card, round: won, roundIndex: 0 }), false);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM game_rounds').get().n, 1);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM xp_events').get().n, 1);
  sqlite.close();
});

test('SQLite: поражение добавляет карту в коллекцию ошибок и не начисляет XP', async () => {
  const { sqlite, port } = createSqliteRoundPersistencePort();
  let lost = createRound(card);
  lost = { ...lost, status: 'lost', mistakes: ['wrong', 'wrong-2', 'wrong-3'], score: 0 };
  await persistFinishedRound(port, { sessionId: 'session-sqlite-loss', mode: 'hard', card, round: lost, roundIndex: 0 });
  assert.equal(sqlite.prepare('SELECT status FROM game_rounds').get().status, 'lost');
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM xp_events').get().n, 0);
  const mistake = sqlite.prepare('SELECT last_status, mistakes FROM mistake_collection').get();
  assert.equal(mistake.last_status, 'lost');
  assert.equal(mistake.mistakes, 3);
  sqlite.close();
});

test('снимок активной игры блокируется, если запись завершённого раунда завершилась ошибкой', async () => {
  const barrier = createPendingWriteBarrier();
  let rejectWrite;
  const failedWrite = new Promise((resolve, reject) => { rejectWrite = reject; });
  barrier.track('session:0', failedWrite);
  rejectWrite(new Error('disk full'));
  await assert.rejects(() => barrier.wait(), /disk full/);
  assert.equal(barrier.pendingCount, 1);
});

test('повторная успешная запись того же раунда снимает блокировку сохранения снимка', async () => {
  const barrier = createPendingWriteBarrier();
  let rejectWrite;
  const failedWrite = new Promise((resolve, reject) => { rejectWrite = reject; });
  barrier.track('session:0', failedWrite);
  rejectWrite(new Error('temporary failure'));
  await assert.rejects(() => barrier.wait(), /temporary failure/);
  barrier.track('session:0', Promise.resolve());
  await barrier.wait();
  assert.equal(barrier.pendingCount, 0);
});

test('успешные записи разных раундов снимаются независимо', async () => {
  const barrier = createPendingWriteBarrier();
  barrier.track('session:0', Promise.resolve());
  barrier.track('session:1', Promise.resolve());
  await barrier.wait();
  assert.equal(barrier.pendingCount, 0);
});
