import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { AtmosphereCanvas } from '../canvas/AtmosphereCanvas';
import type { CalendarEvent, CalendarResponse, CityConfig, CityWeather, TempUnit, TimeFormat } from '../types';
import { formatEventTimeRange, getUSHolidaysForYear } from '../utils/calendar';
import { weatherBrief } from '../utils/morning';
import { CityClockInfo, formatClockHHMM, formatHourlyLabel, parseMinutesFromHHMM } from '../utils/time';
import { describeWMO, formatTemp } from '../utils/weather';
import { readHiddenCalendars } from './CalendarDashboard';
import { WeatherIcon } from './WeatherIcon';

interface Props {
  active: boolean;
  clock: CityClockInfo;
  now: number;
  city: CityConfig | null;
  weather?: CityWeather;
  units: TempUnit;
  format: TimeFormat;
  animated: boolean;
  moonPhase: number;
  stale: boolean;
  onUnauthorized: () => void;
}

// Keep private events in memory only. Never reuse yesterday's agenda after midnight.
function useAgenda(active: boolean, date: string, unauthorized: () => void) {
  const [snapshot, setSnapshot] = useState<{ date: string; data: CalendarResponse } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let timer: number;
    async function refresh() {
      let retry = false;
      try {
        const response = await fetch('/api/calendar?year=' + date.slice(0, 4) + '&month=' + date.slice(5, 7),
          { cache: 'no-store', credentials: 'same-origin' });
        if (cancelled) return;
        if (response.status === 401) return unauthorized();
        if (!response.ok) throw new Error('Calendar unavailable');
        const data: CalendarResponse = await response.json();
        if (cancelled) return;
        retry = !!data.warnings?.length;
        setSnapshot(previous => retry && previous?.date === date && !previous.data.warnings?.length
          ? previous : { date, data });
        setFailed(retry);
      } catch {
        if (cancelled) return;
        retry = true;
        setFailed(true);
      }
      timer = window.setTimeout(refresh, retry ? 60000 : 300000);
    }
    setFailed(false);
    refresh();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [active, date]);

  const data = snapshot?.date === date ? snapshot.data : null;
  const events = useMemo(() => {
    const hidden = readHiddenCalendars();
    const rows = (data?.events || []).filter(e => e.date === date && !hidden[e.calendarId]);
    const holiday = getUSHolidaysForYear(Number(date.slice(0, 4)))[date];
    if (holiday) rows.unshift({
      id: 'holiday-' + date, calendarId: 'us-holidays', calendarName: 'US Holiday',
      color: '#fbc977', title: holiday.title, date, allDay: true, startMs: 0, endMs: 0,
    });
    return rows.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startMs - b.startMs);
  }, [active, date, data]);
  return { events, failed, data };
}

