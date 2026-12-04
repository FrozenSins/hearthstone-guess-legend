import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, Check, Crown, Shield, Sparkles, Star, Trophy, Upload, UserRound } from "lucide-react";
import { loadAchievements, loadPlayerProfile, loadTotalXp, savePlayerProfile } from "../db/database";
import type { AchievementView } from "../achievements/definitions";
import { AVATAR_PRESETS, DEFAULT_PROFILE, type PlayerProfile } from "../profile/profileTypes";
import { getProgression } from "../profile/progression";

export function ProfileScreen() {
  const [profile, setProfile] = useState<PlayerProfile>(DEFAULT_PROFILE);
  const [totalXp, setTotalXp] = useState(0);
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState(AVATAR_PRESETS[0]);
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [achievements, setAchievements] = useState<AchievementView[]>([]);
  const [equippedTitle, setEquippedTitle] = useState<string | null>(null);
  const [equippedFrame, setEquippedFrame] = useState<string | null>(null);
  const [equippedBackground, setEquippedBackground] = useState<string | null>(null);
  const [featuredBadge, setFeaturedBadge] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    Promise.all([loadPlayerProfile(), loadTotalXp(), loadAchievements()]).then(([saved, xp, earned]) => {
      setAchievements(earned);
      if (saved) {
        setProfile(saved); setName(saved.displayName); setAvatar(saved.avatar);
        setAvatarDataUrl(saved.avatarDataUrl);
        setEquippedTitle(saved.equippedTitle ?? null);
        setEquippedFrame(saved.equippedFrame ?? null);
        setEquippedBackground(saved.equippedBackground ?? null);
        setFeaturedBadge(saved.featuredBadge ?? null);
      }
      setTotalXp(xp);
    }).catch(() => setMessage("Не удалось загрузить профиль. Проверь локальную базу данных."))
      .finally(() => setLoading(false));
  }, []);

  const progression = useMemo(() => getProgression(totalXp), [totalXp]);
  const progressPercent = Math.min(100, Math.round(progression.currentLevelXp / progression.nextLevelXp * 100));
  const isNewProfile = !profile.displayName;
  const unlocked = achievements.filter(item => item.unlocked);
  const titles = unlocked.filter(item => item.rewardType === "title");
  const frames = unlocked.filter(item => item.rewardType === "frame");
  const backgrounds = unlocked.filter(item => item.rewardType === "background");
  const badges = unlocked.filter(item => item.rewardType === "badge");
  const selectedTitle = titles.find(item => item.id === equippedTitle);
  const selectedFrame = frames.find(item => item.id === equippedFrame);
  const selectedBackground = backgrounds.find(item => item.id === equippedBackground);
  const selectedBadge = badges.find(item => item.id === featuredBadge);

  async function save() {
    const cleanName = name.trim().replace(/\s+/g, " ");
    if (!cleanName) { setMessage("Укажи имя профиля — оно не может быть пустым."); return; }
    if (cleanName.length > 24) { setMessage("Имя профиля должно содержать не более 24 символов."); return; }
    setSaving(true); setMessage("");
    const now = new Date().toISOString();
    const next: PlayerProfile = {
      displayName: cleanName, avatar, avatarDataUrl,
      createdAt: profile.createdAt || now, updatedAt: now,
      equippedTitle, equippedFrame, equippedBackground, featuredBadge
    };
    try {
      await savePlayerProfile(next); setProfile(next); setMessage("Профиль сохранён на этом компьютере.");
    } catch { setMessage("Не удалось сохранить профиль. Попробуй ещё раз."); }
    finally { setSaving(false); }
  }

  function chooseAvatarFile(file?: File) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setMessage("Поддерживаются только JPG, PNG и WebP."); return;
    }
    if (file.size > 2 * 1024 * 1024) { setMessage("Размер аватара не должен превышать 2 МБ."); return; }
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      const sx = Math.floor((image.naturalWidth - side) / 2);
      const sy = Math.floor((image.naturalHeight - side) / 2);
      const canvas = document.createElement("canvas");
      canvas.width = 512; canvas.height = 512;
      const context = canvas.getContext("2d");
      if (!context) { setMessage("Не удалось обработать изображение."); return; }
      context.drawImage(image, sx, sy, side, side, 0, 0, 512, 512);
      const outputType = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
      setAvatarDataUrl(canvas.toDataURL(outputType, 0.9));
      setMessage("Аватар обрезан до квадрата и выбран. Не забудь сохранить профиль.");
    };
    image.onerror = () => { URL.revokeObjectURL(objectUrl); setMessage("Не удалось открыть изображение."); };
    image.src = objectUrl;
  }

  if (loading) return <section className="content-page"><div className="panel catalog-empty">Загрузка профиля…</div></section>;

  return <section className="content-page profile-page">
    <div className="game-head"><div><div className="eyebrow">ТВОЯ ЛЕГЕНДА</div><h1>{isNewProfile ? "Создание профиля" : "Профиль игрока"}</h1><p className="page-lead">Имя, оформление, уровень и звание сохраняются локально на этом компьютере.</p></div></div>
    {isNewProfile && <div className="profile-welcome panel"><Sparkles size={20}/><div><strong>Добро пожаловать в библиотеку легенд!</strong><p>Перед началом приключения создай профиль. Имя можно будет изменить позднее.</p></div></div>}
    <div className="profile-layout">
      <div className="panel profile-identity">
        <div className={`profile-avatar-preview ${selectedFrame ? `frame-${selectedFrame.id}` : ""}`}>
          {avatarDataUrl ? <img src={avatarDataUrl} alt="Аватар профиля"/> : <span>{avatar}</span>}
          <button type="button" className="avatar-upload-button" onClick={() => fileRef.current?.click()} title="Загрузить аватар"><Camera size={16}/></button>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => chooseAvatarFile(e.target.files?.[0])}/>
        </div>
        <div className={`profile-cosmetic-preview ${selectedBackground ? `background-${selectedBackground.id}` : ""}`}>
          <span>{selectedBadge?.icon ?? "✦"}</span>
          <strong>{selectedTitle?.reward.replace(/^Звание\s*/, "") ?? progression.rank}</strong>
        </div>
        <div className="eyebrow">ИМЯ И АВАТАР</div>
        <label className="profile-field-label" htmlFor="profile-name">Имя игрока</label>
        <input id="profile-name" className="profile-name-input" value={name} maxLength={24} onChange={e => setName(e.target.value)} placeholder="Например, Искатель легенд"/>
        <div className="profile-field-label">Готовые аватары</div>
        <div className="avatar-presets">{AVATAR_PRESETS.map(item => <button type="button" key={item} className={`avatar-preset ${avatar === item && !avatarDataUrl ? "selected" : ""}`} onClick={() => { setAvatar(item); setAvatarDataUrl(null); }}>{item}</button>)}</div>
        <button type="button" className="secondary-button avatar-upload-wide" onClick={() => fileRef.current?.click()}><Upload size={15}/> Загрузить JPG / PNG / WebP</button>
        <div className="profile-cosmetics">
          <div className="eyebrow">ОФОРМЛЕНИЕ ПРОФИЛЯ</div>
          <label className="profile-field-label" htmlFor="equip-title">Звание</label>
          <select id="equip-title" className="profile-name-input" value={equippedTitle ?? ""} onChange={e => setEquippedTitle(e.target.value || null)}>
            <option value="">Автоматическое звание по уровню</option>
            {titles.map(item => <option key={item.id} value={item.id}>{item.reward.replace(/^Звание\s*/, "")}</option>)}
          </select>
          <label className="profile-field-label" htmlFor="equip-frame">Рамка</label>
          <select id="equip-frame" className="profile-name-input" value={equippedFrame ?? ""} onChange={e => setEquippedFrame(e.target.value || null)}>
            <option value="">Стандартная рамка</option>
            {frames.map(item => <option key={item.id} value={item.id}>{item.reward.replace(/^Рамка\s*/, "")}</option>)}
          </select>
          <label className="profile-field-label" htmlFor="equip-background">Фон</label>
          <select id="equip-background" className="profile-name-input" value={equippedBackground ?? ""} onChange={e => setEquippedBackground(e.target.value || null)}>
            <option value="">Стандартный фон</option>
            {backgrounds.map(item => <option key={item.id} value={item.id}>{item.reward.replace(/^Фон\s*/, "")}</option>)}
          </select>
          <label className="profile-field-label" htmlFor="equip-badge">Значок профиля</label>
          <select id="equip-badge" className="profile-name-input" value={featuredBadge ?? ""} onChange={e => setFeaturedBadge(e.target.value || null)}>
            <option value="">Без выбранного значка</option>
            {badges.map(item => <option key={item.id} value={item.id}>{item.reward.replace(/^Значок\s*/, "")}</option>)}
          </select>
          {!unlocked.length && <p className="profile-cosmetics-empty">Пока нет открытых косметических наград. Выполняй достижения, чтобы получить первые варианты оформления.</p>}
          {!!unlocked.length && <p className="profile-cosmetics-empty">Доступно наград: {unlocked.length}. Выбери оформление и сохрани профиль.</p>}
        </div>
        <button type="button" className="primary-button profile-save" onClick={() => void save()} disabled={saving}><Check size={16}/>{saving ? "Сохранение…" : "Сохранить профиль"}</button>
        {message && <p className="profile-message">{message}</p>}
      </div>
      <div className="profile-progression">
        <div className="panel profile-rank-card">
          <div className="rank-card-top"><div><div className="eyebrow">ТЕКУЩЕЕ ЗВАНИЕ</div><h2>{selectedTitle?.reward.replace(/^Звание\s*/, "") ?? progression.rank}</h2><p>{profile.displayName || "Новый искатель"}</p></div><div className="rank-emblem"><Crown size={34}/><span>УР. {progression.level}</span>{selectedBadge && <small className="equipped-badge">{selectedBadge.icon} {selectedBadge.title}</small>}</div></div>
          <div className="xp-heading"><span>Опыт до следующего уровня</span><strong>{progression.currentLevelXp} / {progression.nextLevelXp} XP</strong></div>
          <div className="xp-track"><span style={{ width: `${progressPercent}%` }}/></div>
          <div className="xp-footer"><span>Всего опыта: {progression.totalXp} XP</span><span>{progression.nextRank ? `Следующее звание: ${progression.nextRank}` : "Высшее звание достигнуто"}</span></div>
        </div>
        <div className="profile-benefits-grid">
          <div className="panel profile-benefit"><Shield/><strong>Звания</strong><p>Восемь ступеней от Ученика до Легенды.</p></div>
          <div className="panel profile-benefit"><Trophy/><strong>Достижения</strong><p>Открыто {unlocked.length} из {achievements.length} испытаний. Полученные награды доступны в настройке оформления.</p></div>
          <div className="panel profile-benefit"><Star/><strong>Опыт</strong><p>За каждый правильно завершённый раунд начисляется 25 XP.</p></div>
          <div className="panel profile-benefit"><UserRound/><strong>Локальный профиль</strong><p>Данные не отправляются на сервер и не требуют аккаунта.</p></div>
        </div>
      </div>
    </div>
  </section>;
}
