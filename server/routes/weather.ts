import { Router } from 'express'
import { fetchWeather, fetchForecast, searchCity } from '../services/weather'
import { generateAdvisory } from '../services/farmAdvisory'
import logger from '../services/logger'

const router = Router()

router.get('/', async (req, res) => {
  try {
    const lat = parseFloat(req.query.lat as string)
    const lon = parseFloat(req.query.lon as string)

    if (isNaN(lat) || isNaN(lon)) {
      return res.status(400).json({ error: 'lat and lon query params are required' })
    }
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return res.status(400).json({ error: 'lat must be -90..90 and lon must be -180..180' })
    }

    // fetchWeather is called first — if it throws we return 500 as before.
    // fetchForecast is called independently so a forecast failure never breaks
    // the existing weather + advisory response that WeatherCard.tsx depends on.
    const weather = await fetchWeather(lat, lon)
    const advisory = generateAdvisory(weather)

    let forecast: unknown[] = []
    try {
      forecast = await fetchForecast(lat, lon)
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
