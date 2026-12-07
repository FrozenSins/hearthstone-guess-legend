import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { BookOpen, ChevronRight, Gamepad2, Library, Sparkles, Trophy } from "lucide-react";
import { Sidebar } from "./components/Sidebar";
import { Settings } from "./components/Settings";
import { GameScreen } from "./components/GameScreen";
import { CatalogScreen } from "./components/CatalogScreen";
import { MistakeCollectionScreen, StatisticsScreen } from "./components/ProgressScreens";
import { ProfileScreen } from "./components/ProfileScreen";
import { AchievementsScreen } from "./components/AchievementsScreen";
import { useGameStore } from "./game/gameStore";
import { useAppStore } from "./store/appStore";
import { clearActiveGame, initializeDatabase, loadActiveGame, loadImportedCards, loadPlayerProfile } from "./db/database";
import { loadAppSettings } from "./backup/backup";
import type { PersistedGameState } from "./game/gameStore";
import type { Screen } from "./types";
import { registerGlobalErrorLogging } from "./support/errorLog";

function App() {
  const screen = useAppStore((s) => s.screen);
  const setScreen = useAppStore((s) => s.setScreen);
  const [dbStatus, setDbStatus] = useState<"loading" | "ready" | "error">("loading");
  const [resumeState, setResumeState] = useState<PersistedGameState | null>(null);
  const restoreGame = useGameStore((s) => s.restore);
  const replaceSettings = useAppStore((s) => s.replaceSettings);
  const windowScale = useAppStore((s) => s.settings.windowScale);

  useEffect(() => {
    document.documentElement.style.setProperty("--app-scale", String(windowScale / 100));
  }, [windowScale]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    getCurrentWindow().onCloseRequested((event) => {
      if (useAppStore.getState().screen === "play") {
        event.preventDefault();
        window.dispatchEvent(new Event("game-exit-requested"));
      }
    }).then((stop) => {
      if (cancelled) stop(); else unlisten = stop;
    }).catch((error) => console.warn("Не удалось подключить обработчик закрытия окна:", error));
    return () => { cancelled = true; unlisten?.(); };
  }, []);

  useEffect(() => {
    initializeDatabase()
      .then(async () => {
        setDbStatus("ready");
        const detachErrorLogging = registerGlobalErrorLogging();
        window.addEventListener("beforeunload", detachErrorLogging, { once: true });
        const savedSettings = await loadAppSettings();
        if (savedSettings) replaceSettings(savedSettings);
        const profile = await loadPlayerProfile();
        if (!profile?.displayName?.trim()) setScreen("profile");
        const saved = await loadActiveGame();
        if (saved?.round) setResumeState(saved);
      })
      .catch((error) => {
        console.error("SQLite initialization failed:", error);
        setDbStatus("error");
      });
  }, []);

  return (
    <main className="app-shell">
      <Sidebar />
      <div className="main-area">
        <header className="topbar">
          <div className="breadcrumb">ИГРОВАЯ БИБЛИОТЕКА <span>/</span> {screenTitle(screen)}</div>
          <div className={`db-status ${dbStatus}`}>
            <span /> {dbStatus === "ready" ? "Локальная база готова" :
              dbStatus === "loading" ? "Подготовка базы…" : "Ошибка базы данных"}
          </div>
        </header>
        {screen === "settings" ? <Settings /> :
          screen === "catalog" ? <CatalogScreen /> :
          screen === "collection" ? <MistakeCollectionScreen /> :
          screen === "statistics" ? <StatisticsScreen /> :
          screen === "achievements" ? <AchievementsScreen /> :
          screen === "profile" ? <ProfileScreen /> :
          screen === "play" ? <GameScreen /> :
          screen === "home" ? <Home onNavigate={setScreen} /> :
          <Placeholder screen={screen} onHome={() => setScreen("home")} />}
      </div>
      {resumeState && <div className="resume-overlay" role="dialog" aria-modal="true" aria-labelledby="resume-title">
        <div className="resume-dialog panel">
          <div className="eyebrow">СОХРАНЁННЫЙ ПРОГРЕСС</div>
          <h2 id="resume-title">Продолжить игру?</h2>
          <p>Найдена сохранённая сессия: раунд {resumeState.index + 1}, режим «{({ classic: "Классический", endless: "Бесконечный", practice: "Практика", hard: "Сложный", voice: "Узнай по голосу" })[resumeState.mode]}». {resumeState.round?.status === "playing" ? "Можно продолжить с того же места или начать заново." : "Последний раунд уже завершён; можно открыть его результат или начать заново."}</p>
          <div className="resume-actions">
            <button className="primary-button" onClick={() => { restoreGame(resumeState); setResumeState(null); setScreen("play"); }}>Продолжить игру</button>
            <button className="secondary-button" onClick={() => { void clearActiveGame(); setResumeState(null); }}>Начать заново</button>
          </div>
        </div>
      </div>}
    </main>
  );
}

