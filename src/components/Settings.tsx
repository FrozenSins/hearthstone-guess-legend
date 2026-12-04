import { useEffect } from "react";
import { useAppStore } from "../store/appStore";
import { saveAppSettings } from "../backup/backup";
import { BackupPanel } from "./BackupPanel";
import { FeedbackPanel } from "./FeedbackPanel";
import { UpdatePanel } from "./UpdatePanel";

const toggles = [
  ["cardVoicesEnabled", "Голоса карт"],
  ["musicEnabled", "Фоновая музыка"],
  ["interfaceSoundsEnabled", "Звуки интерфейса"],
  ["correctAnswerEnabled", "Правильный ответ"],
  ["incorrectAnswerEnabled", "Неправильный ответ"],
  ["hintsEnabled", "Звуки подсказок"]
] as const;

export function Settings() {
  const audio = useAppStore((s) => s.settings.audio);
  const updateAudio = useAppStore((s) => s.updateAudio);
  const scale = useAppStore((s) => s.settings.windowScale);
  const setScale = useAppStore((s) => s.setWindowScale);
  const settings = useAppStore((s) => s.settings);
  const replaceSettings = useAppStore((s) => s.replaceSettings);

  useEffect(() => { void saveAppSettings(settings).catch((error) => console.error("Settings save failed:", error)); }, [settings]);

  return (
    <section className="content-page">
      <div className="eyebrow">ПЕРСОНАЛИЗАЦИЯ</div>
      <h1>Настройки</h1>
      <p className="page-lead">Управление звуком и отображением игры.</p>

      <div className="settings-grid">
        <section className="panel">
          <h2>Звуковое сопровождение</h2>
          <p className="muted">Каждую категорию можно включать и отключать отдельно.</p>
          <div className="toggle-list">
            {toggles.map(([key, label]) => (
              <label className="toggle-row" key={key}>
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={audio[key]}
                  onChange={(e) => updateAudio(key, e.target.checked)}
                />
              </label>
            ))}
          </div>
        </section>

        <section className="panel">
          <h2>Громкость</h2>
          <p className="muted">Независимые регуляторы для разных типов звука.</p>
          <Volume label="Голоса карт" value={audio.voiceVolume}
            onChange={(v) => updateAudio("voiceVolume", v)} />
          <Volume label="Музыка" value={audio.musicVolume}
            onChange={(v) => updateAudio("musicVolume", v)} />
          <Volume label="Звуковые эффекты" value={audio.effectsVolume}
            onChange={(v) => updateAudio("effectsVolume", v)} />
        </section>

        <section className="panel">
          <h2>Масштаб интерфейса</h2>
          <p className="muted">Автоматическая адаптация будет дополнена ручной настройкой.</p>
          <div className="scale-control">
            <input type="range" min="80" max="140" step="5" value={scale}
              onChange={(e) => setScale(Number(e.target.value))} />
            <strong>{scale}%</strong>
          </div>
          <button className="secondary-button settings-reset" onClick={() => replaceSettings({
            audio: { cardVoicesEnabled: true, musicEnabled: true, interfaceSoundsEnabled: true, correctAnswerEnabled: true, incorrectAnswerEnabled: true, hintsEnabled: true, voiceVolume: 80, musicVolume: 45, effectsVolume: 70 },
            windowScale: 100
          })}>Сбросить настройки</button>
        </section>
      </div>
      <div className="settings-grid backup-grid"><BackupPanel /><FeedbackPanel /></div>
      <div className="settings-grid backup-grid"><UpdatePanel /></div>
    </section>
  );
}

function Volume({ label, value, onChange }: {
  label: string; value: number; onChange: (value: number) => void;
}) {
  return (
    <label className="volume-row">
      <span>{label}</span>
      <input type="range" min="0" max="100" value={value}
        onChange={(e) => onChange(Number(e.target.value))} />
      <strong>{value}%</strong>
    </label>
  );
}
