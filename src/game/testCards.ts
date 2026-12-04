import type { CardRecord } from "./cardTypes";
// Вымышленные технические fixtures, не являющиеся картами Hearthstone.
export const TEST_CARDS: CardRecord[] = [
  { id: "fixture-001", nameRu: "Тестовая легенда Альфа", aliasesRu: ["Альфа"], expansion: "Технический набор", cardClass: "Нейтральный", cardType: "Существо", manaCost: 7, attack: 7, health: 7, rarity: "legendary", effect: "Тестовый эффект. Не является данными реальной карты.", flavourText: "Тестовое художественное описание.", audioVerified: false, playable: false },
  { id: "fixture-002", nameRu: "Тестовая легенда Бета", aliasesRu: ["Бета"], expansion: "Технический набор", cardClass: "Нейтральный", cardType: "Существо", manaCost: 5, attack: 4, health: 6, rarity: "legendary", effect: "Второй тестовый эффект для проверки подсказок.", flavourText: "Второе тестовое описание.", audioVerified: false, playable: false },
  { id: "fixture-003", nameRu: "Тестовая легенда Гамма", aliasesRu: ["Гамма"], expansion: "Технический набор", cardClass: "Нейтральный", cardType: "Существо", manaCost: 9, attack: 8, health: 8, rarity: "legendary", effect: "Третий тестовый эффект.", flavourText: "Третье тестовое описание.", audioVerified: false, playable: false }
];
