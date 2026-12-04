export type AchievementMetric =
  | "rounds" | "wins" | "perfect" | "voiceWins" | "hardWins" | "points" | "uniqueCards";

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  metric: AchievementMetric;
  target: number;
  reward: string;
  rewardType: "badge" | "title" | "frame" | "background";
  icon: string;
}

export const ACHIEVEMENTS: AchievementDefinition[] = [
  { id: "first-round", title: "Первое знакомство", description: "Заверши первый игровой раунд.", metric: "rounds", target: 1, reward: "Значок «Начало пути»", rewardType: "badge", icon: "✦" },
  { id: "first-win", title: "В памяти всплыло имя", description: "Правильно угадай первую карту.", metric: "wins", target: 1, reward: "Звание «Знаток карт»", rewardType: "title", icon: "✧" },
  { id: "perfect-round", title: "Безупречная память", description: "Угадай карту без ошибок и подсказок.", metric: "perfect", target: 1, reward: "Рамка «Безупречность»", rewardType: "frame", icon: "◇" },
  { id: "ten-rounds", title: "Первые десять", description: "Заверши 10 игровых раундов.", metric: "rounds", target: 10, reward: "Фон «Библиотека»", rewardType: "background", icon: "📚" },
  { id: "twenty-five-wins", title: "Знаток легенд", description: "Правильно угадай 25 карт.", metric: "wins", target: 25, reward: "Значок «Знаток легенд»", rewardType: "badge", icon: "★" },
  { id: "voice-ten", title: "Голос легенд", description: "Угадай 10 карт в режиме «Узнай по голосу».", metric: "voiceWins", target: 10, reward: "Рамка «Эхо Азерота»", rewardType: "frame", icon: "♫" },
  { id: "hard-ten", title: "Испытание мастера", description: "Угадай 10 карт в сложном режиме.", metric: "hardWins", target: 10, reward: "Звание «Мастер испытаний»", rewardType: "title", icon: "⚔" },
  { id: "fifty-cards", title: "Коллекционер", description: "Встреть 50 различных карт.", metric: "uniqueCards", target: 50, reward: "Фон «Зал коллекционера»", rewardType: "background", icon: "♜" },
  { id: "five-thousand-points", title: "Охотник за очками", description: "Набери 5000 игровых очков суммарно.", metric: "points", target: 5000, reward: "Значок «Высший результат»", rewardType: "badge", icon: "🏆" },
  { id: "hundred-rounds", title: "Ветеран библиотеки", description: "Заверши 100 игровых раундов.", metric: "rounds", target: 100, reward: "Рамка «Ветеран библиотеки»", rewardType: "frame", icon: "♛" }
];

export interface AchievementMetrics {
  rounds: number;
  wins: number;
  perfect: number;
  voiceWins: number;
  hardWins: number;
  points: number;
  uniqueCards: number;
}

export interface AchievementView extends AchievementDefinition {
  progress: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

export function buildAchievementViews(metrics: AchievementMetrics, unlocked: Record<string, string>): AchievementView[] {
  return ACHIEVEMENTS.map(item => ({
    ...item,
    progress: Math.min(item.target, Math.max(0, metrics[item.metric] ?? 0)),
    unlocked: Boolean(unlocked[item.id]),
    unlockedAt: unlocked[item.id] ?? null
  }));
}
