import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { zipSync, strToU8 } from "fflate";

const SOURCE_URL = "https://api.hearthstonejson.com/v1/latest/ruRU/cards.collectible.json";
const limitArg = process.argv.find((arg) => arg.startsWith("--limit="));
const limit = limitArg ? Number(limitArg.slice("--limit=".length)) : 30;
const outputArg = process.argv.find((arg) => arg.startsWith("--output="));
const outputPath = resolve(outputArg ? outputArg.slice("--output=".length) : "catalog-output/cards.json");

if (!Number.isInteger(limit) || limit < 1 || limit > 5000) {
  throw new Error("--limit должен быть целым числом от 1 до 5000.");
}

const classNames = {
  MAGE: "Маг", WARRIOR: "Воин", PALADIN: "Паладин", HUNTER: "Охотник",
  DRUID: "Друид", SHAMAN: "Шаман", PRIEST: "Жрец", WARLOCK: "Чернокнижник",
  ROGUE: "Разбойник", DEMONHUNTER: "Охотник на демонов",
  DEATHKNIGHT: "Рыцарь смерти", NEUTRAL: "Нейтральный"
};
const typeNames = {
  MINION: "Существо", SPELL: "Заклинание", WEAPON: "Оружие",
  HERO: "Герой", LOCATION: "Локация"
};
const setNames = {
  CORE: "Основной набор", EXPERT1: "Классический набор", NAXX: "Проклятие Наксрамаса",
  GVG: "Гоблины и гномы", BRM: "Черная гора", TGT: "Большой турнир",
  LOE: "Лига исследователей", OG: "Пробуждение древних богов",
  KARA: "Вечеринка в Каражане", GANGS: "Злачный город Прибамбасск",
  UNGORO: "Путешествие в Затерянный город", ICECROWN: "Рыцари Ледяного трона",
  LOOTAPALOOZA: "Кобольды и катакомбы", GILNEAS: "Ведьмин лес",
  BOOMSDAY: "Проект Бумного дня", TROLL: "Растахановы игрища",
  DALARAN: "Возмездие теней", ULDUM: "Спасители Ульдума",
  DRAGONS: "Натиск драконов", YEAR_OF_THE_DRAGON: "Год дракона",
  BLACK_TEMPLE: "Пепел Запределья", SCHOLOMANCE: "Академия Некроситета",
  DARKMOON_FAIRE: "Ярмарка безумия", BARRENS: "Закаленные Степями",
  STORMWIND: "Объединенные Штормградом", ALTERAC: "Разделенные Альтераком",
  VOYAGE_TO_THE_SUNKEN_CITY: "Путешествие в Затонувший город",
  REVENDRETH: "Убийство в замке Нафрия", PATH_OF_ARTHAS: "Путь Артаса",
  FESTIVAL_OF_LEGENDS: "Фестиваль легенд", TITANS: "ТИТАНЫ",
  WILD_WEST: "Бесплодные земли", WHIZBANGS_WORKSHOP: "Мастерская Чудастера",
  PERILS_IN_PARADISE: "Опасности в раю", THE_GREAT_DARK_BEYOND: "Великая Запредельная тьма"
};

function cleanText(value) {
  return String(value ?? "")
    .replace(/\[x\]/gi, "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[\t\r\n ]+/g, " ")
    .trim();
}

function toRecord(card) {
  if (!card || card.collectible !== true || card.rarity !== "LEGENDARY") return null;
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(card.id ?? "")) return null;
  if (!String(card.name ?? "").trim() || !Number.isInteger(card.cost) || card.cost < 0) return null;
  if (!typeNames[card.type]) return null;
  const localizedClass = Array.isArray(card.classes) && card.classes.length
    ? card.classes.map(classId => classNames[classId]).filter(Boolean).join(" / ") || classNames[card.cardClass]
    : classNames[card.cardClass];
  if (!localizedClass) return null;
  const effect = cleanText(card.text);
  const flavourText = cleanText(card.flavor);
  return {
    id: card.id,
    nameRu: cleanText(card.name),
    aliasesRu: [],
    expansion: setNames[card.set] ?? `Набор ${card.set ?? "не указан"}`,
    cardClass: localizedClass,
    cardType: typeNames[card.type],
    manaCost: card.cost,
    ...(Number.isFinite(card.attack) ? { attack: card.attack } : {}),
    ...(Number.isFinite(card.health) ? { health: card.health } : {}),
    ...(Number.isFinite(card.durability) ? { durability: card.durability } : {}),
    ...(Number.isFinite(card.armor) ? { armor: card.armor } : {}),
    rarity: "legendary",
    effect,
    flavourText,
    audioVerified: false,
    playable: true
  };
}

