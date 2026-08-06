import { useState } from 'react'
import { Card, StatBox, Pill, Chip, Toggle, SignalChip, TrendChart } from '../components/ui'

const trendData = [62, 65, 60, 70, 74, 71, 78, 82, 80, 85]
const secondaryData = [55, 58, 57, 63, 68, 66, 72, 76, 75, 79]

export default function UIPreview() {
  const [toggleA, setToggleA] = useState(true)
  const [toggleB, setToggleB] = useState(false)
  const [activeChip, setActiveChip] = useState<string | null>('wheat')

  const chips = ['wheat', 'corn', 'soy', 'tomato']

  return (
    <div className="min-h-screen bg-paper px-6 py-10">
      <div className="max-w-2xl mx-auto space-y-10">

        {/* ── Header ──────────────────────────────────────────────────────── */}
        <div className="border-b border-line pb-6">
          <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-2">
            Design System · Token Preview
          </p>
          <h1 className="font-display text-4xl font-semibold text-ink">
            FarmLens UI Components
          </h1>
          <p className="font-sans text-sm text-ink-soft mt-2">
            Visual verification of the Tier 2 token foundation and shared primitives.
          </p>
        </div>

        {/* ── Color Palette ───────────────────────────────────────────────── */}
        <section>
          <h2 className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-4">
            Color tokens
          </h2>
          <div className="grid grid-cols-4 gap-3 sm:grid-cols-8">
            {[
              ['paper',      '#F1EDE3'],
              ['paper-card', '#FBF8F0'],
              ['ink',        '#2C2A1F'],
              ['ink-soft',   '#5C5847'],
              ['moss',       '#41573A'],
              ['moss-deep',  '#2E3E28'],
              ['moss-soft',  '#E1E8D8'],
              ['rust',       '#A8503A'],
              ['rust-soft',  '#F0DDD4'],
              ['gold',       '#B8912B'],
              ['gold-soft',  '#F3E7C4'],
              ['sky',        '#3D5E7A'],
              ['sky-deep',   '#2A4457'],
              ['sky-soft',   '#DCE6EC'],
              ['line',       '#DCD5C3'],
            ].map(([name, hex]) => (
              <div key={name} className="flex flex-col items-center gap-1.5">
                <div
                  className="w-full h-10 rounded-lg border border-line"
                  style={{ backgroundColor: hex }}
                />
                <span className="font-mono text-[9px] text-ink-soft text-center leading-tight">
                  {name}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* ── Typography ──────────────────────────────────────────────────── */}
        <section>
          <h2 className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-4">
            Typography
          </h2>
          <Card>
            <p className="font-display text-4xl font-semibold text-ink mb-1">
              Fraunces — Display
            </p>
            <p className="font-sans text-base text-ink mb-1">
              Work Sans — Body & UI labels
            </p>
            <p className="font-mono text-sm text-ink-soft">
              JetBrains Mono — Data, tags, labels
            </p>
          </Card>
        </section>

        {/* ── Card ────────────────────────────────────────────────────────── */}
        <section>
          <h2 className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-4">
            Card
          </h2>
          <div className="space-y-3">
            <Card>
              <p className="font-sans text-sm text-ink-soft">Default Card — <code className="font-mono text-xs">padding="p-6"</code></p>
            </Card>
            <Card padding="p-4">
              <p className="font-sans text-sm text-ink-soft">Compact Card — <code className="font-mono text-xs">padding="p-4"</code></p>
            </Card>
          </div>
        </section>

        {/* ── StatBox ─────────────────────────────────────────────────────── */}
        <section>
          <h2 className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-4">
            StatBox
          </h2>
          <Card>
            <div className="grid grid-cols-3 gap-6">
              <StatBox value="87%" label="Health Score" />
              <StatBox value="12" label="Scans Run" />
              <StatBox value="3.4 ac" label="Affected Area" />
            </div>
          </Card>
        </section>

        {/* ── Pill ────────────────────────────────────────────────────────── */}
        <section>
          <h2 className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-4">
            Pill — severity variants
          </h2>
          <Card>
            <div className="flex flex-wrap gap-3">
              <Pill variant="low">Low Risk</Pill>
              <Pill variant="medium">Medium Risk</Pill>
              <Pill variant="high">High Risk</Pill>
            </div>
          </Card>
        </section>

        {/* ── Chip ────────────────────────────────────────────────────────── */}
        <section>
          <h2 className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-4">
            Chip — active filter state
          </h2>
          <Card>
            <div className="flex flex-wrap gap-2">
              {chips.map((c) => (
                <button key={c} onClick={() => setActiveChip(c)} className="focus-visible:outline-none">
                  <Chip active={activeChip === c}>{c}</Chip>
                </button>
              ))}
            </div>
          </Card>
        </section>

        {/* ── Toggle ──────────────────────────────────────────────────────── */}
        <section>
          <h2 className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-4">
            Toggle
          </h2>
          <Card>
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <Toggle checked={toggleA} onChange={setToggleA} label="Notifications" />
                <span className="font-sans text-sm text-ink-soft">
                  Notifications — <span className="font-mono text-ink">{toggleA ? 'on' : 'off'}</span>
                </span>
              </div>
              <div className="flex items-center gap-3">
                <Toggle checked={toggleB} onChange={setToggleB} label="Auto-analyze" />
                <span className="font-sans text-sm text-ink-soft">
                  Auto-analyze — <span className="font-mono text-ink">{toggleB ? 'on' : 'off'}</span>
                </span>
              </div>
            </div>
          </Card>
        </section>

        {/* ── SignalChip ───────────────────────────────────────────────────── */}
        <section>
          <h2 className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-4">
            SignalChip — reasoning-trail tags
          </h2>
          <Card>
            <div className="flex flex-wrap gap-2">
              <SignalChip icon="🌡" label="Temp 28°C" />
              <SignalChip icon="💧" label="Humidity 74%" />
              <SignalChip icon="🌱" label="Stage: Flowering" />
              <SignalChip icon="📍" label="Punjab, IN" />
              <SignalChip icon="🔬" label="Fusarium wilt" />
            </div>
          </Card>
        </section>

        {/* ── TrendChart ──────────────────────────────────────────────────── */}
        <section>
          <h2 className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-4">
            TrendChart
          </h2>
          <div className="space-y-4">
            <Card>
              <p className="font-mono text-[10px] uppercase text-ink-soft mb-3">
                Primary only
              </p>
              <TrendChart points={trendData} height={72} />
            </Card>
            <Card>
              <p className="font-mono text-[10px] uppercase text-ink-soft mb-3">
                Primary + secondary (dashed)
              </p>
              <TrendChart points={trendData} secondaryPoints={secondaryData} height={72} />
            </Card>
            <Card>
              <p className="font-mono text-[10px] uppercase text-ink-soft mb-3">
                Simulated flag
              </p>
              <TrendChart points={trendData} secondaryPoints={secondaryData} simulated height={72} />
            </Card>
          </div>
        </section>

        {/* ── Combination card ────────────────────────────────────────────── */}
        <section>
          <h2 className="font-mono text-[11px] uppercase tracking-widest text-ink-soft mb-4">
            Composed example
          </h2>
          <Card>
            <div className="flex items-start justify-between mb-3">
              <div>
                <p className="font-display text-xl font-semibold text-ink">North Field</p>
                <p className="font-sans text-xs text-ink-soft mt-0.5">Wheat · 42 ac</p>
              </div>
              <Pill variant="medium">Medium Risk</Pill>
            </div>
            <TrendChart points={trendData} secondaryPoints={secondaryData} height={64} className="mb-3" />
            <div className="flex flex-wrap gap-1.5 mb-4">
              <SignalChip icon="🌡" label="28°C" />
              <SignalChip icon="💧" label="74% RH" />
              <SignalChip icon="🌱" label="Flowering" />
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-line">
              <div className="flex gap-3">
                <StatBox value="82%" label="Health" />
                <StatBox value="4" label="Alerts" />
              </div>
              <Toggle checked={toggleA} onChange={setToggleA} label="Monitoring active" />
            </div>
          </Card>
        </section>

        <footer className="text-center pt-6 border-t border-line">
          <p className="font-mono text-[10px] text-ink-soft">
            FarmLens AI · Design Token Preview · Tier 2
          </p>
        </footer>
      </div>
    </div>
  )
}
