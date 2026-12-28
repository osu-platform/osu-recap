import React, { memo, type ReactNode } from 'react';
export { Page, Text, Star, Owl, Pass, ink, ice, cream, gold, blue, red, night, clamp };
import {
  clock,
  dayDate,
  duration,
  genitive,
  pad,
  pluralDays,
  spent,
  weekdays,
  type LongDay,
  type Keeper,
  type Gate,
  type Extra,
} from './model';
const ink = '#102856',
  ice = '#92cbfa',
  cream = '#fff6dd',
  gold = '#ffca62',
  blue = '#335fb4',
  red = '#ed4938',
  night = '#081e44';
const seq = (length: number) => Array.from({ length }, (_, i) => i);
const clamp = (n: number) => Math.max(0, Math.min(1, n));
function Star({ x, y, r, color = gold }: { x: number; y: number; r: number; color?: string }) {
  return (
    <path
      fill={color}
      transform={`translate(${x} ${y}) scale(${r})`}
      d="M0 -1L.16 -.16L.76 0L.16 .16L0 1L-.16 .16L-.76 0L-.16 -.16Z"
    />
  );
}
const Night = memo(function Night() {
  return (
    <g>
      <rect width="360" height="640" fill={ink} />
      {seq(185).map((i) => (
        <circle
          key={i}
          cx={(i * 137.1 + i * i * 0.137) % 360}
          cy={(i * 73.65 + i * i * 0.13) % 640}
          r={i % 4 === 0 ? 1 : 0.6}
          fill={i % 6 === 0 ? ice : blue}
        />
      ))}
      {[
        [19, 110, 8],
        [341, 185, 10],
        [21, 318, 7],
        [337, 408, 9],
        [19, 503, 7],
        [332, 94, 5],
      ].map(([x, y, r]) => (
        <Star key={x + y} {...{ x, y, r }} />
      ))}
    </g>
  );
});
function Page({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 360 640" xmlns="http://www.w3.org/2000/svg">
      <Night />
      {children}
    </svg>
  );
}
function Text({
  y,
  size,
  children,
  color = cream,
  italic = false,
  sans = false,
  width = 302,
  x = 180,
}: {
  y: number;
  size: number;
  children: string;
  color?: string;
  italic?: boolean;
  sans?: boolean;
  width?: number;
  x?: number;
}) {
  const units = [...children].reduce(
    (sum, c) => sum + (' .,:–і'.includes(c) ? 0.32 : 'ЖШщмыюМФД'.includes(c) ? 0.86 : 0.61),
    0,
  );
  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      fill={color}
      fontFamily={sans ? 'Arial, sans-serif' : 'Georgia, "Times New Roman", serif'}
      fontSize={Math.min(size, width / units)}
      fontWeight={sans ? 600 : 400}
      fontStyle={italic ? 'italic' : 'normal'}
    >
      {children}
    </text>
  );
}
const Owl = memo(function Owl({
  x,
  y,
  k,
  asleep = false,
}: {
  x: number;
  y: number;
  k: number;
  asleep?: boolean;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <circle r="33" cy="5" fill={cream} />
      <path d="M-32 -41L0 -29L32 -41L30 0H-30Z" fill={cream} />
      {[-1, 1].map((s) => (
        <g key={s} transform={`scale(${s} 1)`}>
          <circle cx="13" cy="37" r="5" fill={gold} />
          <path fill={ice} d="M28 0L39 27L24 21L17 10Z" />
          <circle cx="13" cy="-10" r="13" fill={ink} />
          {asleep ? (
            <path d="M6 -11Q13 -3 20 -11" stroke={gold} strokeWidth="2.5" fill="none" />
          ) : (
            <>
              <circle cx="13" cy="-10" r="9" fill={gold} />
              <circle cx="12" cy="-10" r="6" fill={night} />
              <circle cx="10" cy="-12" r="2" fill={cream} />
            </>
          )}
          <path stroke={ice} strokeWidth="2" fill="none" d="M4 21l3 3 3-3m1 0l3 3 3-3" />
        </g>
      ))}
      <path d="M-5 0L0 7L5 0Z" fill={gold} />
      <path d="M-29 8L0 13L31 8L48 15L62 8" stroke={red} strokeWidth="10" fill="none" />
      {[-23, -11, 1, 13, 25].map((a) => (
        <path
          key={a}
          transform={`translate(${a} ${10 - Math.abs(a) / 6})`}
          d="M-3 -1L0 3L3 -1"
          stroke={cream}
          strokeWidth="1.7"
          fill="none"
        />
      ))}
    </g>
  );
});
const Skyline = memo(function Skyline() {
  return (
    <g>
      {[92, 263].map((x, j) => (
        <g key={x}>
          <circle cx={x} cy="350" r="60" fill={j ? blue : '#ed7743'} />
          <circle cx={x} cy="338" r="30" fill={j ? cream : gold} />
          {j ? (
            <>
              <circle cx={x + 13} cy="328" r="29" fill={blue} />
              <Star x={225} y={323} r={6} color={cream} />
              <Star x={295} y={341} r={5} color={cream} />
            </>
          ) : (
            seq(12).map((i) => (
              <path
                key={i}
                transform={`rotate(${i * 30} 92 338)`}
                stroke={gold}
                strokeWidth="2"
                d="M92 302v-7"
              />
            ))
          )}
          {seq(10).map((i) => {
            const X = x - 60 + 12 * i,
              h = 20 + ((i * 13 + j * 31) % 35);
            return (
              <g key={i}>
                <rect x={X} y={402 - h} width={13} height={h + 7} fill={ink} />
                {seq(Math.floor(h / 10) - 1).map((k) => (
                  <rect
                    key={k}
                    x={X + 2}
                    y={411 - h + k * 9}
                    width={5}
                    height={5}
                    fill={j ? ice : gold}
                  />
                ))}
              </g>
            );
          })}
        </g>
      ))}
    </g>
  );
});
const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
export function dayName(day: LongDay) {
  const d = dayDate(day.date),
    name = weekdays[d.getUTCDay()];
  return name.charAt(0).toUpperCase() + name.slice(1) + ', ' + dateFormat.format(d);
}
export function Longest({ data: d, ms }: { data: LongDay; ms: number }) {
  const { visits } = d,
    total = spent(d),
    start = visits[0][0],
    span = visits[visits.length - 1][1] - start;
  const position = (t: number) => 30 + (300 * (t - start)) / span;
  const pause = Math.min(800, 1800 / Math.max(1, visits.length - 1));
  let before = 0,
    count = 0;
  const segments = visits.map(([a, b], i) => {
    const progress = clamp((((ms - i * pause) / 2800) * total - before) / (b - a));
    before += b - a;
    count += progress * (b - a);
    const left = position(a),
      right = position(b),
      color = i % 2 ? ice : gold;
    return (
      <g key={a} opacity={progress > 0 ? 1 : 0}>
        <rect x={left} y="412" width={(right - left) * progress} height="8" rx="3" fill={color} />
        {visits.length <= 2 && (
          <Text
            x={(left + right) / 2}
            y={451}
            size={16}
            width={Math.min(146, right - left + 8)}
            sans
          >
            {clock(a) + '–' + clock(b)}
          </Text>
        )}
      </g>
    );
  });
  const gap = span - total;
  const labelsFit = visits.length <= 2 && visits.every(([a, b]) => (b - a) / span > 0.32);
  const center = visits.length === 2 ? (position(visits[0][1]) + position(visits[1][0])) / 2 : 180;
  const minutes = Math.floor(count / 60);
  return (
    <Page>
      <g className="ogu-lead">
        <Text y={78} size={24} italic>
          Самый долгий день
        </Text>
        <Text y={132} size={26} color={ice}>
          {dayName(d)}
        </Text>
        <Text y={205} size={65} color={gold}>
          {count >= total - 0.01
            ? duration(total)
            : Math.floor(minutes / 60) + ':' + pad(minutes % 60)}
        </Text>
        <Text y={248} size={25} italic>
          в ОГУ
        </Text>
      </g>
      <g className="ogu-figure">
        <Skyline />
        <rect x="30" y="412" width="300" height="8" rx="4" fill={night} />
        {segments}
        {!labelsFit && (
          <>
            <rect x="0" y="427" width="360" height="31" fill={ink} />
            <Text y={450} size={16} sans>
              {clock(start) + ' — ' + clock(start + span)}
            </Text>
          </>
        )}
        {visits.length === 2 && labelsFit && (
          <path d={`M${center} 411V466L180 476`} fill="none" stroke={red} strokeWidth={2} />
        )}
      </g>
      <g className="ogu-note">
        <Text y={508} size={22} italic color={gold}>
          {gap ? duration(gap) + ' между визитами' : 'Один визит'}
        </Text>
      </g>
    </Page>
  );
}
const Pass = memo(function Pass() {
  return (
    <g transform="rotate(-8 132 312)">
      <rect x="43" y="256" width="175" height="110" rx="7" fill={cream} />
      <path fill={blue} d="M43 292V263Q43 256 50 256H211Q218 256 218 263V292Z" />
      <rect x="43" y="290" width="175" height="4" fill={ice} />
      <Text x={99} y={270} size={5} width={95} sans>
        ОРЕНБУРГСКИЙ ГОСУДАРСТВЕННЫЙ
      </Text>
      <Text x={99} y={284} size={12} color={gold} sans>
        УНИВЕРСИТЕТ
      </Text>
      <rect x="155" y="264" width="55" height="69" fill={ice} />
      <Owl x={179} y={299} k={0.53} />
      <Text x={68} y={311} size={13} color={ink} sans>
        Сова
      </Text>
      <Text x={87} y={327} size={10} color={ink} sans>
        Полуночница
      </Text>
      {seq(32).map((i) => (
        <rect key={i} x={54 + i * 3} y={344} width={1 + (i % 3) * 0.65} height={14} fill={ink} />
      ))}
      <Star x={186} y={350} r={10} color={blue} />
    </g>
  );
});
export function Entrance({ data: g, ms }: { data: Gate; ms: number }) {
  const slide = (1 - clamp(ms / 980)) ** 2;
  return (
    <Page>
      <g className="ogu-lead">
        <Text y={80} size={24} italic>
          Знакомый турникет
        </Text>
        <Text y={142} size={36}>
          {g.building}
        </Text>
        <Text y={188} size={35}>
          {g.gate}
        </Text>
      </g>
      <g className="ogu-figure">
        <rect
          x="197"
          y="246"
          width="115"
          height="166"
          fill={blue}
          stroke={ice}
          strokeWidth={6}
          rx="19"
        />
        <rect x="210" y="258" width="89" height="139" fill={night} rx="14" />
        <Text x={255} y={316} size={38} width={72} color={ice} sans>
          {g.gate.match(/\d+/)?.[0].padStart(2, '0') ?? 'ОГУ'}
        </Text>
        <path
          d="M235 345Q255 326 275 345M242 352Q255 340 268 352M250 359Q255 354 260 359"
          stroke={ice}
          strokeWidth={3}
          fill="none"
        />
        <rect x="232" y="377" width="45" height="6" rx="3" fill={ms >= 980 ? '#88f2bf' : blue} />
        <g transform={`translate(${-249 * slide} ${49 * slide})`}>
          <Pass />
        </g>
        <g opacity={clamp((ms - 940) / 450)}>
          <path d="M222 237l-7 -18M236 237v-21M250 237l7 -18" stroke={gold} strokeWidth="3" />
        </g>
      </g>
      <g className="ogu-note" opacity={clamp((ms - 940) / 450)}>
        <Text y={490} size={55} color={gold}>
          {g.count + ' из ' + g.entries}
        </Text>
        <Text y={530} size={26} italic>
          {g.entries % 10 === 1 && g.entries % 100 !== 11 ? 'входа' : 'входов'}
        </Text>
      </g>
    </Page>
  );
}

