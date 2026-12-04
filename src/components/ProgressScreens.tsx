import { useEffect, useMemo, useState } from "react";
import { BookOpen, RotateCcw, Search, Target, Trophy } from "lucide-react";
import type { CardRecord } from "../game/cardTypes";
import { loadGameStatistics, loadMistakeCollection, type GameStatisticsRow } from "../db/database";
import { useGameStore } from "../game/gameStore";
import { useAppStore } from "../store/appStore";

const MODE_NAMES: Record<string, string> = {
  classic: "Классический", endless: "Бесконечный", practice: "Практика",
  hard: "Сложный", voice: "Узнай по голосу"
};

export function MistakeCollectionScreen() {
  const [cards, setCards] = useState<CardRecord[]>([]);
  const [query, setQuery] = useState("");
  const [classFilter, setClassFilter] = useState("Все классы");
  const [expansionFilter, setExpansionFilter] = useState("Все дополнения");
  const [loading, setLoading] = useState(true);
  const start = useGameStore(s => s.start);
  const setScreen = useAppStore(s => s.setScreen);

  async function refresh() {
    setLoading(true);
    try { setCards(await loadMistakeCollection()); }
    finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);

  const classes = useMemo(() => ["Все классы", ...Array.from(new Set(cards.map(c => c.cardClass))).sort()], [cards]);
  const expansions = useMemo(() => ["Все дополнения", ...Array.from(new Set(cards.map(c => c.expansion))).sort()], [cards]);
  const visible = useMemo(() => cards.filter(c =>
    (classFilter === "Все классы" || c.cardClass === classFilter) &&
    (expansionFilter === "Все дополнения" || c.expansion === expansionFilter) &&
    `${c.nameRu} ${c.expansion} ${c.aliasesRu.join(" ")}`.toLocaleLowerCase("ru").includes(query.toLocaleLowerCase("ru"))
  ), [cards, classFilter, expansionFilter, query]);

  function replay() {
    if (!visible.length) return;
    start("classic", visible);
    setScreen("play");
  }

  return <section className="content-page progress-page">
    <div className="game-head"><div><div className="eyebrow">РАБОТА НАД ОШИБКАМИ</div><h1>Коллекция ошибок</h1><p className="page-lead">Здесь собраны карты, которые не удалось угадать или которые были пропущены. После успешного повторного прохождения карта исчезнет из списка.</p></div>
      <button className="primary-button" onClick={replay} disabled={!visible.length}><RotateCcw size={16}/> Повторить показанные ({visible.length})</button>
    </div>
    <div className="progress-filters">
      <div className="catalog-search"><Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Название карты или дополнение"/></div>
      <select value={classFilter} onChange={e => setClassFilter(e.target.value)}>{classes.map(x => <option key={x}>{x}</option>)}</select>
      <select value={expansionFilter} onChange={e => setExpansionFilter(e.target.value)}>{expansions.map(x => <option key={x}>{x}</option>)}</select>
    </div>
    <div className="catalog-count"><BookOpen size={16}/> В коллекции {cards.length} · показано {visible.length}</div>
    {loading ? <div className="panel catalog-empty">Загрузка коллекции…</div> : visible.length ? <div className="catalog-list">{visible.map(card => <article className="panel catalog-card" key={card.id}>
      <div className="catalog-card-art">{card.artPath ? <img src={card.artPath} alt=""/> : "✦"}</div>
      <div className="catalog-card-info"><strong>{card.nameRu}</strong><span>{card.expansion} · {card.cardClass} · {card.cardType}</span><small>{card.manaCost} маны{card.attack !== undefined ? ` · ${card.attack}/${card.health ?? "—"}` : ""}</small><p>{card.effect || "Игровой текст не указан."}</p></div>
      <div className="mistake-actions"><span>Не угадана / пропущена</span>{card.audioPaths?.[0] && <audio controls preload="none" src={card.audioPaths[0]}/>}</div>
    </article>)}</div> : <div className="panel catalog-empty"><div className="empty-symbol">✦</div><strong>{cards.length ? "Совпадений нет" : "Коллекция пока пуста"}</strong><p>{cards.length ? "Измени поисковый запрос или фильтры." : "Ошибки и пропуски будут автоматически появляться здесь после игровых раундов."}</p></div>}
  </section>;
}

export function StatisticsScreen() {
  const [rows, setRows] = useState<GameStatisticsRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    loadGameStatistics().then(setRows).catch(() => setError("Не удалось загрузить статистику из локальной базы данных."))
      .finally(() => setLoading(false));
  }, []);
  const totals = useMemo(() => rows.reduce((a, r) => ({
    rounds: a.rounds + Number(r.rounds || 0), won: a.won + Number(r.won || 0),
    points: a.points + Number(r.points || 0), hints: a.hints + Number(r.hints || 0)
  }), { rounds: 0, won: 0, points: 0, hints: 0 }), [rows]);
  const accuracy = totals.rounds ? Math.round(totals.won / totals.rounds * 100) : 0;
  return <section className="content-page progress-page">
    <div className="game-head"><div><div className="eyebrow">ИТОГИ ПРИКЛЮЧЕНИЙ</div><h1>Статистика</h1><p className="page-lead">Сводные результаты завершённых раундов. Данные хранятся локально на этом компьютере.</p></div></div>
    {loading ? <div className="panel catalog-empty">Загрузка статистики…</div> : error ? <div className="panel catalog-empty error-text">{error}</div> : <>
      <div className="stats-overview">
        <StatTile icon={<BookOpen/>} label="Завершено раундов" value={totals.rounds}/>
        <StatTile icon={<Target/>} label="Точность ответов" value={`${accuracy}%`}/>
        <StatTile icon={<Trophy/>} label="Всего очков" value={totals.points}/>
        <StatTile icon={<BookOpen/>} label="Использовано подсказок" value={totals.hints}/>
      </div>
      <div className="panel stats-table-panel"><div className="panel-title">Результаты по режимам</div>
        {rows.length ? <div className="stats-table-wrap"><table className="stats-table"><thead><tr><th>Режим</th><th>Раунды</th><th>Угадано</th><th>Не угадано</th><th>Точность</th><th>Очки</th><th>Подсказки</th></tr></thead><tbody>{rows.map(row => { const count = Number(row.rounds || 0); const won = Number(row.won || 0); return <tr key={row.mode}><td>{MODE_NAMES[row.mode] ?? row.mode}</td><td>{count}</td><td>{won}</td><td>{Number(row.not_won || 0)}</td><td>{count ? `${Math.round(won / count * 100)}%` : "—"}</td><td>{Number(row.points || 0)}</td><td>{Number(row.hints || 0)}</td></tr>; })}</tbody></table></div> : <div className="stats-empty">Завершённых раундов пока нет. Сыграй первую партию — результаты появятся здесь.</div>}
      </div>
    </>}
  </section>;
}

function StatTile({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | number }) {
  return <div className="panel stat-tile"><span className="stat-icon">{icon}</span><small>{label}</small><strong>{value}</strong></div>;
}
