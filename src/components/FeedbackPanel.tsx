import { useMemo, useState } from "react";
import { Download, FileText, ShieldCheck, Trash2 } from "lucide-react";
import { clearErrorLog, loadRecentErrorLogs } from "../db/database";
import type { ErrorLogEntry } from "../db/database";

const APP_VERSION = "0.28.0"
const categories = [
  ["improvement", "Предложение по улучшению"],
  ["gameplay", "Замечание по игровому процессу"],
  ["card-data", "Ошибка в данных карты"],
  ["media", "Проблема изображения или озвучки"],
  ["other", "Другое"]
] as const;

function downloadJson(value: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function FeedbackPanel() {
  const [category, setCategory] = useState<(typeof categories)[number][0]>("improvement");
  const [comment, setComment] = useState("");
  const [steps, setSteps] = useState("");
  const [includeLogs, setIncludeLogs] = useState(false);
  const [preview, setPreview] = useState(false);
  const [logs, setLogs] = useState<ErrorLogEntry[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const report = useMemo(() => ({
    reportVersion: 1,
    appVersion: APP_VERSION,
    createdAt: new Date().toISOString(),
    category,
    categoryLabel: categories.find(([key]) => key === category)?.[1] ?? "Другое",
    operatingSystem: navigator.userAgent,
    steps: steps.trim(),
    comment: comment.trim(),
    technicalErrors: includeLogs ? logs : []
  }), [category, steps, comment, includeLogs, logs]);

  const preparePreview = async () => {
    setBusy(true); setMessage("");
    try {
      if (includeLogs) setLogs(await loadRecentErrorLogs(20));
      setPreview(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось прочитать журнал ошибок.");
    } finally { setBusy(false); }
  };

  const exportReport = async () => {
    setBusy(true); setMessage("");
    try {
      const currentLogs = includeLogs ? await loadRecentErrorLogs(20) : [];
      const finalReport = { ...report, technicalErrors: currentLogs };
      downloadJson(finalReport, `hgl-feedback-${new Date().toISOString().slice(0, 10)}.json`);
      setMessage("Отчёт подготовлен и сохранён через диалог загрузки. Он никуда не отправлялся.");
      setPreview(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось подготовить отчёт.");
    } finally { setBusy(false); }
  };

  const exportErrorLog = async () => {
    setBusy(true); setMessage("");
    try {
      const entries = await loadRecentErrorLogs(200);
      downloadJson({ appVersion: APP_VERSION, exportedAt: new Date().toISOString(), entries }, `hgl-error-log-${new Date().toISOString().slice(0, 10)}.json`);
      setMessage(`Подготовлен журнал: ${entries.length} записей. Файл сохранён локально.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Не удалось экспортировать журнал."); }
    finally { setBusy(false); }
  };

  const eraseErrorLog = async () => {
    if (!window.confirm("Удалить все записи локального журнала ошибок?")) return;
    setBusy(true);
    try { await clearErrorLog(); setLogs([]); setMessage("Локальный журнал ошибок очищен."); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Не удалось очистить журнал."); }
    finally { setBusy(false); }
  };

  return <section className="panel support-panel">
    <div className="backup-heading"><FileText size={20}/><div><h2>Отзывы и сообщения об ошибках</h2><p className="muted">Анонимная локальная форма. Отчёт сохраняется в файл и не отправляется автоматически.</p></div></div>
    <label className="support-field">Категория
      <select value={category} onChange={(event) => setCategory(event.target.value as typeof category)}>
        {categories.map(([key, label]) => <option value={key} key={key}>{label}</option>)}
      </select>
    </label>
    <label className="support-field">Шаги до проблемы (если применимо)
      <textarea rows={3} value={steps} onChange={(event) => setSteps(event.target.value)} placeholder="Что вы делали перед появлением проблемы?" />
    </label>
    <label className="support-field">Комментарий
      <textarea rows={4} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Опишите предложение, замечание или ошибку…" />
    </label>
    <label className="toggle-row support-consent"><span>Добавить последние 20 технических ошибок в отчёт</span><input type="checkbox" checked={includeLogs} onChange={(event) => setIncludeLogs(event.target.checked)} /></label>
    <p className="muted backup-note">В отчёт не включаются имя профиля, статистика или коллекция карт. Перед сохранением можно просмотреть содержимое.</p>
    <div className="support-actions">
      <button className="primary-button" onClick={() => void preparePreview()} disabled={busy}><ShieldCheck size={16}/> Просмотреть отчёт</button>
      <button className="secondary-button" onClick={() => void exportErrorLog()} disabled={busy}><Download size={16}/> Экспорт журнала ошибок</button>
      <button className="secondary-button danger-button" onClick={() => void eraseErrorLog()} disabled={busy}><Trash2 size={16}/> Очистить журнал</button>
    </div>
    {preview && <div className="support-preview"><h3>Предварительный просмотр</h3><pre>{JSON.stringify(report, null, 2)}</pre><div className="support-actions"><button className="primary-button" onClick={() => void exportReport()} disabled={busy}><Download size={16}/> Сохранить отчёт JSON</button><button className="secondary-button" onClick={() => setPreview(false)}>Закрыть просмотр</button></div></div>}
    {message && <p className="feedback" role="status">{message}</p>}
  </section>;
}
