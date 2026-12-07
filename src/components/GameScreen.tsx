import { useEffect, useMemo, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ArrowLeft, ArrowRight, CheckCircle2, HelpCircle, SkipForward, XCircle } from "lucide-react";
import { useAppStore } from "../store/appStore";
import { useGameStore } from "../game/gameStore";
import { recordFinishedRound, saveActiveGame } from "../db/database";
import type { HintType } from "../game/cardTypes";
const hints: { id: HintType; label: string }[] = [
  { id: "stats", label: "Характеристики" }, { id: "effect", label: "Эффект" }, { id: "flavour", label: "Описание" }
];
export function GameScreen() {
  const setScreen = useAppStore(s => s.setScreen);
  const game = useGameStore();
  const [input, setInput] = useState("");
  const [exitDialogOpen, setExitDialogOpen] = useState(false);
  const [exitError, setExitError] = useState("");
  const [closeRequested, setCloseRequested] = useState(false);
  useEffect(() => {
    const requestExit = () => { setCloseRequested(true); setExitError(""); setExitDialogOpen(true); };
    window.addEventListener("game-exit-requested", requestExit);
    return () => window.removeEventListener("game-exit-requested", requestExit);
  }, []);
  const round = game.round;
  const card = round ? game.cards.find(x => x.id === round.cardId) : undefined;
  const voiceSrc = useMemo(() => { const paths = card?.audioPaths ?? []; return paths.length ? paths[Math.floor(Math.random() * paths.length)] : undefined; }, [card?.id, game.index, game.completed]);
  if (!round || !card) return <section className="content-page empty-page"><div className="empty-symbol">✦</div><div className="eyebrow">ИГРОВОЙ КАТАЛОГ ПУСТ</div><h1>Раунды завершены</h1><p className="page-lead">Все карты текущей колоды пройдены. Чтобы сыграть ещё раз, вернись в меню и начни новую сессию. Для пополнения колоды импортируй проверенные записи в разделе «Каталог карт».</p><button className="primary-button" onClick={() => { game.reset(); setScreen("home"); }}>В главное меню</button></section>;
  const finished = round.status !== "playing";
  const fogLevel = finished ? 3 : Math.min(3, round.mistakes.length);
  const modeNames = { classic: "Классический", endless: "Бесконечный", practice: "Практика", hard: "Сложный", voice: "Узнай по голосу" };
  const submit = () => { if (input.trim() && !finished) { game.answer(input); setInput(""); } };
  const hintValue = (type: HintType) => {
    if (type === "effect") return card.effect;
    if (type === "flavour") return card.flavourText;
    if (card.cardType === "Оружие") return `${card.manaCost} маны · атака ${card.attack ?? "—"} · прочность ${card.durability ?? "—"}`;
    if (card.cardType === "Герой") return `${card.manaCost} маны · здоровье ${card.health ?? "—"} · броня ${card.armor ?? 0}`;
    if (card.attack !== undefined || card.health !== undefined) return `${card.manaCost} маны · ${card.attack ?? "—"}/${card.health ?? "—"}`;
    return `${card.manaCost} маны`;
  };
  return <section className="content-page game-page">
    <div className="game-head"><div><div className="eyebrow">{modeNames[game.mode].toUpperCase()} · ТЕХНИЧЕСКИЙ ПРОТОТИП</div><h1>Угадай легенду</h1><p className="page-lead">Раунд {game.index + 1} из {game.order.length} · Завершено: {game.completed}</p></div><button className="secondary-button back-button" onClick={() => { setExitError(""); setExitDialogOpen(true); }}><ArrowLeft size={16}/> В меню</button></div>
    <div className="game-layout"><div className="game-main panel">
      <div className={`card-placeholder ${card.artPath ? "has-art" : ""} ${game.mode === "voice" && !finished ? "voice-hidden" : ""}`}>
        {card.artPath && <div className={`card-art-frame fog-${fogLevel}`}><img src={card.artPath} alt={finished ? card.nameRu : "Иллюстрация карты скрыта"} /></div>}
        {!card.artPath && <div className="card-seal">✦</div>}
        <div className="eyebrow">{game.mode === "voice" ? "УЗНАЙ ПО ГОЛОСУ" : "ЛЕГЕНДАРНАЯ КАРТА"}</div><h2>{finished ? card.nameRu : "Кто это?"}</h2><p>{finished ? "Карта раскрыта" : game.mode === "voice" ? "Изображение скрыто до конца раунда" : "Вспомни название карты"}</p>
        {!card.artPath && <div className="card-placeholder-foot">ИЛЛЮСТРАЦИЯ НЕ ДОБАВЛЕНА</div>}
      </div>
      <div className="voice-player panel"><div><strong>Голос при розыгрыше</strong><small>{voiceSrc ? "Проверенная русская реплика · можно слушать повторно" : "Аудиофайл не подключён"}</small></div>{voiceSrc ? <audio controls preload="none" src={voiceSrc}>Ваш браузер не поддерживает воспроизведение аудио.</audio> : <span className="muted">Нет файла</span>}</div>
      <div className="answer-area"><label htmlFor="answer">Твой ответ</label><div className="answer-line"><input id="answer" value={input} disabled={finished} placeholder="Введи русское название карты…" onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter") submit(); }}/><button className="primary-button" disabled={finished || !input.trim()} onClick={submit}>Ответить</button></div>
      <div className="attempts"><span>{game.mode === "practice" ? `Ошибки: ${round.mistakes.length} · без ограничения` : `Ошибки: ${round.mistakes.length}/3`}</span>{game.mode !== "practice" && <div className="attempt-dots">{[0,1,2].map(n => <i key={n} className={n < round.mistakes.length ? "used" : ""}/>)}</div>}</div>
      {round.mistakes.length > 0 && !finished && <p className="feedback error-text">Неверный ответ. Попробуй ещё раз.</p>}
      {finished && <div className={`result-banner ${round.status}`}>{round.status === "won" ? <CheckCircle2/> : <XCircle/>}<div><strong>{round.status === "won" ? "Верно!" : round.status === "skipped" ? "Раунд пропущен" : "Попытки закончились"}</strong><small>Правильный ответ: {card.nameRu} · Очки: {round.score}</small></div></div>}</div>
    </div><aside className="game-side"><section className="panel"><div className="panel-title"><HelpCircle size={17}/> Подсказки</div>{game.mode === "voice" ? <p className="muted">В этом режиме доступна только русская реплика карты — без текстовых подсказок.</p> : <><p className="muted">Каждая подсказка открывается один раз и влияет на итоговые очки.</p>
      {hints.map(h => <div className="hint-block" key={h.id}><button className="hint-button" disabled={finished || game.mode === "hard" || round.usedHints.includes(h.id)} onClick={() => game.hint(h.id)}><span>{h.label}</span><small>{round.usedHints.includes(h.id) ? "Открыта" : "Открыть"}</small></button>{round.usedHints.includes(h.id) && <div className="hint-detail">{hintValue(h.id)}</div>}</div>)}{game.mode === "hard" && <p className="muted">В сложном режиме подсказки отключены.</p>}</>}</section>
      <section className="panel"><div className="panel-title">Правила раунда</div><div className="info-row"><span>Попытки</span><strong>3</strong></div><div className="info-row"><span>Максимум очков</span><strong>100</strong></div><div className="info-row"><span>Штраф за ошибку</span><strong>−30</strong></div><button className="skip-button" disabled={finished} onClick={game.skip}><SkipForward size={15}/> Пропустить карту</button></section></aside></div>
    {finished && <div className="next-row"><button className="primary-button" onClick={() => { game.next(); setInput(""); }}>Следующая карта <ArrowRight size={17}/></button></div>}
    {exitDialogOpen && <div className="resume-overlay" role="dialog" aria-modal="true" aria-labelledby="exit-title">
      <div className="resume-dialog panel">
        <div className="eyebrow">ЗАВЕРШЕНИЕ ИГРЫ</div>
        <h2 id="exit-title">Покинуть текущий раунд?</h2>
        <p>Прогресс раунда сохраняется автоматически. Можно вернуться к нему позже или завершить карту как неугаданную.</p>
        {exitError && <p className="feedback error-text">{exitError}</p>}
        <div className="resume-actions">
          <button className="primary-button" onClick={async () => {
            try {
              const state = useGameStore.getState();
              if (state.round) await saveActiveGame({ sessionId: state.sessionId, mode: state.mode, cards: state.cards, order: state.order, index: state.index, round: state.round, completed: state.completed });
              setExitDialogOpen(false);
              if (closeRequested) await getCurrentWindow().close(); else setScreen("home");
            } catch { setExitError("Не удалось сохранить раунд. Попробуй ещё раз."); }
          }}>Сохранить и выйти</button>
          <button className="secondary-button" onClick={() => { setExitDialogOpen(false); setCloseRequested(false); }}>Продолжить игру</button>
          {!finished && <button className="secondary-button danger-action" onClick={async () => {
            try {
              game.skip();
              const state = useGameStore.getState();
              const skippedRound = state.round;
              const skippedCard = skippedRound && state.cards.find(item => item.id === skippedRound.cardId);
              if (skippedRound && skippedCard) {
                await recordFinishedRound(state.sessionId, state.mode, skippedCard, skippedRound, state.completed);
                await saveActiveGame({ sessionId: state.sessionId, mode: state.mode, cards: state.cards, order: state.order, index: state.index, round: skippedRound, completed: state.completed });
              }
              setExitDialogOpen(false);
              if (closeRequested) await getCurrentWindow().close(); else setScreen("home");
            } catch { setExitError("Не удалось завершить раунд и сохранить результат."); }
          }}>Завершить раунд и выйти</button>}
        </div>
      </div>
    </div>}
  </section>;
}
