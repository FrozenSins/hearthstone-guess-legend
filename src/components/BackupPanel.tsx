import { useRef, useState } from "react";
import { Download, FileUp, ShieldCheck } from "lucide-react";
import { useAppStore } from "../store/appStore";
import { createBackup, downloadBackup, restoreBackup } from "../backup/backup";

export function BackupPanel() {
  const settings = useAppStore((s) => s.settings);
  const replaceSettings = useAppStore((s) => s.replaceSettings);
  const fileRef = useRef<HTMLInputElement>(null);
  const [strategy, setStrategy] = useState<"replace" | "merge">("replace");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  const exportData = async () => {
    setBusy(true); setMessage(""); setError(false);
    try {
      const backup = await createBackup(settings);
      downloadBackup(backup);
      setMessage("Резервная копия подготовлена. Сохраните JSON-файл в выбранном месте.");
    } catch (e) {
      setError(true); setMessage(e instanceof Error ? e.message : "Не удалось создать резервную копию.");
    } finally { setBusy(false); }
  };

  const importData = async (file?: File) => {
    if (!file) return;
    setBusy(true); setMessage(""); setError(false);
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const confirmation = strategy === "replace"
        ? "Восстановление полной заменой удалит текущие настройки, профиль, статистику, коллекцию ошибок и сохранённую сессию. Продолжить?"
        : "Объединить данные из копии с текущими? Совпадающие результаты и события опыта не будут дублироваться; настройки и профиль будут взяты из копии.";
      if (!window.confirm(confirmation)) return;
      await restoreBackup(parsed, strategy);
      if (parsed && typeof parsed === "object" && "appSettings" in parsed) {
        replaceSettings((parsed as { appSettings: typeof settings }).appSettings);
      }
      setMessage(strategy === "replace"
        ? "Данные восстановлены. Перезапустите приложение, чтобы обновить все экраны."
        : "Данные объединены. Перезапустите приложение, чтобы обновить все экраны.");
    } catch (e) {
      setError(true); setMessage(e instanceof Error ? e.message : "Не удалось прочитать резервную копию.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <section className="panel backup-panel">
      <div className="backup-heading"><ShieldCheck size={20} /><div><h2>Резервное копирование</h2><p className="muted">Экспорт и восстановление локального прогресса.</p></div></div>
      <div className="backup-includes">
        <strong>В копию входят</strong>
        <span>Профиль и настройки</span><span>Опыт и игровые результаты</span><span>Коллекция ошибок</span><span>Незавершённая сессия</span>
      </div>
      <p className="muted backup-note">Карточный каталог, изображения и аудиофайлы не копируются. Резервная копия хранится в обычном JSON без шифрования — сохраняйте её в безопасном месте.</p>
      <button className="primary-button" onClick={() => void exportData()} disabled={busy}><Download size={17} /> Создать резервную копию</button>
      <div className="backup-restore">
        <h3>Восстановление</h3>
        <label className="field-label" htmlFor="restore-strategy">Способ восстановления</label>
        <select id="restore-strategy" value={strategy} onChange={(e) => setStrategy(e.target.value as typeof strategy)}>
          <option value="replace">Полная замена текущих данных</option>
          <option value="merge">Объединить с текущими данными</option>
        </select>
        <input ref={fileRef} type="file" accept=".json,application/json" onChange={(e) => void importData(e.target.files?.[0])} hidden />
        <button className="secondary-button" onClick={() => fileRef.current?.click()} disabled={busy}><FileUp size={17} /> Выбрать файл резервной копии</button>
      </div>
      {message && <p className={`feedback ${error ? "error-text" : "success-text"}`} role="status">{message}</p>}
    </section>
  );
}
