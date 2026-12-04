import { addErrorLogEntry } from "../db/database";

let detachListeners: (() => void) | null = null;

function describeReason(reason: unknown): string {
  if (reason instanceof Error) return `${reason.name}: ${reason.message}`;
  if (typeof reason === "string") return reason;
  try { return JSON.stringify(reason) ?? String(reason); }
  catch { return String(reason); }
}

export function registerGlobalErrorLogging(): () => void {
  if (detachListeners) return detachListeners;

  const onError = (event: ErrorEvent) => {
    void addErrorLogEntry({
      type: "window.error",
      message: event.message || "Неизвестная ошибка интерфейса",
      details: event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : ""
    }).catch((error) => console.error("Не удалось записать журнал ошибки:", error));
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    void addErrorLogEntry({
      type: "unhandledrejection",
      message: describeReason(event.reason),
      details: event.reason instanceof Error ? event.reason.stack ?? "" : ""
    }).catch((error) => console.error("Не удалось записать журнал ошибки:", error));
  };

  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  detachListeners = () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
    detachListeners = null;
  };
  return detachListeners;
}