const response = await fetch(SOURCE_URL, { headers: { "user-agent": "Hearthstone-Guess-Legend-catalog-builder/1.0" } });
if (!response.ok) throw new Error(`HearthstoneJSON вернул HTTP ${response.status}.`);
const sourceCards = await response.json();
if (!Array.isArray(sourceCards)) throw new Error("Источник вернул неожиданный формат: ожидался массив карт.");

const candidates = sourceCards.map(toRecord).filter(Boolean);
const groups = new Map();
for (const card of candidates) {
  const key = card.cardClass;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(card);
}
for (const group of groups.values()) group.sort((a, b) => a.id.localeCompare(b.id));

const classOrder = Object.values(classNames);
const selected = [];
let round = 0;
while (selected.length < limit) {
  let added = false;
  for (const className of classOrder) {
    const card = groups.get(className)?.[round];
    if (card) {
      selected.push(card);
      added = true;
      if (selected.length >= limit) break;
    }
  }
  if (!added) break;
  round += 1;
}
if (selected.length < limit) {
  throw new Error(`Источник содержит только ${selected.length} подходящих карт; запрошено ${limit}.`);
}

const archiveFiles = {};
const artBaseUrl = "https://art.hearthstonejson.com/v1/512x/";
const artConcurrency = 4;
for (let offset = 0; offset < selected.length; offset += artConcurrency) {
  const batch = selected.slice(offset, offset + artConcurrency);
  await Promise.all(batch.map(async card => {
    const url = artBaseUrl + encodeURIComponent(card.id) + ".webp";
    const imageResponse = await fetch(url, { headers: { "user-agent": "Hearthstone-Guess-Legend-catalog-builder/1.0" } });
    if (!imageResponse.ok) throw new Error(`Не удалось получить иллюстрацию карты ${card.id}: HTTP ${imageResponse.status}.`);
    const imageBytes = new Uint8Array(await imageResponse.arrayBuffer());
    if (imageBytes.length === 0 || imageBytes.length > 12 * 1024 * 1024) {
      throw new Error(`Иллюстрация карты ${card.id} пуста или превышает 12 МБ.`);
    }
    const mediaPath = `media/${card.id}/art.webp`;
    card.artPath = `./${mediaPath}`;
    archiveFiles[mediaPath] = imageBytes;
  }));
}

const payload = {
  cards: selected,
  source: "HearthstoneJSON ruRU cards.collectible.json",
  sourceUrl: SOURCE_URL,
  artSource: "HearthstoneJSON 512x WebP card art API",
  generatedAt: new Date().toISOString(),
  selection: `Первые ${limit} подходящих легендарных коллекционных карт, сбалансированные по классам; без токенов и неколлекционных объектов.`,
  note: "Карты доступны в обычных режимах. Русские голосовые реплики не включены и не считаются проверенными."
};

await mkdir(dirname(outputPath), { recursive: true });
const cardsJson = JSON.stringify(payload, null, 2) + "\n";
archiveFiles["cards.json"] = strToU8(cardsJson);
await writeFile(outputPath, cardsJson, "utf8");
const zipPath = outputPath.replace(/\.json$/i, "") + ".zip";
await writeFile(zipPath, zipSync(archiveFiles, { level: 6 }));
console.log(`Создано ${selected.length} карт из ${candidates.length} легендарных коллекционных записей.`);
console.log(`JSON: ${outputPath}`);
console.log(`ZIP с иллюстрациями: ${zipPath}`);
console.log("Русские аудиофайлы не включены; голосовой режим останется недоступен для этого набора.");
