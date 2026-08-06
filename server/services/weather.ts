const OPEN_METEO_BASE = 'https://api.open-meteo.com/v1/forecast'
const GEOCODE_BASE = 'https://geocoding-api.open-meteo.com/v1/search'

export interface WeatherData {
  temperature: number
  feelsLike: number
  humidity: number
  windSpeed: number
  precipitationProbability: number
  weatherCode: number
  isDay: boolean
}

export interface ForecastDay {
  date: string
  tempMax: number
  tempMin: number
  precipitationProbability: number
  weatherCode: number
}

export interface GeocodeResult {
  name: string
  country: string
  latitude: number
  longitude: number
}

interface OpenMeteoResponse {
  current: {
    temperature_2m: number
    apparent_temperature: number
    relative_humidity_2m: number
    wind_speed_10m: number
    precipitation_probability: number | null
    weather_code: number
    is_day: number
  }
}

// Separate response shape for the forecast-only request
interface OpenMeteoForecastResponse {
  daily: {
    time: string[]
    temperature_2m_max: number[]
    temperature_2m_min: number[]
    precipitation_probability_max: number[]
    weather_code: number[]
  }
}

interface GeocodeResponse {
  results: Array<{
    name: string
    country: string
    latitude: number
    longitude: number
  }>
}

// fetchWeather — shape UNCHANGED, backward-compatible with WeatherCard.tsx
export async function fetchWeather(lat: number, lon: number): Promise<WeatherData> {
  const url = `${OPEN_METEO_BASE}?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation_probability,weather_code,wind_speed_10m,is_day&timezone=auto`

  const response = await fetch(url)
  if (!response.ok) {
    throw new Error('Failed to fetch weather data')
  }
  const data = (await response.json()) as OpenMeteoResponse
  const current = data.current

  return {
    temperature: current.temperature_2m,
    feelsLike: current.apparent_temperature,
    humidity: current.relative_humidity_2m,
    windSpeed: current.wind_speed_10m,
    precipitationProbability: current.precipitation_probability ?? 0,
    weatherCode: current.weather_code,
    isDay: current.is_day === 1
  }
}

/**
 * Fetches a 7-day daily forecast from Open-Meteo.
 * Called separately from fetchWeather so the existing WeatherData contract
 * (consumed by WeatherCard.tsx and its test mocks) is never changed.
 */
export async function fetchForecast(lat: number, lon: number): Promise<ForecastDay[]> {
  const url = `${OPEN_METEO_BASE}?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=auto`

  const response = await fetch(url)
  if (!response.ok) {
    throw new Error('Failed to fetch forecast data')
  }
  const data = (await response.json()) as OpenMeteoForecastResponse
  const d = data.daily

  return d.time.map((date, i) => ({
    date,
    tempMax: d.temperature_2m_max[i],
    tempMin: d.temperature_2m_min[i],
    precipitationProbability: d.precipitation_probability_max[i] ?? 0,
    weatherCode: d.weather_code[i],
  }))
}

export async function searchCity(query: string): Promise<GeocodeResult[]> {
  const url = `${GEOCODE_BASE}?name=${encodeURIComponent(query)}&count=5&language=en&format=json`
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error('Failed to search location')
  }
  const data = (await response.json()) as GeocodeResponse
  if (!data.results) return []

  return data.results.map((r) => ({
    name: r.name,
    country: r.country,
    latitude: r.latitude,
    longitude: r.longitude
  }))
}