import { useState } from "react";
import { compareVersions, formatBytes, parseUpdateManifest, type UpdateManifest } from "../updates/updateManifest";

const CURRENT_VERSION = "0.28.0";
const MANIFEST_URL = import.meta.env.VITE_UPDATE_MANIFEST_URL?.trim() ?? "";

type CheckState = "idle" | "checking" | "current" | "available" | "error" | "unconfigured";

export function UpdatePanel() {
  const [state, setState] = useState<CheckState>("idle");
  const [manifest, setManifest] = useState<UpdateManifest | null>(null);
  const [message, setMessage] = useState("");

  async function checkUpdates() {
    if (!MANIFEST_URL) {
      setState("unconfigured");
      setMessage("Сервер обновлений ещё не настроен. Проверка станет доступна после публикации HTTPS-манифеста и настройки подписи установщика.");
      return;
    }
    setState("checking"); setMessage(""); setManifest(null);
    try {
      const response = await fetch(MANIFEST_URL, { cache: "no-store", headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(`Сервер вернул ошибку ${response.status}.`);
      const parsed = parseUpdateManifest(await response.json());
      if (compareVersions(parsed.version, CURRENT_VERSION) > 0) {
        setManifest(parsed); setState("available");
      } else {
        setState("current"); setMessage("Установлена последняя доступная версия.");
      }
    } catch (error) {
      setState("error");
      setMessage(error instanceof Error ? error.message : "Не удалось проверить обновления.");
    }
  }

  function confirmDownload() {
    if (!manifest) return;
    const accepted = window.confirm(`Скачать обновление ${manifest.version} размером ${formatBytes(manifest.sizeBytes)}?\n\nПосле загрузки потребуется закрыть игру и запустить установщик вручную.`);
    if (accepted) window.open(manifest.downloadUrl, "_blank", "noopener,noreferrer");
  }

  return <section className="panel update-panel">
    <h2>Обновления приложения</h2>
    <p className="muted">Текущая версия: {CURRENT_VERSION}. Интернет используется только при нажатии кнопки проверки.</p>
    <button className="secondary-button" onClick={() => void checkUpdates()} disabled={state === "checking"}>
      {state === "checking" ? "Проверка…" : "Проверить обновления"}
    </button>
    {message && <p className={`feedback ${state === "error" ? "error-text" : "muted"}`} role="status">{message}</p>}
    {manifest && state === "available" && <div className="update-details">
      <h3>Доступна версия {manifest.version}</h3>
      <p className="muted">Дата выпуска: {new Date(manifest.publishedAt).toLocaleDateString("ru-RU")} · Размер: {formatBytes(manifest.sizeBytes)}</p>
      <ul>{manifest.notes.map((note, index) => <li key={`${index}-${note}`}>{note}</li>)}</ul>
      <p className="muted">Контрольная сумма SHA-256: <code>{manifest.sha256}</code></p>
      <button className="primary-button" onClick={confirmDownload}>Скачать обновление</button>
    </div>}
  </section>;
}
