import type { CardRecord } from './cardTypes';

export interface ImportIssue { index: number; cardId?: string; field: string; message: string }
export interface ImportReport { cards: CardRecord[]; issues: ImportIssue[]; rejected: number; accepted: number; mediaCheck: 'not-performed' | 'performed' }
export type MediaExists = (path: string) => Promise<boolean>;
export interface ImportOptions { /** Relative paths found under public/. Omit when the runtime cannot inspect the packaged media directory. */ availableMediaPaths?: ReadonlySet<string> }

const requiredStrings = ['id', 'nameRu', 'expansion', 'cardClass', 'cardType', 'effect', 'flavourText'] as const;
const isLocalMediaPath = (value: unknown): value is string => typeof value === 'string' && value.startsWith('./media/') && !value.split('/').includes('..') && /^[A-Za-z0-9._/-]+$/.test(value) && !value.includes('//') && !value.endsWith('/') && /\.(webp|png|jpe?g|ogg|mp3|wav|m4a|aac)$/i.test(value);
const hasAllowedExtension = (path: string, kind: 'image' | 'audio') => {
  const ext = path.split('.').pop()?.toLowerCase();
  return kind === 'image' ? ['png', 'jpg', 'jpeg', 'webp'].includes(ext ?? '') : ['ogg', 'mp3', 'wav', 'm4a', 'aac'].includes(ext ?? '');
};
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function validateCardImport(payload: unknown, options: ImportOptions = {}): ImportReport {
  const source = Array.isArray(payload) ? payload : isObject(payload) && Array.isArray(payload.cards) ? payload.cards : null;
  if (!source) return { cards: [], issues: [{ index: -1, field: 'root', message: 'Ожидается массив карт или объект с массивом cards.' }], rejected: 0, accepted: 0, mediaCheck: options.availableMediaPaths ? 'performed' : 'not-performed' };
  const cards: CardRecord[] = [];
  const issues: ImportIssue[] = [];
  const ids = new Set<string>();
  source.forEach((raw, index) => {
    const before = issues.length;
    if (!isObject(raw)) { issues.push({ index, field: 'card', message: 'Запись должна быть JSON-объектом.' }); return; }
    const id = typeof raw.id === 'string' ? raw.id : undefined;
    for (const field of requiredStrings) {
      if (typeof raw[field] !== 'string' || (field !== 'flavourText' && field !== 'effect' && !String(raw[field]).trim())) {
        issues.push({ index, cardId: id, field, message: 'Обязательное текстовое поле отсутствует или имеет неверный тип.' });
      }
    }
    if (typeof raw.id === 'string' && !/^[A-Za-z0-9_-]{1,100}$/.test(raw.id)) issues.push({ index, cardId: id, field: 'id', message: 'ID должен содержать только латинские буквы, цифры, дефис или подчёркивание (до 100 символов).' });
    if (typeof raw.nameRu === 'string' && raw.nameRu.trim().length > 160) issues.push({ index, cardId: id, field: 'nameRu', message: 'Название не должно превышать 160 символов.' });
    if (typeof raw.rarity !== 'string' || raw.rarity !== 'legendary') issues.push({ index, cardId: id, field: 'rarity', message: 'В игровой каталог допускаются только карты редкости legendary.' });
    if (typeof raw.manaCost !== 'number' || !Number.isInteger(raw.manaCost) || raw.manaCost < 0) issues.push({ index, cardId: id, field: 'manaCost', message: 'Стоимость маны должна быть целым числом от 0.' });
    if (raw.attack !== undefined && (typeof raw.attack !== 'number' || !Number.isFinite(raw.attack) || raw.attack < 0)) issues.push({ index, cardId: id, field: 'attack', message: 'Атака должна быть неотрицательным числом.' });
    if (raw.health !== undefined && (typeof raw.health !== 'number' || !Number.isFinite(raw.health) || raw.health < 0)) issues.push({ index, cardId: id, field: 'health', message: 'Здоровье должно быть неотрицательным числом.' });
    if (raw.durability !== undefined && (typeof raw.durability !== 'number' || !Number.isFinite(raw.durability) || raw.durability < 0)) issues.push({ index, cardId: id, field: 'durability', message: 'Прочность должна быть неотрицательным числом.' });
    if (raw.armor !== undefined && (typeof raw.armor !== 'number' || !Number.isFinite(raw.armor) || raw.armor < 0)) issues.push({ index, cardId: id, field: 'armor', message: 'Броня должна быть неотрицательным числом.' });
    if (raw.aliasesRu !== undefined && (!Array.isArray(raw.aliasesRu) || raw.aliasesRu.some(x => typeof x !== 'string' || !x.trim() || x.length > 160))) issues.push({ index, cardId: id, field: 'aliasesRu', message: 'aliasesRu должен быть массивом непустых строк длиной до 160 символов.' });
    if (raw.aliasesRu !== undefined && Array.isArray(raw.aliasesRu) && new Set(raw.aliasesRu.map(x => typeof x === 'string' ? x.trim().toLocaleLowerCase('ru') : '')).size !== raw.aliasesRu.length) issues.push({ index, cardId: id, field: 'aliasesRu', message: 'Альтернативные названия не должны повторяться.' });
    if (typeof raw.audioVerified !== 'boolean') issues.push({ index, cardId: id, field: 'audioVerified', message: 'Необходимо явно указать статус проверки русской реплики.' });
    if (typeof raw.playable !== 'boolean') issues.push({ index, cardId: id, field: 'playable', message: 'Необходимо явно указать возможность использования в игре.' });
    if (raw.artPath !== undefined) {
      if (!isLocalMediaPath(raw.artPath)) issues.push({ index, cardId: id, field: 'artPath', message: 'Путь к изображению должен быть локальным и начинаться с ./media/.' });
      else if (!hasAllowedExtension(raw.artPath, 'image')) issues.push({ index, cardId: id, field: 'artPath', message: 'Поддерживаются изображения PNG, JPG, JPEG и WebP.' });
      else if (options.availableMediaPaths && !options.availableMediaPaths.has(raw.artPath)) issues.push({ index, cardId: id, field: 'artPath', message: 'Файл изображения отсутствует в локальном каталоге ресурсов.' });
    }
    if (raw.audioPaths !== undefined && (!Array.isArray(raw.audioPaths) || raw.audioPaths.length === 0 || raw.audioPaths.some(path => !isLocalMediaPath(path)))) issues.push({ index, cardId: id, field: 'audioPaths', message: 'audioPaths должен быть непустым массивом локальных путей вида ./media/….' });
    if (Array.isArray(raw.audioPaths)) raw.audioPaths.forEach((path, audioIndex) => {
      if (!isLocalMediaPath(path)) return;
      if (!hasAllowedExtension(path, 'audio')) issues.push({ index, cardId: id, field: `audioPaths[${audioIndex}]`, message: 'Поддерживаются аудиофайлы OGG, MP3, WAV, M4A и AAC.' });
      else if (options.availableMediaPaths && !options.availableMediaPaths.has(path)) issues.push({ index, cardId: id, field: `audioPaths[${audioIndex}]`, message: 'Аудиофайл отсутствует в локальном каталоге ресурсов.' });
    });
    if (raw.audioVerified === true && (!Array.isArray(raw.audioPaths) || raw.audioPaths.length === 0 || raw.audioPaths.some(path => !isLocalMediaPath(path)))) issues.push({ index, cardId: id, field: 'audioPaths', message: 'Для проверенного голоса укажи хотя бы один фактический аудиофайл в audioPaths.' });
    // Игровая доступность не зависит от наличия озвучки: голосовой режим отфильтрует такие карты отдельно.
    if (id && ids.has(id)) issues.push({ index, cardId: id, field: 'id', message: 'Повторяющийся ID карты.' });
    if (id) ids.add(id);
    if (issues.length === before) {
      cards.push({
        id: id!, nameRu: raw.nameRu as string, aliasesRu: (raw.aliasesRu as string[] | undefined) ?? [],
        expansion: raw.expansion as string, cardClass: raw.cardClass as string, cardType: raw.cardType as string,
        manaCost: raw.manaCost as number, attack: raw.attack as number | undefined, health: raw.health as number | undefined,
        durability: raw.durability as number | undefined, armor: raw.armor as number | undefined,
        rarity: 'legendary', effect: raw.effect as string, flavourText: raw.flavourText as string,
        artPath: raw.artPath as string | undefined, audioPaths: raw.audioPaths as string[] | undefined,
        audioVerified: raw.audioVerified as boolean, playable: raw.playable as boolean
      });
    }
  });
  return { cards, issues, rejected: source.length - cards.length, accepted: cards.length, mediaCheck: options.availableMediaPaths ? 'performed' : 'not-performed' };
}

