import { useEffect, useMemo, useState } from 'react';
import { appDataDir, join } from '@tauri-apps/api/path';
import { convertFileSrc } from '@tauri-apps/api/core';
import { BaseDirectory, mkdir, writeFile } from '@tauri-apps/plugin-fs';
import { BookOpen, FileUp, Search, ShieldCheck } from 'lucide-react';
import type { CardRecord } from '../game/cardTypes';
import { loadImportedCards, saveImportedCards } from '../db/database';
import { canCommitCardImport, parseCardImport, verifyCardMedia, type ImportReport } from '../game/cardImport';
import { buildCatalogSearchIndex, filterCatalogIndex, paginateCatalog } from '../game/catalogIndex';
import { readCardArchive } from '../game/cardArchive';

export function CatalogScreen() {
  const [cards, setCards] = useState<CardRecord[]>([]);
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('Все классы');
  const [status, setStatus] = useState('Загрузка каталога…');
  const [report, setReport] = useState<ImportReport | null>(null);
  const [page, setPage] = useState(0);
  const pageSize = 100;
  useEffect(() => { loadImportedCards().then(rows => { setCards(rows); setStatus(rows.length ? `В локальной базе: ${rows.length} карт` : 'Каталог пока пуст. Импортируй JSON с карточными данными.'); }).catch(() => setStatus('Не удалось прочитать локальный каталог.')); }, []);
  const classes = useMemo(() => ['Все классы', ...Array.from(new Set(cards.map(c => c.cardClass))).sort()], [cards]);
  const searchIndex = useMemo(() => buildCatalogSearchIndex(cards), [cards]);
  const visible = useMemo(() => filterCatalogIndex(searchIndex, classFilter, query), [searchIndex, classFilter, query]);
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const pageCards = useMemo(() => paginateCatalog(visible, currentPage, pageSize), [visible, currentPage]);
  async function refreshCatalog(count: number, rejected: number) {
    const refreshed = await loadImportedCards();
    setCards(refreshed);
    setPage(0);
    setStatus('Каталог полностью заменён. Импортировано: ' + count + '. Отклонено: ' + rejected + '.');
  }

  async function importJsonFile(file: File) {
    setStatus('Проверка JSON и локальных медиафайлов…');
    const parsed = parseCardImport(await file.text());
    const checked = await verifyCardMedia(parsed, async path => {
      const response = await fetch(path, { method: 'HEAD', cache: 'no-store' });
      return response.ok;
    });
    setReport(checked);
    if (!canCommitCardImport(checked)) {
      setStatus(checked.accepted > 0
        ? 'Импорт отменён: проверку прошли ' + checked.accepted + ' карт, но ' + checked.rejected + ' записей содержат ошибки. Текущий каталог сохранён без изменений.'
        : 'Импорт не выполнен: нет записей с доступными ресурсами и корректными данными. Текущий каталог сохранён.');
      return;
    }
    await saveImportedCards(checked.cards);
    await refreshCatalog(checked.accepted, checked.rejected);
  }

  async function importZipFile(file: File) {
    setStatus('Проверка ZIP-архива, карточных данных и медиафайлов…');
    const archive = await readCardArchive(new Uint8Array(await file.arrayBuffer()));
    const availableMediaPaths = new Set([...archive.mediaFiles.keys()].map(path => './' + path));
    const parsed = parseCardImport(archive.cardsJson, { availableMediaPaths });
    const checked = await verifyCardMedia(parsed, async () => true);
    setReport(checked);
    if (!canCommitCardImport(checked)) {
      setStatus(checked.accepted > 0
        ? 'Импорт отменён: проверку прошли ' + checked.accepted + ' карт, но ' + checked.rejected + ' записей содержат ошибки. Текущий каталог сохранён без изменений.'
        : 'Импорт не выполнен: ZIP не содержит полного набора корректных карточных данных и ресурсов.');
      return;
    }

    const packageFolder = 'card-catalog/import-' + Date.now();
    const dataDirectory = await appDataDir();
    for (const [archivePath, bytes] of archive.mediaFiles) {
      const relativePath = packageFolder + '/' + archivePath;
      const parentDirectory = relativePath.slice(0, relativePath.lastIndexOf('/'));
      await mkdir(parentDirectory, { baseDir: BaseDirectory.AppData, recursive: true });
      await writeFile(relativePath, bytes, { baseDir: BaseDirectory.AppData });
    }

    const storedCards = await Promise.all(checked.cards.map(async card => {
      const artPath = card.artPath
        ? convertFileSrc(await join(dataDirectory, packageFolder, card.artPath.slice(2)))
        : undefined;
      const audioPaths = card.audioPaths
        ? await Promise.all(card.audioPaths.map(async path =>
            convertFileSrc(await join(dataDirectory, packageFolder, path.slice(2)))))
        : undefined;
      return { ...card, artPath, audioPaths };
    }));
    await saveImportedCards(storedCards);
    await refreshCatalog(checked.accepted, checked.rejected);
  }

  async function importFile(file?: File) {
    if (!file) return;
    try {
      if (file.name.toLowerCase().endsWith('.zip')) await importZipFile(file);
      else await importJsonFile(file);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Неизвестная ошибка импорта.';
      setStatus('Не удалось обновить каталог: ' + message + ' Текущий каталог сохранён без изменений.');
    }
  }
  return <section className="content-page catalog-page">
    <div className="game-head"><div><div className="eyebrow">ЛОКАЛЬНАЯ КОЛЛЕКЦИЯ</div><h1>Каталог легендарных карт</h1><p className="page-lead">Данные хранятся на этом компьютере. Обычные режимы работают с картами без озвучки; режим «Узнай по голосу» использует только карты с проверенной русской репликой.</p></div></div>
    <div className="panel catalog-import"><div className="panel-title"><FileUp size={18}/> Импорт карточной базы</div><p className="muted">Выбери JSON-файл или ZIP-архив. Для ZIP положи в корень cards.json, а изображения и аудио — в папку media/; пути в JSON должны начинаться с ./media/. Архив проверяется целиком до замены локального каталога, а медиафайлы сохраняются в папку данных приложения.</p><label className="primary-button file-pick">Выбрать JSON или ZIP<input type="file" accept="application/json,.json,application/zip,.zip" onChange={e => { void importFile(e.target.files?.[0]); e.currentTarget.value = ''; }}/></label><span className="catalog-status">{status}</span>
      {report && <div className="import-report"><strong>Результат проверки: принято {report.accepted}, отклонено {report.rejected}</strong>{report.issues.slice(0, 12).map((issue, i) => <p key={`${issue.index}-${issue.field}-${i}`}>Строка {issue.index < 0 ? '—' : issue.index + 1} · {issue.cardId ?? 'без ID'} · {issue.field}: {issue.message}</p>)}{report.issues.length > 12 && <small>Показаны первые 12 замечаний из {report.issues.length}.</small>}</div>}
    </div>
    <div className="catalog-toolbar"><div className="catalog-search"><Search size={17}/><input value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} placeholder="Поиск по названию, дополнению или псевдониму"/></div><select value={classFilter} onChange={e => { setClassFilter(e.target.value); setPage(0); }}>{classes.map(c => <option key={c}>{c}</option>)}</select></div>
    <div className="catalog-count"><BookOpen size={16}/> Показано {visible.length} из {cards.length}</div>
    {visible.length ? <><div className="catalog-list">{pageCards.map(card => <article className="panel catalog-card" key={card.id}><div className="catalog-card-art">{card.artPath ? <img src={card.artPath} alt=""/> : "✦"}</div><div className="catalog-card-info"><strong>{card.nameRu}</strong><span>{card.expansion} · {card.cardClass} · {card.cardType}</span><small>{card.manaCost} маны{card.cardType === 'Оружие' ? ` · ${card.attack ?? '—'} атаки · ${card.durability ?? '—'} прочности` : card.cardType === 'Герой' ? ` · ${card.health ?? '—'} здоровья · ${card.armor ?? 0} брони` : card.attack !== undefined || card.health !== undefined ? ` · ${card.attack ?? '—'}/${card.health ?? '—'}` : ''}</small><p>{card.effect || 'Игровой текст не указан.'}</p></div><div className="audio-state"><ShieldCheck size={16}/><small>{card.audioVerified ? 'Голос проверен' : 'Голос не проверен'}</small><small>{card.playable ? 'Доступна в игре' : 'Только справочно'}</small>{card.audioPaths?.[0] && <audio className="catalog-audio" controls preload="none" src={card.audioPaths[0]}/>}</div></article>)}</div><div className="catalog-pagination"><span>Страница {currentPage + 1} из {pageCount} · по {pageSize} карт</span><div><button type="button" disabled={currentPage === 0} onClick={() => setPage(p => Math.max(0, p - 1))}>Назад</button><button type="button" disabled={currentPage >= pageCount - 1} onClick={() => setPage(p => Math.min(pageCount - 1, p + 1))}>Далее</button></div></div></> : <div className="panel catalog-empty"><div className="empty-symbol">✦</div><strong>{cards.length ? 'Ничего не найдено' : 'Каталог ещё не загружен'}</strong><p>{cards.length ? 'Измени поисковый запрос или фильтр класса.' : 'Тестовые технические записи не считаются настоящими картами. Добавь подготовленный JSON-каталог.'}</p></div>}
  </section>;
}