function Agenda({ events, now, format }: { events: CalendarEvent[]; now: number; format: TimeFormat }) {
  const list = useRef<HTMLDivElement>(null);
  const pauseUntil = useRef(0);
  const next = events.find(e => !e.allDay && e.startMs > now);
  const first = events.findIndex(e => !e.allDay && e.endMs > now);
  const signature = events.map(e => e.id).join(',');
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const start = () => {
      const row = el.children[first] as HTMLElement | undefined;
      return row && events.slice(0, first).some(e => !e.allDay) ? row.offsetTop : 0;
    };
    if (Date.now() >= pauseUntil.current) el.scrollTop = start();
    if (el.scrollHeight <= el.clientHeight) return;
    let rest = 6000;
    const timer = window.setInterval(() => {
      if (document.hidden || Date.now() < pauseUntil.current || el.scrollHeight <= el.clientHeight) return;
      if (rest > 0) { rest -= 100; return; }
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) {
        el.scrollTop = start();
        rest = 6000;
      } else {
        el.scrollTop += 2;
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) rest = 5000;
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [signature, first]);
  function pause() { pauseUntil.current = Date.now() + 15000; }
  return (
    <div ref={list} class="morning-list" onTouchStart={pause} onTouchMove={pause} onTouchEnd={pause}
      onMouseDown={pause} onWheel={pause}>
      {events.map(e => {
        const done = !e.allDay && e.endMs <= now;
        const current = !e.allDay && !done && e.startMs <= now;
        const state = done ? 'done' : current ? 'current' : e === next ? 'next' : '';
        return (
          <div key={e.id} class={'morning-event ' + state}>
            <div style={{ borderLeftColor: e.color }}>
              <div class="morning-time">
                {formatEventTimeRange(e, format)}
                {current ? <b>Now</b> : e === next ? <b>Up next</b> : null}
              </div>
              <strong>{e.title}</strong>
              {e.location && <div class="morning-location">{e.location}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function MorningDashboard(props: Props) {
  const { active, clock, city, weather: w, units, format, now } = props;
  const date = new Date(clock.daySerial * 86400000).toISOString().slice(0, 10);
  const { events, failed, data } = useAgenda(active, date, props.onUnauthorized);
  if (!active) return null;
  const hour = clock.hour24;
  const hours = (w?.hourly || []).filter(h => h.time.slice(0, 10) === date && Number(h.time.slice(11, 13)) > hour);
  const forecast = hours.filter((_, i) => i % 3 === 0);
  const conditions = describeWMO(w?.weatherCode ?? 0);
  const temp = (n: number) => formatTemp(n, units);
  return (
    <>
      <AtmosphereCanvas minutesSinceMidnight={clock.minutesSinceMidnight}
        sunriseMinutes={parseMinutesFromHHMM(w?.sunrise || '', 390)}
        sunsetMinutes={parseMinutesFromHHMM(w?.sunset || '', 1110)}
        weatherKind={conditions.kind} cloudCover={w?.cloudCover ?? 20} windKmh={w?.windKmh ?? 8}
        moonPhase={props.moonPhase} isNightQuiet={false} animated={props.animated} />
      <main class="morning-body">
        <header>
          <div>
            <div class="morning-greeting">Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}</div>
            <div>{clock.longDate}</div>
          </div>
          <div class="morning-clock">{clock.hoursDisplay}:{clock.minutesDisplay}<span>{clock.ampm}</span></div>
        </header>
        <div class="morning-columns">
          <section class="morning-weather">
            <h2>{city ? [city.name, city.region].filter(Boolean).join(', ') : 'Weather'}
              {props.stale && w && <small>Last known</small>}
            </h2>
            {w ? <>
              <div class="morning-conditions">
                <WeatherIcon kind={conditions.kind} isDay={w.isDay} size={90} />
                <div>{temp(w.tempC)}</div>
              </div>
              <div class="morning-description">{conditions.label}</div>
              <div class="morning-range">Feels like {temp(w.feelsLikeC)} · H {temp(w.highC)} · L {temp(w.lowC)}</div>
              <div class="morning-brief">{weatherBrief(w, hours, format)}</div>
              {forecast.length > 0 && <div class="morning-hours">
                {forecast.map(h => <div key={h.time}>
                  {formatHourlyLabel(h.time, format)}
                  <WeatherIcon kind={describeWMO(h.weatherCode).kind} isDay={h.isDay} size={32} />
                  <strong>{temp(h.tempC)}</strong>
                  <span>{h.precipProb}%</span>
                </div>)}
              </div>}
              <footer>
                <span>Sunrise <b>{formatClockHHMM(w.sunrise, format)}</b></span>
                <span>Sunset <b>{formatClockHHMM(w.sunset, format)}</b></span>
              </footer>
            </> : <p>{props.stale ? 'Weather unavailable' : 'Loading weather…'}</p>}
          </section>
          <section class="morning-agenda">
            <h2>Today’s agenda
              {failed && data && <small>{data.warnings?.length ? 'Partial data' : 'Last known'}</small>}
            </h2>
            {!data && <p>{failed ? 'Calendar unavailable' : 'Loading calendar…'}</p>}
            {data && !data.configured && <p>No calendars connected</p>}
            {data?.configured && !events.length && <p>{failed ? 'Calendar unavailable' : 'Nothing scheduled today'}</p>}
            {!!events.length && <Agenda events={events} now={now} format={format} />}
          </section>
        </div>
      </main>
    </>
  );
}