function screenTitle(screen: Screen) {
  return ({
    home: "ГЛАВНАЯ", play: "ИГРА", catalog: "КАТАЛОГ",
    collection: "КОЛЛЕКЦИЯ ОШИБОК", statistics: "СТАТИСТИКА",
    profile: "ПРОФИЛЬ", achievements: "ДОСТИЖЕНИЯ", settings: "НАСТРОЙКИ"
  })[screen];
}

function Home({ onNavigate }: { onNavigate: (screen: Screen) => void }) {
  const startGame = useGameStore((s) => s.start);
  const [startMessage, setStartMessage] = useState("");
  const [selectedMode, setSelectedMode] = useState<"classic" | "endless" | "practice" | "hard" | "voice">("classic");
  return (
    <section className="home-page">
      <div className="hero-panel">
        <div className="hero-glow" />
        <div className="hero-content">
          <div className="eyebrow"><Sparkles size={14} /> КОЛЛЕКЦИЯ ЛЕГЕНД</div>
          <h1>Сможешь узнать<br /><em>легенду</em> по голосу?</h1>
          <p>Проверь знание карт Hearthstone. Вспоминай героев, изучай коллекцию и открывай новые достижения.</p>
          <div className="mode-picker"><label htmlFor="mode-select">Режим</label>
            <select id="mode-select" value={selectedMode} onChange={(e) => setSelectedMode(e.target.value as typeof selectedMode)}>
              <option value="classic">Классический</option><option value="endless">Бесконечный</option>
              <option value="practice">Практика</option><option value="hard">Сложный</option><option value="voice">Узнай по голосу</option>
            </select>
          </div>
          <button className="primary-button" onClick={async () => { try { const cards = await loadImportedCards(); const playable = cards.filter(card => card.playable && (selectedMode !== "voice" || card.audioVerified)); if (!playable.length) { setStartMessage(selectedMode === "voice" ? "В каталоге пока нет карт с проверенной русской репликой. Для этого режима нужны проверенные аудиофайлы." : "В игровом каталоге пока нет карт. Сначала импортируй карточные данные в разделе «Каталог карт»."); return; } startGame(selectedMode, playable); setStartMessage(""); onNavigate("play"); } catch { setStartMessage("Не удалось прочитать локальный каталог. Проверь подключение базы данных и повтори попытку."); } }}>
            <Gamepad2 size={18} /> Начать игру <ChevronRight size={18} />
          </button>
          {startMessage && <p className="feedback error-text">{startMessage}</p>}
        </div>
        <div className="hero-emblem"><span>✦</span><small>LEGENDARY</small></div>
      </div>

      <div className="section-heading">
        <div><div className="eyebrow">БЫСТРЫЙ ДОСТУП</div><h2>Разделы игры</h2></div>
      </div>
      <div className="quick-grid">
        <QuickCard icon={<BookOpen />} title="Каталог карт" text="Изучай легендарные карты" onClick={() => onNavigate("catalog")} />
        <QuickCard icon={<Library />} title="Коллекция ошибок" text="Карты для повторного прохождения" onClick={() => onNavigate("collection")} />
        <QuickCard icon={<Trophy />} title="Статистика" text="Результаты игровых режимов" onClick={() => onNavigate("statistics")} />
        <QuickCard icon={<Sparkles />} title="Достижения" text="Испытания и косметические награды" onClick={() => onNavigate("achievements")} />
      </div>
      <div className="notice">
        <span className="notice-icon">✧</span>
        <div><strong>Основа приложения создана</strong><p>Игровое ядро, локальный каталог и поддержка изображений и голосовых файлов уже подготовлены. Наполнение проверенными ресурсами выполняется отдельно.</p></div>
      </div>
    </section>
  );
}

function QuickCard({ icon, title, text, onClick }: {
  icon: React.ReactNode; title: string; text: string; onClick: () => void;
}) {
  return <button className="quick-card" onClick={onClick}>
    <span className="quick-icon">{icon}</span>
    <strong>{title}</strong><small>{text}</small><ChevronRight className="quick-arrow" size={17} />
  </button>;
}

function Placeholder({ screen, onHome }: { screen: Screen; onHome: () => void }) {
  const labels: Record<string, [string, string]> = {
    play: ["Игровые режимы", "Здесь будут доступны классический, бесконечный, тренировочный, сложный режимы и режим «Узнай по голосу»."],
    catalog: ["Каталог легендарных карт", "Подключение карточной базы, фильтров, сортировки и поиска будет выполнено на следующем этапе."],
    collection: ["Коллекция ошибок", "Карты для повторного прохождения."],
    statistics: ["Статистика", "Сводные результаты завершённых раундов."],
    profile: ["Профиль игрока", "Здесь будут имя, аватар, звание, оформление и игровой прогресс."]
  };
  const [title, description] = labels[screen] ?? ["Раздел", ""];
  return <section className="content-page empty-page">
    <div className="empty-symbol">✦</div>
    <div className="eyebrow">РАЗДЕЛ В РАЗРАБОТКЕ</div>
    <h1>{title}</h1>
    <p className="page-lead">{description}</p>
    <button className="secondary-button" onClick={onHome}>Вернуться в главное меню</button>
  </section>;
}

export default App;
