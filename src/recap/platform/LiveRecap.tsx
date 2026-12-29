import React, { useEffect, useRef, useState } from 'react';
import { previewCard } from '../product/stories.ts';
import { bindHost } from './bridge';
import { Assignments } from './Assignments';
import { CampusBackdrop } from './CampusBackdrop';
import { OpeningView } from './OpeningView.jsx';
import { TeacherReview, hasTeacherQuestions } from './TeacherReview.jsx';
import { sourceCoverage, type Snapshot } from '../core/index.ts';
import {
  RecapSession,
  AccessError,
  connect,
  outdated,
  type Source,
  type Options,
} from './index.ts';
import { Limited } from './transport.ts';
import { recapSources } from './session.ts';
import { makeCard } from './check.ts';
import './live.css';
import '../voxel.css';

const titles: Record<string, string> = {
  study: 'Обучение',
  progress: 'Успеваемость',
  scud: 'Проходы',
  attendance: 'Занятия',
  portfolio: 'Портфолио',
  statements: 'Заявления',
  educ: 'Программа',
  loans: 'Библиотека',
  holdings: 'Книги на руках',
  schedule: 'Расписание',
};
const errors: Record<string, string> = {
  auth: 'ЛК запросил вход. Проверьте логин и пароль.',
  unverified: 'Не удалось подтвердить профиль или ведомость в ответе ОГУ.',
  accountChanged:
    'Другой профиль или группа. Для замены удалите прежнюю копию либо войдите без сохранения.',
  conflict: 'Копия изменилась в другой вкладке или содержит больше разделов. Откройте её заново.',
  busy: 'Уже идёт загрузка в другой вкладке.',
  upgrade: 'Изменился формат страниц. Откройте сохранённое и подтвердите повторную загрузку.',
  upgradeIncomplete: 'Обновление не покрыло прежние данные. Старая копия сохранена.',
  schema: 'Формат данных изменился. Нужна повторная загрузка.',
  denied: 'ОГУ отказал в доступе.',
  network: 'Ответ ЛК недоступен. Проверьте сеть и доступ из браузера.',
  storage: 'Хранилище недоступно.',
  empty: 'Сохранённых итогов нет.',
  http: 'Ошибка ответа ОГУ.',
};
type Client = Awaited<ReturnType<typeof connect>>;

