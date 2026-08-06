import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, SignalChip, TrendChart } from '../components/ui'
import { useWeatherLocation } from '../hooks/useWeatherLocation'
import type { ForecastDay } from '../hooks/useWeatherLocation'

// ── Types ──────────────────────────────────────────────────────────────────────
interface Field {
  id: string
  name: string
  crop: string
  acreage: number | null
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function authHeaders(): Record<string, string> {
  const token = localStorage.getItem('farmlens_token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function weatherEmoji(code: number, isDay = true): string {
  if (code === 0) return isDay ? '☀️' : '🌙'
  if (code <= 3)  return '⛅'
  if (code <= 49) return '🌫️'
  if (code <= 69) return '🌧️'
  if (code <= 79) return '🌨️'
  if (code <= 99) return '⛈️'
  return '🌤️'
}

function shortDay(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-IN', { weekday: 'short' })
}

/**
 * Simple, documented crop rain-sensitivity heuristic.
 * Not a model output — purely a lookup table based on well-known agronomic
 * generalizations. Used only to provide a brief contextual note per field.
 */
function cropRainNote(crop: string): { level: 'high' | 'medium' | 'low'; note: string } {
  const c = crop.toLowerCase()
  if (['tomato', 'cotton'].includes(c)) {
    return { level: 'high', note: `${crop} is sensitive to excess moisture — watch for fungal disease after rain.` }
  }
  if (['wheat', 'rice'].includes(c)) {
    return { level: 'medium', note: `${crop} tolerates moderate rain but waterlogging reduces yield.` }
  }
  if (['maize', 'corn'].includes(c)) {
    return { level: 'medium', note: `${crop} benefits from rain during pollination but needs good drainage.` }
  }
  return { level: 'low', note: `${crop} has average rain tolerance — monitor soil moisture.` }
}

const RAIN_LEVEL_CLASSES = {
  high:   'text-rust',
  medium: 'text-gold',
  low:    'text-moss',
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
    fetch('/api/fields', { headers: authHeaders() })
      .then(r => r.ok ? r.json() : [])
      .then(data => setFields(Array.isArray(data) ? data : []))
      .catch(console.error)
  }, [])

  // Precipitation trend points from forecast (real data — no SIMULATED tag)
  const precipPoints: number[] = forecast.map(d => d.precipitationProbability)

