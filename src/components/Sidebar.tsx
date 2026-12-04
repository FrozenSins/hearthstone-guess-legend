import {
  BookOpen, ChartNoAxesColumn, CircleUserRound, Gamepad2,
  Library, Settings, Star, Trophy, Award
} from "lucide-react";
import { useAppStore } from "../store/appStore";
import type { Screen } from "../types";

const items: { id: Screen; label: string; icon: typeof Gamepad2 }[] = [
  { id: "home", label: "Главное меню", icon: Gamepad2 },
  { id: "catalog", label: "Каталог карт", icon: BookOpen },
  { id: "collection", label: "Коллекция ошибок", icon: Star },
  { id: "statistics", label: "Статистика", icon: ChartNoAxesColumn },
  { id: "achievements", label: "Достижения", icon: Award },
  { id: "profile", label: "Профиль", icon: CircleUserRound },
  { id: "settings", label: "Настройки", icon: Settings }
];

export function Sidebar() {
  const screen = useAppStore((s) => s.screen);
  const setScreen = useAppStore((s) => s.setScreen);

  return (
    <aside className="sidebar">
      <div className="brand-mark">✦</div>
      <div className="brand">
        <span className="brand-kicker">HEARTHSTONE</span>
        <strong>Угадай легенду</strong>
      </div>
      <nav className="nav-list">
        {items.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={`nav-item ${screen === id ? "active" : ""}`}
            onClick={() => setScreen(id)}
          >
            <Icon size={18} strokeWidth={1.8} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar-footer">
        <div className="offline-indicator"><span /> Автономный режим</div>
        <small>Личная версия · 0.28.0</small>
      </div>
    </aside>
  );
}
