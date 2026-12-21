import request from 'supertest'
import express from 'express'
import weatherRouter from '../routes/weather'

// ── Mock the weather and farmAdvisory services ──────────────────────────────
jest.mock('../services/weather', () => ({
  fetchWeather: jest.fn(),
  searchCity: jest.fn()
}))
jest.mock('../services/farmAdvisory', () => ({
  generateAdvisory: jest.fn()
}))
import { fetchWeather, searchCity } from '../services/weather'
import { generateAdvisory } from '../services/farmAdvisory'

const mockFetchWeather = fetchWeather as jest.Mock
const mockSearchCity = searchCity as jest.Mock
const mockGenerateAdvisory = generateAdvisory as jest.Mock

const app = express()
app.use(express.json())
app.use('/api/weather', weatherRouter)

const fakeWeather = {
  temperature: 24,
  feelsLike: 22,
  humidity: 60,
  windSpeed: 10,
  precipitationProbability: 20,
  weatherCode: 1,
  isDay: true
}

const fakeAdvisory = {
  sprayAdvice: 'Conditions are favorable.',
  irrigationAdvice: 'Check soil moisture.',
  sowingAdvice: 'Stable conditions.',
  alert: null
}

describe('GET /api/weather', () => {
  beforeEach(() => {
    mockFetchWeather.mockReset()
    mockGenerateAdvisory.mockReset()
  })

  it('returns 400 when lat/lon are missing', async () => {
    const res = await request(app).get('/api/weather')
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/lat/i)
  })

  it('returns 400 when lat/lon are not valid numbers', async () => {
    const res = await request(app).get('/api/weather?lat=abc&lon=xyz')
    expect(res.status).toBe(400)
  })

  it('rejects out-of-range and partially numeric coordinate strings', async () => {
    expect((await request(app).get('/api/weather?lat=91&lon=0')).status).toBe(400)
    expect((await request(app).get('/api/weather?lat=40north&lon=20')).status).toBe(400)
  })

  it('returns 200 with weather and advisory on valid coords', async () => {
    mockFetchWeather.mockResolvedValue(fakeWeather)
    mockGenerateAdvisory.mockReturnValue(fakeAdvisory)

    const res = await request(app).get('/api/weather?lat=40.7&lon=-74.0')
    expect(res.status).toBe(200)
    expect(res.body).toHaveProperty('weather')
    expect(res.body).toHaveProperty('advisory')
    expect(res.body.weather.temperature).toBe(24)
    expect(res.body.advisory.alert).toBeNull()
  })

  it('returns 500 when fetchWeather throws', async () => {
    mockFetchWeather.mockRejectedValue(new Error('API down'))
    const res = await request(app).get('/api/weather?lat=40.7&lon=-74.0')
    expect(res.status).toBe(500)
  })
})

describe('GET /api/weather/search', () => {
  beforeEach(() => mockSearchCity.mockReset())

  it('returns 400 when city param is missing', async () => {
    const res = await request(app).get('/api/weather/search')
    expect(res.status).toBe(400)
  })

  it('returns 400 when city query is too short (< 2 chars)', async () => {
    const res = await request(app).get('/api/weather/search?city=a')
    expect(res.status).toBe(400)
  })

  it('returns 200 with city results on a valid query', async () => {
    mockSearchCity.mockResolvedValue([
      { name: 'London', country: 'GB', latitude: 51.5, longitude: -0.1 }
    ])
    const res = await request(app).get('/api/weather/search?city=London')
    expect(res.status).toBe(200)
    expect(res.body.results).toHaveLength(1)
    expect(res.body.results[0].name).toBe('London')
  })
})
