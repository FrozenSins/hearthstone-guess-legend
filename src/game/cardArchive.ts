import { Unzip, UnzipInflate } from "fflate";

export interface CardArchiveContents {
  cardsJson: string;
  mediaFiles: Map<string, Uint8Array>;
}

const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED = 250 * 1024 * 1024;
const MAX_FILES = 5000;
const MAX_JSON_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

function validateArchivePath(path: string): "json" | "media" | "ignored" {
  if (!path || path.startsWith("/") || path.includes("\\") || path.includes(":") ||
      path.split("/").some(part => part === "." || part === ".." || part === "")) {
    throw new Error(`В ZIP обнаружен небезопасный путь: ${path}`);
  }
  if (path === "cards.json" || path === "catalog.json") return "json";
  if (path === "README.txt" || path === "manifest.json") return "ignored";
  if (!path.startsWith("media/") || path.length > 240) {
    throw new Error(`Неизвестный файл в ZIP: ${path}`);
  }
  const extension = path.split(".").pop()?.toLowerCase();
  if (["png", "jpg", "jpeg", "webp"].includes(extension ?? "")) return "media";
  if (["ogg", "mp3", "wav", "m4a", "aac"].includes(extension ?? "")) return "media";
  throw new Error(`Недопустимый формат медиафайла в ZIP: ${path}`);
}

function maxFileSize(path: string): number {
  if (path === "cards.json" || path === "catalog.json") return MAX_JSON_BYTES;
  const extension = path.split(".").pop()?.toLowerCase();
  return ["png", "jpg", "jpeg", "webp"].includes(extension ?? "") ? MAX_IMAGE_BYTES : MAX_AUDIO_BYTES;
}

function concatenate(chunks: Uint8Array[], length: number): Uint8Array {
  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

/** Extracts only a strict catalog ZIP layout, enforcing file-count and expansion limits while streaming. */
export function readCardArchive(input: Uint8Array): Promise<CardArchiveContents> {
  if (input.byteLength === 0 || input.byteLength > MAX_ARCHIVE_BYTES) {
    return Promise.reject(new Error("ZIP-архив пуст или превышает ограничение 100 МБ."));
  }

  return new Promise((resolve, reject) => {
    const entries = new Map<string, Uint8Array>();
    let pending = 0;
    let fileCount = 0;
    let totalBytes = 0;
    let inputFinished = false;
    let settled = false;

    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    const finishIfReady = () => {
      if (settled || !inputFinished || pending !== 0) return;
      const json = entries.get("cards.json") ?? entries.get("catalog.json");
      if (!json) {
        fail(new Error("В ZIP не найден cards.json или catalog.json."));
        return;
      }
      if (entries.has("cards.json") && entries.has("catalog.json")) {
        fail(new Error("В ZIP одновременно присутствуют cards.json и catalog.json; оставь только один файл каталога."));
        return;
      }
      let cardsJson: string;
      try {
        cardsJson = new TextDecoder("utf-8", { fatal: true }).decode(json);
      } catch {
        fail(new Error("cards.json должен быть корректным UTF-8 текстом."));
        return;
      }
      resolve({
        cardsJson,
        mediaFiles: new Map([...entries].filter(([name]) => name.startsWith("media/")))
      });
      settled = true;
    };

    const unzip = new Unzip(file => {
      if (settled || file.name.endsWith("/")) return;
      fileCount += 1;
      if (fileCount > MAX_FILES) {
        fail(new Error("В ZIP слишком много файлов (максимум 5000)."));
        file.terminate();
        return;
      }

      let kind: "json" | "media" | "ignored";
      try {
        kind = validateArchivePath(file.name);
      } catch (error) {
        fail(error instanceof Error ? error : new Error("Недопустимый путь в ZIP."));
        file.terminate();
        return;
      }
      if (kind === "ignored") {
        // Skip optional documentation/manifest files without expanding them.
        return;
      }
      if (file.originalSize !== undefined && file.originalSize > maxFileSize(file.name)) {
        fail(new Error(`Файл ${file.name} превышает допустимый размер.`));
        file.terminate();
        return;
      }

      pending += 1;
      let fileBytes = 0;
      const chunks: Uint8Array[] = [];
      file.ondata = (error, chunk, final) => {
        if (settled) return;
        if (error) {
          fail(new Error(`Не удалось распаковать ${file.name}.`));
          return;
        }
        if (chunk?.length) {
          fileBytes += chunk.length;
          totalBytes += chunk.length;
          if (fileBytes > maxFileSize(file.name) || totalBytes > MAX_TOTAL_UNCOMPRESSED) {
            fail(new Error("Содержимое ZIP превышает ограничения по размеру."));
            file.terminate();
            return;
          }
          chunks.push(chunk);
        }
        if (final) {
          entries.set(file.name, concatenate(chunks, fileBytes));
          pending -= 1;
          finishIfReady();
        }
      };
      try {
        file.start();
      } catch {
        pending -= 1;
        fail(new Error(`Неподдерживаемый метод сжатия файла ${file.name}.`));
      }
    });

    unzip.register(UnzipInflate);
    try {
      unzip.push(input, true);
      inputFinished = true;
      finishIfReady();
    } catch {
      fail(new Error("Файл не является корректным ZIP-архивом."));
    }
  });
}