export function parseCardImport(text: string, options: ImportOptions = {}): ImportReport {
  try { return validateCardImport(JSON.parse(text) as unknown, options); }
  catch { return { cards: [], issues: [{ index: -1, field: 'json', message: 'Файл не является корректным JSON.' }], rejected: 0, accepted: 0, mediaCheck: options.availableMediaPaths ? 'performed' : 'not-performed' }; }
}


/** Проверяет фактическое наличие каждого указанного медиафайла. */
export async function verifyCardMedia(report: ImportReport, mediaExists: MediaExists): Promise<ImportReport> {
  const cards: CardRecord[] = [];
  const issues = [...report.issues];
  const cache = new Map<string, boolean>();
  const paths = [...new Set(report.cards.flatMap(card => [...(card.artPath ? [card.artPath] : []), ...(card.audioPaths ?? [])]))];
  // Limit concurrent HEAD checks: large catalogs should not open thousands of requests at once.
  const concurrency = 12;
  for (let offset = 0; offset < paths.length; offset += concurrency) {
    const batch = paths.slice(offset, offset + concurrency);
    const results = await Promise.all(batch.map(async path => {
      try { return [path, await mediaExists(path)] as const; }
      catch { return [path, false] as const; }
    }));
    for (const [path, exists] of results) cache.set(path, exists);
  }
  for (const card of report.cards) {
    let valid = true;
    const cardPaths = [...(card.artPath ? [card.artPath] : []), ...(card.audioPaths ?? [])];
    for (const path of cardPaths) {
      if (!cache.get(path)) {
        valid = false;
        issues.push({ index: -1, cardId: card.id, field: path === card.artPath ? 'artPath' : 'audioPaths', message: `Файл ресурса не найден или недоступен: ${path}` });
      }
    }
    if (valid) cards.push(card);
  }
  return { cards, issues, rejected: report.rejected + report.cards.length - cards.length, accepted: cards.length, mediaCheck: 'performed' };
}

/** Каталог можно заменять только при полностью успешной проверке всего набора. */
export function canCommitCardImport(report: ImportReport): boolean {
  return report.accepted > 0 && report.rejected === 0 && report.issues.length === 0;
}
