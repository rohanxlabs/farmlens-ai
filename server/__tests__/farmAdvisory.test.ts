import { generateAdvisory } from '../services/farmAdvisory'

describe('generateAdvisory', () => {
  const base = {
    temperature: 22,
    feelsLike: 20,
    humidity: 55,
    windSpeed: 8,
    precipitationProbability: 20,
    weatherCode: 1,
    isDay: true
  }

  describe('sprayAdvice', () => {
    it('returns favorable advice under normal conditions', () => {
      const { sprayAdvice } = generateAdvisory(base)
      expect(sprayAdvice).toMatch(/favorable/i)
    })

    it('warns about wind when windSpeed > 15', () => {
      const { sprayAdvice } = generateAdvisory({ ...base, windSpeed: 20 })
      expect(sprayAdvice).toMatch(/wind/i)
    })

    it('warns about rain when precipitationProbability > 50', () => {
      const { sprayAdvice } = generateAdvisory({ ...base, precipitationProbability: 60 })
      expect(sprayAdvice).toMatch(/rain/i)
    })
  })

  describe('irrigationAdvice', () => {
    it('returns default soil check advice under normal conditions', () => {
      const { irrigationAdvice } = generateAdvisory(base)
      expect(irrigationAdvice).toMatch(/soil/i)
    })

    it('suggests skipping irrigation when precipitationProbability > 60', () => {
      const { irrigationAdvice } = generateAdvisory({ ...base, precipitationProbability: 65 })
      expect(irrigationAdvice).toMatch(/skip/i)
    })

    it('suggests increased irrigation when hot and dry', () => {
      const { irrigationAdvice } = generateAdvisory({ ...base, temperature: 35, humidity: 30 })
      expect(irrigationAdvice).toMatch(/increase/i)
    })
  })

  describe('sowingAdvice', () => {
    it('returns stable conditions advice under normal conditions', () => {
      const { sowingAdvice } = generateAdvisory(base)
      expect(sowingAdvice).toMatch(/stable/i)
    })

    it('suggests postponing sowing when precipitationProbability > 70', () => {
      const { sowingAdvice } = generateAdvisory({ ...base, precipitationProbability: 75 })
      expect(sowingAdvice).toMatch(/postpone/i)
    })

    it('suggests cold-tolerant varieties when temperature < 10', () => {
      const { sowingAdvice } = generateAdvisory({ ...base, temperature: 5 })
      expect(sowingAdvice).toMatch(/cold/i)
    })
  })

  describe('alert', () => {
    it('returns null alert under normal conditions', () => {
      const { alert } = generateAdvisory(base)
      expect(alert).toBeNull()
    })

    it('issues wind alert when windSpeed > 30', () => {
      const { alert } = generateAdvisory({ ...base, windSpeed: 35 })
      expect(alert).toMatch(/wind/i)
    })

    it('issues rainfall alert when precipitationProbability > 80', () => {
      const { alert } = generateAdvisory({ ...base, precipitationProbability: 85 })
      expect(alert).toMatch(/rain/i)
    })
  })
})
