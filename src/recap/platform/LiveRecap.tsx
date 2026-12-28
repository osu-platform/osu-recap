import React, { useEffect, useRef, useState } from 'react';
import { previewCard } from '../product/stories.ts';
import { bindHost } from './bridge';
import { Assignments } from './Assignments';
import { OpeningView } from './OpeningView.jsx';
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
import { makeCard } from './check.ts';
import './live.css';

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

  const [opening, showOpening] = useState(false);
  const [status, tell] = useState('');
  const [busy, working] = useState(false);
  const [save, consent] = useState(false);
  const [canSave, offer] = useState(false);
  const [source, choose] = useState<Source | ''>('');
  const serial = useRef(0);
  const form = useRef<HTMLFormElement>(null);
  const close = React.useCallback(() => showOpening(false), []);
  useEffect(() => bindHost(host, opening ? close : null, pause), [host, opening, close]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [opening]);
  const active = !!instance.current?.authorized;
  useEffect(() => {
    let live = true;
    connect(host).then((c) => {
      if (live) {
        setClient(c);
        if (c.kind === 'telegram') void c.fullscreen().catch(() => {});
      }
    });
    const session = new RecapSession(() => {
      if (!live) return;
      form.current?.reset();
      consent(false);
      show(undefined);

      showOpening(false);
      offer(false);
      tell('');
    });
    instance.current = session;
    return () => {
      live = false;
      serial.current++;
      session.dispose();
    };
  }, [host]);
  async function run(fn: (s: RecapSession) => Promise<string>) {
    const session = instance.current;
    if (!session) return;
    const id = ++serial.current;
    working(true);
    tell('');
    window.scrollTo(0, 0);
    try {
      const msg = await fn(session);
      if (id === serial.current) tell(msg);
    } catch (e) {
      if (id !== serial.current) return;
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
      if (id === serial.current) working(false);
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
        sources: source ? [source] : ['study', 'scud'],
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
      consent(save && result.saved);
      const ok = result.coverage.some((c) => ['complete', 'empty', 'partial'].includes(c.status));
      offer(ok && !result.saved);
      if (
        ok &&
        !failed &&
        !result.storageError &&
        result.coverage.some((c) => c.request.source === 'scud' && c.status === 'complete') &&
        result.data.facts.some((f) => f.kind === 'visit')
      )
        showOpening(true);
      return (
        (!ok
          ? 'Не удалось обновить разделы. Попробуйте ещё раз.'
          : result.saved
            ? 'Сохранено на 30 дней.'
            : result.storageError
              ? 'Хранилище недоступно. Данные только в памяти.'
              : 'Загружено без сохранения.') + (failed ? ' Проверьте фильтры в ЛК.' : '')
      );
    });
  }
  if (opening && data) return <OpeningView snapshot={data} paused={paused} onClose={close} />;
  return (
    <main className="recap-live">
      <header>
        <span>ОГУ · Студенческий проект</span>
        <h1>Твой год в ОГУ</h1>
      </header>
      <p id="status" role="status">
        {status}
      </p>
      {data && (
        <section>
          <Coverage data={data} />
          <button className="primary" id="read" disabled={busy} onClick={() => showOpening(true)}>
            Смотреть истории
          </button>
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
                    'Сохранить группу, оценки и отметки проходов на 30 дней? Все пользователи профиля браузера смогут их открыть.',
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
              Сохранить на 30 дней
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
      <section>
        {!active && !data && (
          <button
            id="restore"
            disabled={busy}
            onClick={() =>
              run(async (s) => {
                const stored = await s.restore();
                if (!stored) throw new AccessError('empty');
                show(stored);
                return 'Открыта локальная копия.';
              })
            }
          >
            Открыть сохранённое
          </button>
        )}
        <form ref={form} onSubmit={submit} method="post">
          {!active && (
            <>
              {data && <h2>Обновить из ЛК</h2>}
              <p>
                Каждый запрос отправляет логин и пароль прямо на www.osu.ru. Они остаются в памяти
                вкладки до выхода или закрытия.
              </p>
              <label>
                Логин ОГУ
                <input
                  id="login"
                  autoComplete="username"
                  required
                  autoCapitalize="off"
                  spellCheck={false}
                  disabled={busy}
                />
              </label>
              <label>
                Пароль
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  disabled={busy}
                />
              </label>
            </>
          )}
          <details>
            <summary>Разделы ЛК</summary>
            <label>
              Что загрузить
              <select
                id="source"
                disabled={busy}
                value={source}
                onChange={(e) => choose(e.target.value as Source | '')}
              >
                <option value="">Обучение и проходы</option>
                {Object.entries(titles)
                  .filter(([k]) => !['schedule', 'holdings'].includes(k))
                  .map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
          </details>
          <small>
            Загрузка может временно изменить фильтры ЛК. Не закрывайте страницу до окончания.
          </small>
          <label>
            <input
              id="save"
              type="checkbox"
              checked={save}
              disabled={busy}
              onChange={(e) => consent(e.target.checked)}
            />{' '}
            Хранить итоги, включая группу, проходы и загруженные оценки, 30 дней. Любой пользователь
            этого профиля браузера сможет открыть итоги.
          </label>
          <button className="primary" type="submit" id="submit" disabled={busy}>
            {busy ? 'Загрузка…' : active ? 'Обновить из ЛК' : 'Войти и загрузить'}
          </button>
        </form>

        <button
          id="logout"
          hidden={!busy && !active && !data}
          onClick={() =>
            run(async (s) => {
              s.logout();
              consent(false);
              return 'Вы вышли. Если вы сохраняли итоги, копия осталась на устройстве.';
            })
          }
        >
          {busy ? 'Остановить и выйти' : 'Выйти'}
        </button>
        <button
          id="remove"
          disabled={busy}
          onClick={() => {
            if (confirm('Удалить локальную копию итогов?'))
              void run(async (s) => {
                await s.remove();
                consent(false);
                return 'Локальные данные удалены.';
              });
          }}
        >
          Удалить с устройства
        </button>
      </section>
      <div id="output">
        {data && (
          <div hidden={busy}>
            <Assignments
              data={data}
              onChange={(choices) =>
                run(async (s) => {
                  const updated = s.choose(choices);
                  show(updated);
                  offer(true);
                  return 'Пересчитано на устройстве. Для записи выбора нажмите «Сохранить на 30 дней».';
                })
              }
            />
          </div>
        )}
        {data && !busy && (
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
    </main>
  );
}
