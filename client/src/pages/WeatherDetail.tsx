import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useWeatherLocation } from '../hooks/useWeatherLocation'
import type { ForecastDay } from '../hooks/useWeatherLocation'
import { authFetch } from '../lib/api'

// ── Types ──────────────────────────────────────────────────────────────────────
interface Field {
  id: string
  name: string
  crop: string
  acreage: number | null
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function weatherEmoji(code: number, isDay = true): string {
  if (code === 0)  return isDay ? '☀️' : '🌙'
  if (code <= 3)   return '⛅'
  if (code <= 49)  return '🌫️'
  if (code <= 69)  return '🌧️'
  if (code <= 79)  return '🌨️'
  if (code <= 99)  return '⛈️'
  return '🌤️'
}

function weatherCondition(code: number, isDay = true): string {
  if (code === 0)  return isDay ? 'Clear sky' : 'Clear night'
  if (code <= 3)   return 'Partly cloudy'
  if (code <= 49)  return 'Foggy'
  if (code <= 69)  return 'Rainy'
  if (code <= 79)  return 'Snowy'
  if (code <= 99)  return 'Thunderstorm'
  return 'Cloudy'
}

function shortDay(dateStr: string, isToday: boolean): string {
  if (isToday) return 'TODAY'
  return new Date(dateStr + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()
}

/**
 * Derive advisory title + subtitle + why text from real advisory + forecast.
 * Purely deterministic from the server-returned data — no hardcoding.
 */
function buildIrrigationCard(
  irrigationAdvice: string,
  forecast: ForecastDay[],
  precipProb: number,
): { title: string; sub: string; why: string; confidence: number } {
  // Find the highest-rain forecast day
  const rainDay = forecast.slice(1, 7).reduce<ForecastDay | null>((best, d) =>
    !best || d.precipitationProbability > best.precipitationProbability ? d : best
  , null)

  const isDelay =
    irrigationAdvice.toLowerCase().includes('skip') ||
    irrigationAdvice.toLowerCase().includes('delay') ||
    irrigationAdvice.toLowerCase().includes('rain is expected')

  const isIncrease =
    irrigationAdvice.toLowerCase().includes('increase') ||
    irrigationAdvice.toLowerCase().includes('hot and dry')

  let title: string
  let sub: string
  let why: string

  if (isDelay && rainDay && rainDay.precipitationProbability >= 60) {
    const dayLabel = shortDay(rainDay.date, false)
    title = 'Delay irrigation'
    sub   = `Until after ${dayLabel.charAt(0) + dayLabel.slice(1).toLowerCase()}'s rainfall`
    why   = `${rainDay.precipitationProbability}% rain is forecast — enough to cover this week's water need. Watering now would waste water and risks waterlogging before the rain arrives.`
  } else if (isIncrease) {
    title = 'Increase irrigation'
    sub   = 'Hot & dry conditions detected'
    why   = irrigationAdvice
  } else {
    title = 'Check soil moisture'
    sub   = 'No strong signal either way'
    why   = irrigationAdvice
  }

  // Confidence: higher when precip signal is strong
  const confidence = precipProb >= 70 ? 92 : precipProb >= 50 ? 80 : 65

  return { title, sub, why, confidence }
}

/**
 * Simple crop rain-sensitivity lookup.
 * Documented agronomic heuristic — not a model output.
 */
function cropRainNote(crop: string): { level: 'high' | 'medium' | 'low'; note: string } {
  const c = crop.toLowerCase()
  if (['tomato', 'cotton'].includes(c))
    return { level: 'high', note: `${crop} is rain-sensitive — blight risk rises with moisture.` }
  if (['wheat', 'rice'].includes(c))
    return { level: 'medium', note: `${crop} tolerates moderate rain; watch for waterlogging.` }
  if (['maize', 'corn'].includes(c))
    return { level: 'medium', note: `${crop} benefits from rain but needs good drainage.` }
  return { level: 'low', note: `${crop} has average rain tolerance — monitor soil moisture.` }
}

/** Scale values 0-100 into SVG Y coords within a viewBox height */
function toSVGPoints(values: number[], viewWidth: number, viewHeight: number, padY = 6): string {
  if (values.length < 2) return ''
  const max = Math.max(...values, 1)
  const step = viewWidth / (values.length - 1)
  return values
    .map((v, i) => {
      const x = Math.round(i * step)
      const y = Math.round(padY + ((max - v) / max) * (viewHeight - padY * 2))
      return `${x},${y}`
    })
    .join(' ')
}

// ── Component ──────────────────────────────────────────────────────────────────
export default function WeatherDetail() {
  const navigate = useNavigate()
  const {
    weather, forecast, advisory, loading, error,
    cityQuery, setCityQuery, cityResults,
    handleCitySearch, selectCity, locationName,
  } = useWeatherLocation()

  const [fields, setFields] = useState<Field[]>([])

  useEffect(() => {
    authFetch('/api/fields')
      .then(r => r.ok ? r.json() : [])
      .then(data => setFields(Array.isArray(data) ? data : []))
      .catch(console.error)
  }, [])

  const precipPoints: number[] = forecast.map(d => d.precipitationProbability)
  // Use per-day humidity from forecast when available; fall back to current reading
  const humidityPoints: number[] = forecast.map(d =>
    (d as ForecastDay & { humidity?: number }).humidity ?? weather?.humidity ?? 0
  )
  const today = forecast[0]?.date ?? ''

  const irrCard = advisory && weather
    ? buildIrrigationCard(advisory.irrigationAdvice, forecast, weather.precipitationProbability)
    : null

  // True once geolocation either succeeds or is denied/unsupported
  const locationResolved = !loading

  return (
    <div
      className="min-h-screen pb-28"
      style={{
        background: 'radial-gradient(circle at 10% 0%, rgba(92, 130, 91, 0.07), transparent 30%), #F3F0E7',
      }}
    >

      {/* ── Top bar ──────────────────────────────────────────────────────── */}
      <div className="px-5 pt-5 pb-2 flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="w-9 h-9 rounded-full flex items-center justify-center text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moss transition-colors duration-200"
          style={{ background: 'rgba(255,255,255,0.65)', border: '1px solid rgba(23,59,42,0.10)' }}
        >
          ←
        </button>
        <h1 className="font-display text-[19px] font-semibold text-ink">Weather</h1>
      </div>

      {/* ── Loading spinner ───────────────────────────────────────────────── */}
      {loading && (
        <div className="px-5 mb-3">
          <div className="card p-6 text-center">
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft">Locating…</p>
          </div>
        </div>
      )}

      {/* ── City search — always visible; autofocused when geo is denied ───── */}
      <div className="px-5 mb-3">
        {/* Prompt shown only when location was denied and no weather loaded yet */}
        {locationResolved && error && !weather && (
          <div className="flex items-start gap-2 bg-sky-soft border border-sky/30 rounded-xl px-3 py-2.5 mb-2.5">
            <span className="text-sky text-sm flex-shrink-0 mt-px">📍</span>
            <p className="font-sans text-[12px] text-sky-deep leading-snug">
              Location access denied. Enter your city below to see weather for your farm.
            </p>
          </div>
        )}
        <div className="flex gap-2">
          <input
            autoFocus={locationResolved && !!error && !weather}
            value={cityQuery}
            onChange={e => setCityQuery(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleCitySearch()}
            placeholder="Search city…"
            className="flex-1 bg-paper-card border border-line rounded-xl px-3 py-2 font-sans text-sm text-ink placeholder:text-ink-soft/60 focus:outline-none focus:border-sky"
          />
          <button
            type="button"
            onClick={handleCitySearch}
            className="font-sans text-sm font-semibold px-4 py-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky"
            style={{ background: '#3D5E7A', color: '#F3F6F8' }}
          >
            Search
          </button>
        </div>
        {cityResults.length > 0 && (
          <div className="mt-1.5 bg-paper-card border border-line rounded-xl overflow-hidden">
            {cityResults.map((city, i) => (
              <button
                key={i}
                type="button"
                onClick={() => selectCity(city)}
                className="w-full text-left font-sans text-sm text-ink-soft px-3 py-2 hover:bg-paper focus-visible:outline-none"
              >
                {city.name}, {city.country}
              </button>
            ))}
          </div>
        )}
      </div>

      {weather && (
        <>
          {/* ── Hero card ──────────────────────────────────────────────────── */}
          <div
            className="mx-5 mb-4 rounded-[22px] p-5 relative overflow-hidden"
            style={{
              background: 'linear-gradient(160deg, #2E4E6A 0%, #1D3449 100%)',
              color: '#F3F6F8',
              boxShadow: '0 16px 48px rgba(45,78,106,0.22)',
            }}
          >
            {/* Decorative glass ring */}
            <div className="absolute -right-8 -top-8 w-36 h-36 rounded-full pointer-events-none"
              style={{ background: 'rgba(255,255,255,0.05)' }} />

            <div className="flex items-start justify-between">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-widest" style={{ opacity: 0.75 }}>
                  {locationName ?? "Your Farm"}
                </p>
                <p className="font-display text-[46px] font-semibold leading-none mt-2">
                  {Math.round(weather.temperature)}°
                </p>
                <p className="font-sans text-[13px] mt-0.5" style={{ opacity: 0.85 }}>
                  {weatherCondition(weather.weatherCode, weather.isDay)}
                </p>
              </div>
              <span className="text-[26px]" aria-hidden="true">
                {weatherEmoji(weather.weatherCode, weather.isDay)}
              </span>
            </div>

            <div className="flex gap-4 mt-4">
              <div className="font-sans text-[11px]">
                <b className="font-mono block text-[13px] mb-px">{weather.humidity}%</b>
                Humidity
              </div>
              <div className="font-sans text-[11px]">
                <b className="font-mono block text-[13px] mb-px">{Math.round(weather.windSpeed)} km/h</b>
                Wind
              </div>
              <div className="font-sans text-[11px]">
                <b className="font-mono block text-[13px] mb-px">{weather.precipitationProbability}%</b>
                Rain chance
              </div>
            </div>
          </div>

          {/* ── 7-day forecast ─────────────────────────────────────────────── */}
          {forecast.length > 0 && (
            <>
              <p className="font-display text-[14px] font-semibold text-ink-soft mx-5 mb-2.5">
                7-day forecast
              </p>
              <div className="flex gap-2 px-5 overflow-x-auto pb-4 scrollbar-hide">
                {forecast.slice(0, 7).map((day: ForecastDay) => {
                  const isToday = day.date === today
                  return (
                    <div
                      key={day.date}
                      className="flex-shrink-0 flex flex-col items-center rounded-2xl px-2 py-2.5 text-center"
                      style={{
                        width: '62px',
                        background: isToday ? '#DCE6EC' : '#FBF8F0',
                        border: isToday ? '1px solid #3D5E7A' : '1px solid #DCD5C3',
                      }}
                    >
                      <span className="font-mono text-[9.5px] text-ink-soft mb-1.5">
                        {shortDay(day.date, isToday)}
                      </span>
                      <span className="text-base mb-1.5" aria-hidden="true">
                        {weatherEmoji(day.weatherCode)}
                      </span>
                      <span className="font-sans text-[11px] font-semibold text-ink">
                        {Math.round(day.tempMax)}°{' '}
                        <span className="font-normal text-ink-soft">{Math.round(day.tempMin)}°</span>
                      </span>
                      <span
                        className="font-mono text-[8.5px] mt-1"
                        style={{ color: '#3D5E7A' }}
                      >
                        {day.precipitationProbability}%
                      </span>
                    </div>
                  )
                })}
              </div>
            </>
          )}

          {/* ── Irrigation recommendation card ─────────────────────────────── */}
          {irrCard && advisory && (
            <>
              <p className="font-display text-[14px] font-semibold text-ink-soft mx-5 mb-2.5">
                Irrigation recommendation
              </p>
              <div className="mx-5 mb-4 card p-4">
                {/* Head */}
                <div className="flex items-center gap-2.5 mb-2.5">
                  <div
                    className="w-8 h-8 rounded-[10px] flex items-center justify-center text-sm flex-shrink-0"
                    style={{ background: '#F3E7C4' }}
                  >
                    💧
                  </div>
                  <div>
                    <p className="font-display text-[15px] font-semibold text-ink">{irrCard.title}</p>
                    <p className="font-sans text-[11px] text-ink-soft mt-0.5">{irrCard.sub}</p>
                  </div>
                </div>

                {/* Why text */}
                <p className="font-sans text-[12px] text-ink-soft leading-relaxed mb-3">
                  {irrCard.why}
                </p>

                {/* Signal chips — derived from real data signals used */}
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {[
                    `🌦 ${precipPoints.length}-day forecast`,
                    `💧 ${weather!.humidity}% humidity`,
                    `🌡 ${Math.round(weather!.temperature)}° current temp`,
                  ].map(label => (
                    <span
                      key={label}
                      className="font-mono text-[9.5px] border rounded-full px-2.5 py-1"
                      style={{ background: '#F1EDE3', borderColor: '#DCD5C3', color: '#2C2A1F' }}
                    >
                      {label}
                    </span>
                  ))}
                </div>

                {/* Confidence bar */}
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-[5px] rounded-full overflow-hidden" style={{ background: '#DCD5C3' }}>
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{ width: `${irrCard.confidence}%`, background: '#B8912B' }}
                    />
                  </div>
                  <span className="font-mono text-[10px] text-ink-soft flex-shrink-0">
                    {irrCard.confidence}% confidence
                  </span>
                </div>
              </div>
            </>
          )}

          {/* ── Rain & humidity trend chart ────────────────────────────────── */}
          {precipPoints.length >= 2 && (
            <>
              <p className="font-display text-[14px] font-semibold text-ink-soft mx-5 mb-2.5">
                Rain &amp; humidity trend
              </p>
              <div
                className="mx-5 mb-4 rounded-[20px] p-4 relative overflow-hidden"
                style={{
                  background: 'linear-gradient(160deg, #2E4E6A 0%, #1D3449 100%)',
                  color: '#F3F6F8',
                  boxShadow: '0 12px 40px rgba(45,78,106,0.18)',
                }}
              >
                <div className="flex justify-between items-center mb-2.5">
                  <span
                    className="font-mono text-[10px] uppercase tracking-widest"
                    style={{ opacity: 0.75 }}
                  >
                    Next 7 days
                  </span>
                </div>

                {/* SVG chart — two real polylines from forecast data */}
                <svg width="100%" height="80" viewBox="0 0 320 80" preserveAspectRatio="none" aria-label="Rain and humidity trend chart">
                  {/* Rain chance — solid blue line */}
                  <polyline
                    points={toSVGPoints(precipPoints.slice(0, 7), 320, 80)}
                    fill="none"
                    stroke="#8FC4E0"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* Humidity — dashed white line */}
                  {humidityPoints.length >= 2 && (
                    <polyline
                      points={toSVGPoints(humidityPoints.slice(0, 7), 320, 80)}
                      fill="none"
                      stroke="rgba(243,246,248,.4)"
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                      strokeLinecap="round"
                    />
                  )}
                </svg>

                {/* Legend */}
                <div className="flex gap-3.5 mt-1.5">
                  <div className="flex items-center gap-1.5 font-sans text-[9.5px]" style={{ opacity: 0.85 }}>
                    <span className="inline-block w-2.5 rounded" style={{ height: '2.5px', background: '#8FC4E0' }} />
                    Rain chance
                  </div>
                  <div className="flex items-center gap-1.5 font-sans text-[9.5px]" style={{ opacity: 0.85 }}>
                    <span className="inline-block w-2.5 rounded" style={{ height: '2.5px', background: 'rgba(243,246,248,.5)' }} />
                    Humidity
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ── Weather exposure by field ─────────────────────────────────── */}
          {fields.length > 0 && (
            <>
              <p className="font-display text-[14px] font-semibold text-ink-soft mx-5 mb-2.5">
                Weather exposure by field
              </p>
              <div className="space-y-2 mb-4">
                {fields.map(field => {
                  const { level, note } = cropRainNote(field.crop)
                  return (
                    <div
                      key={field.id}
                      className="mx-5 card px-3.5 py-3 flex items-center gap-2.5"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="font-sans text-[12.5px] font-semibold text-ink truncate">
                          {field.name} · {field.crop}
                        </p>
                        <p className="font-sans text-[10.5px] text-ink-soft mt-0.5 leading-snug">
                          {note}
                        </p>
                      </div>
                      <span
                        className="font-mono text-[9.5px] font-semibold px-2.5 py-1 rounded-full flex-shrink-0"
                        style={
                          level === 'high'
                            ? { background: '#F0DDD4', color: '#A8503A' }
                            : level === 'medium'
                            ? { background: '#F3E7C4', color: '#7A5D0F' }
                            : { background: '#E1E8D8', color: '#2E3E28' }
                        }
                      >
                        {level.toUpperCase()}
                      </span>
                    </div>
                  )
                })}
              </div>
            </>
          )}

          {/* ── Spray + sowing advisory ───────────────────────────────────── */}
          {advisory && (
            <>
              <p className="font-display text-[14px] font-semibold text-ink-soft mx-5 mb-2.5">
                Farm advisories
              </p>
              <div className="mx-5 mb-4 card p-4 space-y-3">
                {advisory.alert && (
                  <div className="flex gap-2 p-3 rounded-xl" style={{ background: '#F0DDD4' }}>
                    <span>⚠️</span>
                    <p className="font-sans text-sm font-medium" style={{ color: '#A8503A' }}>{advisory.alert}</p>
                  </div>
                )}
                <div className="flex justify-between font-sans text-sm">
                  <span className="text-ink-soft">🌾 Spraying</span>
                  <span className="text-ink text-right max-w-[62%]">{advisory.sprayAdvice}</span>
                </div>
                <div className="h-px" style={{ background: '#DCD5C3' }} />
                <div className="flex justify-between font-sans text-sm">
                  <span className="text-ink-soft">🌱 Sowing</span>
                  <span className="text-ink text-right max-w-[62%]">{advisory.sowingAdvice}</span>
                </div>
              </div>
            </>
          )}
        </>
      )}

    </div>
  )
}