  return (
    <div className="min-h-screen bg-paper px-5 py-8">
      <div className="max-w-2xl mx-auto space-y-6">

        {/* ── Header ───────────────────────────────────────────────────── */}
        <div>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-2 inline-flex items-center gap-1"
          >
            ← Dashboard
          </button>
          <div className="flex items-start justify-between">
            <div>
              <h1 className="font-display text-3xl font-semibold text-ink">Weather</h1>
              {locationName && (
                <p className="font-sans text-sm text-ink-soft mt-0.5">{locationName}</p>
              )}
            </div>
          </div>
        </div>

        {/* ── Loading ───────────────────────────────────────────────────── */}
        {loading && (
          <Card>
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft text-center py-4">
              Locating…
            </p>
          </Card>
        )}

        {/* ── City search fallback — shown on error or always as secondary option */}
        {(error || !loading) && (
          <Card padding="p-4">
            {error && (
              <p className="font-sans text-sm text-ink-soft mb-3">{error}</p>
            )}
            <div className="flex gap-2">
              <input
                value={cityQuery}
                onChange={e => setCityQuery(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleCitySearch()}
                placeholder="Search city…"
                className="flex-1 bg-paper border border-line rounded-xl px-3 py-2 font-sans text-sm text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-sky"
              />
              <button
                type="button"
                onClick={handleCitySearch}
                className="bg-sky text-paper-card font-sans font-semibold text-sm px-4 py-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-deep"
              >
                Search
              </button>
            </div>
            {cityResults.length > 0 && (
              <div className="mt-2 space-y-1">
                {cityResults.map((city, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => selectCity(city)}
                    className="w-full text-left font-sans text-sm text-ink-soft px-2 py-1.5 rounded-lg hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky"
                  >
                    {city.name}, {city.country}
                  </button>
                ))}
              </div>
            )}
          </Card>
        )}

        {/* ── Hero current conditions card (sky-toned) ─────────────────── */}
        {weather && (
          <div className="bg-sky-deep rounded-2xl p-6 border border-sky">
            <div className="flex items-center gap-4 mb-5">
              <span className="text-5xl" aria-hidden="true">
                {weatherEmoji(weather.weatherCode, weather.isDay)}
              </span>
              <div>
                <p className="font-display text-5xl font-semibold text-paper-card leading-none">
                  {Math.round(weather.temperature)}°C
                </p>
                <p className="font-sans text-sm text-sky-soft mt-1">
                  Feels like {Math.round(weather.feelsLike)}°C
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-sky/30 rounded-xl p-3 text-center">
                <p className="font-display text-lg font-semibold text-paper-card">
                  {weather.humidity}%
                </p>
                <p className="font-mono text-[10px] uppercase tracking-widest text-sky-soft mt-0.5">
                  Humidity
                </p>
              </div>
              <div className="bg-sky/30 rounded-xl p-3 text-center">
                <p className="font-display text-lg font-semibold text-paper-card">
                  {Math.round(weather.windSpeed)} km/h
                </p>
                <p className="font-mono text-[10px] uppercase tracking-widest text-sky-soft mt-0.5">
                  Wind
                </p>
              </div>
              <div className="bg-sky/30 rounded-xl p-3 text-center">
                <p className="font-display text-lg font-semibold text-paper-card">
                  {weather.precipitationProbability}%
                </p>
                <p className="font-mono text-[10px] uppercase tracking-widest text-sky-soft mt-0.5">
                  Rain
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ── 7-day forecast strip ─────────────────────────────────────── */}
        {forecast.length > 0 && (
          <section>
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-3">
              7-day forecast
            </p>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {forecast.slice(0, 7).map((day: ForecastDay) => (
                <div
                  key={day.date}
                  className="flex-shrink-0 flex flex-col items-center bg-paper-card border border-line rounded-2xl px-3 py-3 min-w-[72px]"
                >
                  <span className="font-mono text-[10px] uppercase tracking-widest text-ink-soft mb-1">
                    {shortDay(day.date)}
                  </span>
                  <span className="text-2xl mb-1" aria-hidden="true">
                    {weatherEmoji(day.weatherCode)}
                  </span>
                  <span className="font-display text-sm font-semibold text-ink">
                    {Math.round(day.tempMax)}°
                  </span>
                  <span className="font-sans text-xs text-ink-soft">
                    {Math.round(day.tempMin)}°
                  </span>
                  {day.precipitationProbability > 0 && (
                    <span className="font-mono text-[9px] text-sky mt-1">
                      {day.precipitationProbability}%
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ── Rain/humidity trend chart (real forecast data — no SIMULATED tag) */}
        {precipPoints.length >= 2 && (
          <Card>
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-3">
              7-day rain chance
            </p>
            <TrendChart points={precipPoints} height={64} />
            <p className="font-sans text-xs text-ink-soft mt-2">
              Precipitation probability (%) from Open-Meteo daily forecast
            </p>
          </Card>
        )}

        {/* ── Irrigation recommendation — uses real advisory.irrigationAdvice ─ */}
        {advisory && (
          <Card>
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-2">
              Irrigation advisory
            </p>
            <p className="font-sans text-sm text-ink leading-relaxed mb-3">
              {advisory.irrigationAdvice}
            </p>
            {/* Signal chips indicate which real weather values drove this advice */}
            <div className="flex flex-wrap gap-1.5">
              <SignalChip icon="🌦" label={`Rain ${weather?.precipitationProbability ?? 0}%`} />
              <SignalChip icon="💧" label={`Humidity ${weather?.humidity ?? 0}%`} />
              {weather && weather.temperature > 32 && (
                <SignalChip icon="🌡" label={`Temp ${Math.round(weather.temperature)}°C`} />
              )}
            </div>
            {/* No confidence bar — generateAdvisory doesn't produce a confidence value */}
          </Card>
        )}

        {/* ── Spray + sowing advisory ───────────────────────────────────── */}
        {advisory && (
          <Card>
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-3">
              Farm advisories
            </p>
            <div className="space-y-3">
              {advisory.alert && (
                <div className="flex gap-2 p-3 bg-rust-soft border border-line rounded-xl">
                  <span>⚠️</span>
                  <p className="font-sans text-sm text-rust font-medium">{advisory.alert}</p>
                </div>
              )}
              <div className="flex justify-between font-sans text-sm">
                <span className="text-ink-soft">🌾 Spraying</span>
                <span className="text-ink text-right max-w-[65%]">{advisory.sprayAdvice}</span>
              </div>
              <div className="h-px bg-line" />
              <div className="flex justify-between font-sans text-sm">
                <span className="text-ink-soft">🌱 Sowing</span>
                <span className="text-ink text-right max-w-[65%]">{advisory.sowingAdvice}</span>
              </div>
            </div>
          </Card>
        )}

        {/* ── Per-field exposure notes ─────────────────────────────────── */}
        {fields.length > 0 && weather && (
          <section>
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-3">
              Field exposure notes
            </p>
            <p className="font-sans text-xs text-ink-soft mb-2">
              {/* Documented heuristic: simple crop lookup, not a model output */}
              Crop-specific rain sensitivity based on agronomic generalizations — not AI-generated.
            </p>
            <div className="space-y-2">
              {fields.map(field => {
                const { level, note } = cropRainNote(field.crop)
                return (
                  <Card key={field.id} padding="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-sans font-medium text-sm text-ink">{field.name}</p>
                        <p className="font-sans text-xs text-ink-soft mt-0.5 leading-relaxed">{note}</p>
                      </div>
                      <span className={`font-mono text-[10px] uppercase tracking-widest flex-shrink-0 mt-0.5 ${RAIN_LEVEL_CLASSES[level]}`}>
                        {level}
                      </span>
                    </div>
                  </Card>
                )
              })}
            </div>
          </section>
        )}

      </div>
    </div>
  )
}
