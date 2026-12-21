import { Router } from 'express'
import { fetchWeather, fetchForecast, searchCity } from '../services/weather'
import { generateAdvisory } from '../services/farmAdvisory'
import logger from '../services/logger'
import { validateCoordinates } from '../services/coordinates'

const router = Router()

router.get('/', async (req, res) => {
  try {
    const latRaw = req.query.lat
    const lonRaw = req.query.lon
    const lat = typeof latRaw === 'string' && latRaw.trim() ? Number(latRaw) : undefined
    const lon = typeof lonRaw === 'string' && lonRaw.trim() ? Number(lonRaw) : undefined
    const coordinates = validateCoordinates(lat, lon)

    if (coordinates.status === 'absent') {
      return res.status(400).json({ error: 'lat and lon query params are required' })
    }
    if (coordinates.status === 'invalid') {
      return res.status(400).json({ error: coordinates.message })
    }

    // fetchWeather is called first — if it throws we return 500 as before.
    // fetchForecast is called independently so a forecast failure never breaks
    // the existing weather + advisory response that WeatherCard.tsx depends on.
    const weather = await fetchWeather(coordinates.lat, coordinates.lon)
    const advisory = generateAdvisory(weather)

    let forecast: unknown[] = []
    try {
      forecast = await fetchForecast(coordinates.lat, coordinates.lon)
    } catch {
      // Forecast fetch failed — return empty array, don't break the main response
    }

    res.json({ weather, advisory, forecast })
  } catch (err) {
    logger.error({ err }, 'Weather fetch error')
    res.status(500).json({ error: 'Failed to fetch weather data' })
  }
})

router.get('/search', async (req, res) => {
  try {
    const query = req.query.city as string

    if (!query || query.trim().length < 2) {
      return res.status(400).json({ error: 'city query param is required (min 2 characters)' })
    }
    if (query.length > 100) {
      return res.status(400).json({ error: 'city query is too long (max 100 characters)' })
    }

    const results = await searchCity(query)
    res.json({ results })
  } catch (err) {
    logger.error({ err }, 'City search error')
    res.status(500).json({ error: 'Failed to search city' })
  }
})

export default router
