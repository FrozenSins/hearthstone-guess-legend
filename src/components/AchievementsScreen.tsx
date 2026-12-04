import { useEffect, useMemo, useState } from "react";
import { Award, CheckCircle2, LockKeyhole, Sparkles, Trophy } from "lucide-react";
import { loadAchievements } from "../db/database";
import type { AchievementView } from "../achievements/definitions";

const REWARD_NAMES = { badge: "Значок", title: "Звание", frame: "Рамка", background: "Фон" } as const;

export function AchievementsScreen() {
  const [items, setItems] = useState<AchievementView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    loadAchievements().then(setItems)
      .catch(() => setError("Не удалось загрузить достижения из локальной базы данных."))
      .finally(() => setLoading(false));
  }, []);

  const unlockedCount = useMemo(() => items.filter(item => item.unlocked).length, [items]);
  const percent = items.length ? Math.round(unlockedCount / items.length * 100) : 0;

  return <section className="content-page achievements-page">
    <div className="game-head">
      <div><div className="eyebrow">ПУТЬ К МАСТЕРСТВУ</div><h1>Достижения</h1>
        <p className="page-lead">Выполняй игровые испытания, открывай косметические награды и собирай собственную коллекцию отличий. Все результаты сохраняются локально.</p>
      </div>
    </div>
    <div className="panel achievements-summary">
      <div className="achievement-summary-icon"><Trophy size={26}/></div>
      <div className="achievement-summary-copy"><strong>Открыто {unlockedCount} из {items.length || 10} достижений</strong>
        <div className="xp-track"><span style={{ width: `${percent}%` }}/></div>
        <small>{percent}% общего пути пройдено</small>
      </div>
      <div className="achievement-summary-percent">{percent}%</div>
    </div>
    {loading ? <div className="panel catalog-empty">Загрузка достижений…</div> : error ?
      <div className="panel catalog-empty error-text">{error}</div> :
      <div className="achievement-grid">{items.map(item => <article className={`panel achievement-card ${item.unlocked ? "unlocked" : "locked"}`} key={item.id}>
        <div className="achievement-card-top">
          <div className="achievement-emblem">{item.icon}</div>
          <span className={`achievement-state ${item.unlocked ? "earned" : "pending"}`}>
            {item.unlocked ? <><CheckCircle2 size={13}/> Получено</> : <><LockKeyhole size={12}/> Не открыто</>}
          </span>
        </div>
        <h2>{item.title}</h2>
        <p>{item.description}</p>
        <div className="achievement-progress-line"><span style={{ width: `${Math.round(item.progress / item.target * 100)}%` }}/></div>
        <div className="achievement-progress-text"><span>Прогресс</span><strong>{item.progress.toLocaleString("ru-RU")} / {item.target.toLocaleString("ru-RU")}</strong></div>
        <div className="achievement-reward"><Award size={15}/><span><small>{REWARD_NAMES[item.rewardType]}</small><strong>{item.reward}</strong></span></div>
        {item.unlocked && item.unlockedAt && <small className="achievement-date">Открыто: {new Date(item.unlockedAt.replace(" ", "T") + (item.unlockedAt.endsWith("Z") ? "" : "Z")).toLocaleDateString("ru-RU")}</small>}
      </article>)}</div>}
    <div className="achievement-footnote"><Sparkles size={15}/> Полученные награды можно экипировать в разделе «Профиль». Косметика не влияет на игровые характеристики.</div>
  </section>;
}