const fields: Record<string, string> = {
  'campus.days': 'Дней в корпусах',
  'subject.count': 'Дисциплин',
  'place.buildings': 'Корпусов',
};
function Card({ client, data }: { client: Client; data: Snapshot }) {
  const options = React.useMemo(
    () => previewCard(data, Object.keys(fields)).filter((v) => typeof v.value === 'number'),
    [data],
  );
  const [selected, select] = useState<string[]>([]);
  const [asset, set] = useState<{ url: string; file: File; base64: string }>();
  const [message, tell] = useState('');
  useEffect(() => {
    let active = true,
      url = '';
    set(undefined);
    tell('');
    if (!selected.length) return;
    const values = options
      .filter((v) => selected.includes(v.key))
      .map((v) => ({ label: fields[v.key], number: Number(v.value) }));
    makeCard(values, data.period.cutoff.slice(0, 10))
      .then(async (file) => {
        const base64 =
          client.story === 'base64'
            ? await new Promise<string>((resolve, reject) => {
                const r = new FileReader();
                r.onload = () => resolve(String(r.result).split(',')[1]);
                r.onerror = reject;
                r.readAsDataURL(file);
              })
            : '';
        if (active) {
          url = URL.createObjectURL(file);
          set({ url, file, base64 });
        }
      })
      .catch(() => {
        if (active) tell('Не удалось создать файл.');
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [selected, data, client]);
  if (!options.length) return null;
  return (
    <section>
      <h2>Открытка</h2>
      <p>Выберите, чем поделиться. В файл попадут только отмеченные цифры.</p>
      {options.map((v) => (
        <label key={v.key}>
          <input
            type="checkbox"
            checked={selected.includes(v.key)}
            onChange={(e) => {
              set(undefined);
              select(e.target.checked ? [...selected, v.key] : selected.filter((k) => k !== v.key));
            }}
          />{' '}
          {fields[v.key]} · {String(v.value)}
        </label>
      ))}
      {asset && (
        <>
          <img src={asset.url} alt="Предпросмотр открытки" />
          <button
            onClick={async () => {
              const result = await client.shareFile(asset.file);
              tell(
                result === 'download'
                  ? 'Скачайте PNG и выберите его в своём приложении.'
                  : result === 'preview'
                    ? 'Сохраните изображение из предпросмотра.'
                    : '',
              );
            }}
          >
            Поделиться PNG
          </button>
          {client.kind === 'browser' && (
            <button onClick={() => client.download(asset.file)}>Скачать PNG</button>
          )}
          {asset.base64 && (
            <button
              onClick={() =>
                client
                  .postStory({ base64: asset.base64 })
                  .catch(() => tell('Редактор VK недоступен.'))
              }
            >
              В историю VK
            </button>
          )}
        </>
      )}
      <small role="status">{message}</small>
    </section>
  );
}
const publicLink = 'https://osu-platform.github.io/osu-recap/';

function Coverage({ data }: { data: Snapshot }) {
  const c = sourceCoverage(data, 'scud');
  if (!c.returned)
    return (
      <p>Пока нет подтверждённых данных о времени в корпусах. Можно обновить проходы из ЛК.</p>
    );
  if (c.missing.length || c.parts.some((p) => p.stale))
    return (
      <p>
        Проходы подтверждены за {c.returned} из {c.expected} дней. Итоги могут быть неполными или
        включать прежние данные.
      </p>
    );
  return null;
}

export function LiveRecap({ host }: { host?: Parameters<typeof connect>[0] } = {}) {
  const [client, setClient] = useState<Client>();
  const [paused, pause] = useState(false);
  const instance = useRef<RecapSession | undefined>(undefined);
  const [data, show] = useState<Snapshot>();

  const [opening, showOpening] = useState<Snapshot>();
  const [editTeachers, setEditTeachers] = useState(false);
  const canEditTeachers = React.useMemo(() => data && hasTeacherQuestions(data), [data]);
  const [viewed, setViewed] = useState(false);
  const [status, tell] = useState('');
  const [busy, working] = useState(false);
  const [loading, setLoading] = useState(false);
  const [returning, setReturning] = useState(false);
  const [savedHere, setSavedHere] = useState(false);
  const [failed, setFailed] = useState(false);
  const [save, consent] = useState(false);
  const [canSave, offer] = useState(false);
  const [source, choose] = useState<Source | ''>('');
  const serial = useRef(0);
  const form = useRef<HTMLFormElement>(null);
  const close = React.useCallback(() => {
    setEditTeachers(false);
    showOpening(undefined);
    setViewed(true);
    setReturning(false);
  }, []);
  useEffect(() => bindHost(host, opening ? close : null, pause), [host, opening, close]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [opening]);
  const active = !!instance.current?.authorized;
  const welcome = savedHere && !data && !active;
  useEffect(() => {
    let live = true;
    connect(host).then((c) => {
      if (live) setClient(c);
    });
    const session = new RecapSession(() => {
      if (!live) return;
      form.current?.reset();
      setEditTeachers(false);
      consent(false);
      show(undefined);
      setReturning(false);
      setViewed(false);

      showOpening(undefined);
      offer(false);
      tell('');
    });
    instance.current = session;
    const initial = serial.current;
    void session.hasSaved().then((exists) => {
      if (live && initial === serial.current && !form.current?.matches(':focus-within') &&
          !form.current?.querySelector('input:not([type=checkbox]):not(:placeholder-shown)'))
        setSavedHere(exists);
    }).catch(() => { /* Private browsing can disable storage. */ });
    return () => {
      live = false;
      serial.current++;
      session.dispose();
    };
  }, [host]);
  async function run(fn: (s: RecapSession) => Promise<string>, loading = false) {
    const session = instance.current;
    if (!session) return;
    const id = ++serial.current;
    working(true);
    if (loading) {
      setEditTeachers(false);
      showOpening(undefined);
    }
    setLoading(loading);
    setFailed(false);
    tell('');
    window.scrollTo(0, 0);
    try {
      const msg = await fn(session);
      if (id === serial.current) tell(msg);
    } catch (e) {
      if (id !== serial.current) return;
      setFailed(true);
      if (e instanceof Limited)
        tell(
          'ОГУ временно ограничил доступ. Повторите после ' +
            new Date(e.until).toLocaleTimeString('ru') +
            '.',
        );
      else if (e instanceof Error && e.name === 'AbortError') tell('Загрузка остановлена.');
      else
        tell(
          e instanceof AccessError
            ? (errors[e.message] ?? 'Не удалось обработать ответ.')
            : 'Не удалось выполнить операцию.',
        );
    } finally {
      if (id === serial.current) {
        working(false);
        setLoading(false);
      }
    }
  }
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const reloadPrevious = !!data && outdated(data);
    if (reloadPrevious && !confirm('Загрузить заново все сохранённые разделы в новом формате?'))
      return;
    const input = (key: string) =>
      (e.currentTarget.elements.namedItem(key) as HTMLInputElement).value;
    const credentials = active ? null : { login: input('login'), password: input('password') };
    void run(async (s) => {
      let failed = false;
      const options: Options = {
        save,
        reloadPrevious,
        sources: data && source ? [source] : recapSources,
        progress: (key, phase, until) => {
          if (phase === 'retry' && until) {
            tell(titles[key] + ' · повтор в ' + new Date(until).toLocaleTimeString('ru'));
            return;
          }
          if (phase === 'restoreFailed') failed = true;
          tell(titles[key] + (phase === 'loading' ? ' · загрузка…' : ' · восстановление фильтра…'));
        },
      };
      const result = await (credentials ? s.login(credentials, options) : s.refresh(options));
      if (s.data !== result.data) return '';
      show(result.data);
      setViewed(false);
      consent(save && result.saved);
      const ok = result.coverage.some((c) => ['complete', 'empty', 'partial'].includes(c.status));
      offer(ok && !result.saved);
      setReturning(false);
      const missing = result.incomplete.map(key => titles[key]).join(', ');
      const problem = !ok || failed || !!missing || !!result.storageError || !!result.interrupted;
      setFailed(problem);
      // Only a new full collection can start playback. Restoring a saved copy,
      // changing a subgroup or closing the player must never trigger it again.
      if (!problem && (!data || !source)) {
        showOpening(result.data);
        return result.saved ? 'Сохранено на устройстве на 30 дней.' : '';
      }
      return (
        (!ok
          ? 'Не удалось обновить разделы. Попробуйте ещё раз.'
          : result.saved
            ? 'Сохранено на 30 дней.'
            : result.storageError
              ? 'Хранилище недоступно. Данные только в памяти.'
              : 'Загружено без сохранения.') + (failed ? ' Проверьте фильтры в ЛК.' : '') +
        (result.interrupted instanceof Limited
          ? ' ОГУ ограничил запросы до ' + new Date(result.interrupted.until).toLocaleTimeString('ru') + '.'
          : result.interrupted ? ' Часть разделов недоступна.' : '') +
        (missing ? ' Не всё загрузилось (' + missing +
          '). В «Моих данных» выберите раздел и нажмите «Обновить из ЛК».' : '')
      );
    }, true);
  }
  function logout() {
    void run(async (s) => {
      s.logout();
      consent(false);
      choose('');
      setSavedHere(await s.hasSaved().catch(() => false));
      return 'Вы вышли.';
    });
  }
  const storageChoice = <>
    <label className="consent">
      <input id="save" type="checkbox" checked={save} disabled={busy}
        onChange={(e) => consent(e.target.checked)} />
      {data ? 'Сохранять при обновлении' : 'Сохранить итоги на 30 дней'}
    </label>
    {save && <small>Группа, проходы, расписание, посещаемость и загруженные оценки будут доступны всем, кто использует этот профиль браузера.</small>}
  </>;
  return <>
    <main className="recap-live" aria-hidden={opening ? true : undefined}
      data-state={opening ? 'playing' : loading ? 'loading' : data ? 'ready' : welcome ? 'welcome' : 'login'}
      data-paused={paused || !!opening}>
      <header className="campus-hero">
        <CampusBackdrop loading={loading} ready={!!data} paused={paused || !!opening} />
        <h1 hidden={!!opening}>Твой год в ОГУ <strong>2026</strong></h1>
      </header>
      <div className="campus-actions" hidden={!!opening}>
      {loading && (
        <div className="campus-loading">
          <h2>Собираем твой год</h2>
          <div className="campus-lights" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5, 6].map(i => <i key={i} style={{ animationDelay: i * 0.14 + 's' }} />)}
          </div>
        </div>
      )}
      <p id="status" role="status" className={failed ? 'alert' : ''}>
        {status || (loading ? 'Подключаемся к ОГУ…' : '')}
      </p>
      {loading && <small>Не закрывай вкладку до восстановления фильтров ЛК.</small>}
      {loading && <button id="logout" onClick={logout}>Остановить и выйти</button>}
      <div hidden={loading}>
      {welcome && (
        <section>
          <h2>С возвращением!</h2>
          <p>На этом устройстве есть сохранённые итоги.</p>
          <button
            className="primary"
            id="restore"
            disabled={busy}
            onClick={() =>
              run(async (s) => {
                const stored = await s.restore();
                if (!stored) {
                  setSavedHere(false);
                  throw new AccessError('empty');
                }
                show(stored);
                setReturning(true);
                return 'Итоги на ' + new Date(stored.period.cutoff).toLocaleDateString('ru') + ' · с этого устройства';
              })
            }
          >
            Открыть мои итоги
          </button>
          <button disabled={busy} onClick={() => {setSavedHere(false); tell(''); consent(false);}}>
            Сменить профиль
          </button>
        </section>
      )}
      {data && !loading && (
        <section>
          <Coverage data={data} />
          <button className="primary" id="read" disabled={busy} onClick={() => showOpening(data)}>
            {viewed ? 'Смотреть снова' : returning ? 'Смотреть итоги' : 'Начать'}
          </button>
        </section>
      )}
      <details className="campus-controls" key={opening ? 'playing' : data ? 'settings' : welcome ? 'welcome' : 'login'} open={!data && !welcome}>
        <summary hidden={!data && !welcome}>Мои данные</summary>
      {data && (
        <section>
          {canEditTeachers && (
            <button type="button" disabled={busy} onClick={() => {
              setEditTeachers(true);
              showOpening(data);
            }}>Изменить преподавателей</button>
          )}
          <button
            id="recalc"
            disabled={busy}
            onClick={() =>
              run(async (s) => {
                if (!s.data) throw new AccessError('empty');
                s.recalculate();
                show({ ...s.data });
                return 'Пересчитано без запросов к ОГУ.';
              })
            }
          >
            Пересчитать
          </button>
          {canSave && (
            <button
              id="keep"
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    'Сохранить группу, расписание, посещаемость, оценки и проходы на 30 дней? Все пользователи профиля браузера смогут их открыть.',
                  )
                )
                  void run(async (s) => {
                    await s.save();
                    offer(false);
                    consent(true);
                    return 'Сохранено на 30 дней.';
                  });
              }}
            >
              Сохранить эти итоги на 30 дней
            </button>
          )}
          {outdated(data) && (
            <p>
              Формат данных изменился. При обновлении потребуется загрузить сохранённые разделы
              заново.
            </p>
          )}
        </section>
      )}
      {!welcome && <section>
        <form ref={form} onSubmit={submit} method="post">
          {!active && (
            <>
              {data && <h2>Обновить из ЛК</h2>}
              <label>
                <span className="visually-hidden">Логин ОГУ</span>
                <input
                  id="login"
                  placeholder="Логин от ЛК ОГУ"
                  autoComplete="username"
                  required
                  autoCapitalize="off"
                  spellCheck={false}
                  disabled={busy}
                />
              </label>
              <label>
                <span className="visually-hidden">Пароль</span>
                <input
                  id="password"
                  placeholder="Пароль"
                  type="password"
                  autoComplete="current-password"
                  required
                  disabled={busy}
                />
              </label>
            </>
          )}
          {!data && storageChoice}
          {data && <details>
            <summary>Настройки загрузки</summary>
            {storageChoice}
            <label>
              Что загрузить
              <select
                id="source"
                disabled={busy}
                value={source}
                onChange={(e) => choose(e.target.value as Source | '')}
              >
                <option value="">Все разделы итогов</option>
                {Object.entries(titles)
                  .filter(([k]) => k !== 'holdings')
                  .map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
          <small>
            {source === 'schedule' && 'Полная загрузка расписания за год может занять несколько минут. '}
            Загрузка может временно изменить фильтры ЛК. Не закрывайте страницу до окончания.
          </small>
          </details>}
          <button className="primary" type="submit" id="submit" disabled={busy}>
            {active ? 'Обновить из ЛК' : data ? 'Войти и обновить' : 'Войти и собрать итоги'}
          </button>
          {!active && <small>Логин и пароль отправляются напрямую в ОГУ и остаются только в памяти вкладки до выхода.</small>}
        </form>
      </section>}
      {!loading && (active || data) && <button id="logout" onClick={logout}>Выйти</button>}
      {(welcome || data) && (
        <button id="remove" disabled={busy} onClick={() => {
          if (confirm('Удалить локальную копию итогов?'))
            void run(async (s) => {
              await s.remove();
              setSavedHere(false);
              consent(false);
              return 'Локальные данные удалены.';
            });
        }}>
          Удалить с устройства
        </button>
      )}
      <div id="output" hidden={loading}>
        {data && (
          <div hidden={busy}>
            <Assignments
              data={data}
              onChange={(choices) =>
                run(async (s) => {
                  const updated = s.choose(choices);
                  show(updated);
                  offer(true);
                  return 'Пересчитано на устройстве. Для записи выбора нажмите «Сохранить эти итоги на 30 дней».';
                })
              }
            />
          </div>
        )}
        {viewed && data && !busy && !opening && (
          <>
            <section>
              <button
                onClick={async () => {
                  const result = await client?.shareLink(publicLink);
                  window.scrollTo(0, 0);
                  tell(
                    result === 'copied'
                      ? 'Ссылка скопирована.'
                      : result === 'manual'
                        ? 'Скопируйте ссылку: ' + publicLink
                        : '',
                  );
                }}
              >
                Поделиться ссылкой на приложение
              </button>
              {document.fullscreenEnabled && client?.kind !== 'telegram' && (
                <button
                  id="full"
                  onClick={async () => {
                    try {
                      if (document.fullscreenElement) await document.exitFullscreen();
                      else await client?.fullscreen();
                    } catch {
                      tell('Полный экран недоступен.');
                    }
                  }}
                >
                  Полноэкранный режим
                </button>
              )}
            </section>
            {client && (
              <Card key={data.scope.profile + data.period.cutoff} data={data} client={client} />
            )}
          </>
        )}
      </div>
      </details>
      </div>
      {!loading && <footer>
        <a href="https://github.com/osu-platform/osu-recap" target="_blank" rel="noopener noreferrer">
          Исходный код на GitHub
        </a>
      </footer>}
      </div>
    </main>
    {opening && (
      <div className="campus-playback">
        <TeacherReview snapshot={opening} forceEdit={editTeachers} session={instance.current}>
          {(resolved: Snapshot) => <OpeningView snapshot={resolved} paused={paused} onClose={close} />}
        </TeacherReview>
      </div>
    )}
  </>;
}
