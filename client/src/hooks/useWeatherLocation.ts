import { useState, useEffect, useCallback } from 'react'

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

export interface FarmAdvisory {
  sprayAdvice: string
  irrigationAdvice: string
  sowingAdvice: string
  alert: string | null
}

export interface CityResult {
  name: string
  country: string
  latitude: number
  longitude: number
}

interface WeatherLocationState {
  weather: WeatherData | null
  forecast: ForecastDay[]
  advisory: FarmAdvisory | null
  loading: boolean
  error: string | null
  cityQuery: string
  setCityQuery: (q: string) => void
  cityResults: CityResult[]
  handleCitySearch: () => Promise<void>
  selectCity: (city: CityResult) => void
  locationName: string | null
}

/**
 * Shared hook — mirrors the exact geolocation-then-city-search pattern
 * from WeatherCard.tsx (geolocation on mount, city search as fallback).
 * Used by WeatherDetail.tsx so that logic is not duplicated.
 */
export function useWeatherLocation(): WeatherLocationState {
  const [weather,      setWeather]      = useState<WeatherData | null>(null)
  const [forecast,     setForecast]     = useState<ForecastDay[]>([])
  const [advisory,     setAdvisory]     = useState<FarmAdvisory | null>(null)
  const [loading,      setLoading]      = useState(true)
  const [error,        setError]        = useState<string | null>(null)
  const [cityQuery,    setCityQuery]    = useState('')
  const [cityResults,  setCityResults]  = useState<CityResult[]>([])
  const [locationName, setLocationName] = useState<string | null>(null)

  const loadWeather = useCallback(async (lat: number, lon: number, name?: string) => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/weather?lat=${lat}&lon=${lon}`)
      if (!res.ok) throw new Error('Weather request failed')
      const data = await res.json()
      setWeather(data.weather ?? null)
      setAdvisory(data.advisory ?? null)
      setForecast(Array.isArray(data.forecast) ? data.forecast : [])
      if (name) setLocationName(name)
    } catch {
      setError('Could not load weather. Try searching your city below.')
    } finally {
      setLoading(false)
    }
  }, [])

  // Geolocation on mount — same pattern as WeatherCard
  useEffect(() => {
    if (!navigator.geolocation) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronous capability check before any async work; no cascade risk
      setError('Location not supported. Search your city below.')
       
      setLoading(false)
      return
    }
    navigator.geolocation.getCurrentPosition(
      pos => loadWeather(pos.coords.latitude, pos.coords.longitude),
      () => {
        setError('Location permission denied. Search your city below.')
        setLoading(false)
      },
      { timeout: 8000 }
    )
  }, [loadWeather])

  const handleCitySearch = useCallback(async () => {
    if (cityQuery.trim().length < 2) return
    try {
      const res = await fetch(`/api/weather/search?city=${encodeURIComponent(cityQuery)}`)
      const data = await res.json()
      setCityResults(data.results ?? [])
    } catch {
      setCityResults([])
    }
  }, [cityQuery])

  const selectCity = useCallback((city: CityResult) => {
    setCityResults([])
    setCityQuery(city.name)
    setLocationName(`${city.name}, ${city.country}`)
    loadWeather(city.latitude, city.longitude, `${city.name}, ${city.country}`)
  }, [loadWeather])

  return {
    weather, forecast, advisory, loading, error,
    cityQuery, setCityQuery, cityResults,
    handleCitySearch, selectCity, locationName,
  }
}