function tip(f: number) {
  return [180 - 145 * Math.cos(f * Math.PI), 436 - 145 * Math.sin(f * Math.PI)];
}
function sector(f: number) {
  return 'M180 436H35 A145 145 0 0 1 ' + tip(f).join(' ') + 'Z';
}
export function Outside({ data: x, ms }: { data: Extra; ms: number }) {
  const ratio = x.outside / x.total,
    f = clamp(ms / 1500),
    [a, b] = tip(ratio);
  return (
    <Page>
      <g className="ogu-lead">
        <Text y={81} size={22} italic>
          За пределами расписания
        </Text>
        <Text y={157} size={62} color={gold}>
          {duration(x.outside)}
        </Text>
        <Text y={201} size={24}>
          вне пар
        </Text>
        <Text y={239} size={19} color={ice}>
          {'За дни с расписанием — ' + duration(x.total)}
        </Text>
      </g>
      <g className="ogu-figure">
        <path d={sector(f)} fill={cream} />
        <path d={sector(Math.min(ratio, f))} fill={gold} />
        {seq(59).map((i) => {
          const n = (i + 1) / 60;
          if (n > f) return null;
          const [x, y] = tip(n);
          return (
            <path
              key={i}
              d={`M180 436L${x} ${y}`}
              stroke={n < ratio ? '#e49532' : ice}
              strokeWidth={0.9}
            />
          );
        })}
        {f >= ratio && (
          <g>
            <path d={`M180 436L${a} ${b}`} stroke={red} strokeWidth="5" />
            <Star x={a} y={b} r={13} />
          </g>
        )}
        <rect x={20} y={435} width={320} height={10} rx={5} fill={red} />
        <circle cx={180} cy={439} r={15} fill={red} />
        <circle cx={180} cy={439} r={9} fill={gold} />
        <g opacity={clamp((ms - 1300) / 350)}>
          <Owl x={ratio > 0.5 ? 88 : 272} y={295} k={0.63} />
        </g>
      </g>
      <g className="ogu-note">
        <Text y={510} size={20} color={ice} italic>
          Золотые страницы — время вне пар
        </Text>
      </g>
    </Page>
  );
}
const Emblem = memo(function Emblem({ weekday }: { weekday: number }) {
  return (
    <g>
      <circle r="109" fill={blue} />
      <circle r="98" fill={ink} />
      {seq(7).map((i) => {
        const angle = Math.PI * (1.12 + (0.76 * i) / 6),
          active = (i + 1) % 7 === weekday;
        return (
          <Star
            key={i}
            x={103 * Math.cos(angle)}
            y={103 * Math.sin(angle)}
            r={active ? 16 : 7}
            color={active ? gold : cream}
          />
        );
      })}
      <path fill={blue} stroke={gold} strokeWidth="4" d="M-40 -17L-86 77L0 63L87 77L35 -22Z" />
      <Star x={-60} y={58} r={8} color={ice} />
      <Star x={60} y={58} r={8} color={ice} />
      <Owl x={0} y={-5} k={1.52} />
      <path
        d="M-52 63L45 37M-51 63l3 12M-42 61l3 12M-33 58l3 12"
        stroke={gold}
        strokeWidth={7}
        fill="none"
      />
      <circle cx="45" cy="35" r="15" fill={ink} stroke={gold} strokeWidth="5" />
      <Star x={45} y={35} r={10} />
    </g>
  );
});
export function KeeperPage({
  data: k,
  ms = 2000,
  card = false,
}: {
  data: Keeper;
  ms?: number;
  card?: boolean;
}) {
  const f = 1 - (1 - clamp(ms / 960)) ** 3;
  return (
    <Page>
      <g transform={card ? 'translate(0 26)' : undefined}>
        <g className="ogu-lead">
          <Text y={78} size={card ? 16 : 20} italic={!card} color={ice}>
            {card ? 'М О Й   Г О Д   В   О Г У' : 'Твоя роль в книге'}
          </Text>
          <Text y={143} size={50}>
            Хранитель
          </Text>
          <Text y={193} size={48} italic color={gold}>
            {genitive[k.weekday]}
          </Text>
        </g>
        <g className="ogu-figure">
          <g transform={`translate(180 323) scale(${0.65 + 0.35 * f})`} opacity={f}>
            <Emblem weekday={k.weekday} />
          </g>
        </g>
        <g className="ogu-note">
          <Text y={465} size={18} sans>
            Больше всего времени в ОГУ
          </Text>
          <Text y={492} size={21} sans>
            {'по ' + pluralDays[k.weekday] + ' — ' + duration(k.seconds)}
          </Text>
          <Text y={529} size={19} color={ice} italic>
            {'И самый долгий день — тоже ' + weekdays[k.weekday]}
          </Text>
        </g>
      </g>
    </Page>
  );
}
