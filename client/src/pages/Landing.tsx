import { useNavigate, useLocation } from 'react-router-dom'
import { useState, useEffect } from 'react'
import AuthModal from '../components/auth/AuthModal'

export default function Landing() {
  const navigate = useNavigate()
  const location = useLocation()
  const [authModalOpen, setAuthModalOpen] = useState(false)

  useEffect(() => {
    if (location.state?.authRequired) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: opens modal on redirect
      setAuthModalOpen(true)
      navigate(location.pathname, { replace: true, state: {} })
    }
  }, [location, navigate])

  const scrollToFeatures = () => {
    document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <div className="min-h-screen bg-paper text-ink font-sans antialiased relative overflow-x-hidden">

      {/* Dot-grid grain texture */}
      <div
        className="fixed inset-0 pointer-events-none z-0"
        style={{
          backgroundImage: 'radial-gradient(#DCD5C3 1px, transparent 1px)',
          backgroundSize: '22px 22px',
          opacity: 0.35,
        }}
      />

      {/* ── NAVBAR ─────────────────────────────────────────────────────────── */}
      <nav
        className="sticky top-0 z-50 border-b border-line"
        style={{ background: 'rgba(241,237,227,0.9)', backdropFilter: 'blur(10px)' }}
      >
        <div className="max-w-[1100px] mx-auto px-6 py-4 flex items-center justify-between">
          {/* Logo */}
          <div className="flex items-center gap-2 font-display font-semibold text-[19px] text-ink">
            <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none">
              <path d="M12 2C8 6 5 10 5 14a7 7 0 0014 0c0-4-3-8-7-12z" fill="#41573A" />
              <path d="M12 6v14" stroke="#F1EDE3" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
            FarmLens AI
          </div>

          <button
            onClick={() => setAuthModalOpen(true)}
            className="
              inline-flex items-center gap-2 px-4 py-2 rounded-lg
              bg-moss text-paper-card font-semibold text-[13px]
              border border-moss
              transition-all duration-200 hover:bg-moss-deep hover:-translate-y-px
            "
          >
            Get started →
          </button>
        </div>
      </nav>

      {/* ── HERO ───────────────────────────────────────────────────────────── */}
      <section className="max-w-[820px] mx-auto px-6 pt-[88px] pb-14 text-center relative z-[1]">
        {/* Stamp badge */}
        <span className="
          inline-flex items-center gap-2 px-4 py-1.5 rounded-full
          border border-moss bg-moss-soft text-moss-deep
          font-mono text-[11.5px] uppercase tracking-[0.06em]
          mb-7
        ">
          <span className="w-1.5 h-1.5 rounded-full bg-moss" />
          Powered by Vision AI
        </span>

        {/* Headline */}
        <h1
          className="font-display font-semibold text-ink leading-[1.08] tracking-tight mb-[22px]"
          style={{ fontSize: 'clamp(38px, 6.5vw, 56px)' }}
        >
          Review crop symptoms<br />
          <em className="not-italic text-rust font-medium">with AI-assisted insights</em>
        </h1>

        <p className="text-ink-soft text-[17px] leading-[1.65] max-w-[520px] mx-auto mb-9">
          Upload a crop photo to review an AI-assisted candidate diagnosis,
          visible symptoms, and source-backed non-chemical management information when available.
        </p>

        {/* CTA buttons */}
        <div className="flex gap-3 justify-center flex-wrap mb-14">
          <button
            onClick={() => setAuthModalOpen(true)}
            className="
              inline-flex items-center gap-2 px-[30px] py-[14px] rounded-xl
              bg-moss text-paper-card font-semibold text-[15px]
              border border-moss
              transition-all duration-200 hover:bg-moss-deep hover:-translate-y-px
            "
          >
            Analyze your crop →
          </button>
          <button
            onClick={scrollToFeatures}
            className="
              inline-flex items-center gap-2 px-[30px] py-[14px] rounded-xl
              bg-transparent text-ink font-semibold text-[15px]
              border border-line
              transition-all duration-200 hover:border-ink-soft hover:bg-paper-card
            "
          >
            See how it works ↓
          </button>
        </div>

        {/* Stats bar */}
        <div
          className="flex flex-wrap justify-center border-t border-b border-line py-7 max-w-[640px] mx-auto"
          style={{ gap: 0 }}
        >
          {[
              { value: '4', label: 'Advisor tools' },
              { value: 'Rules', label: 'Insight triggers' },
              { value: 'Sources', label: 'Reference guidance' },
            ].map((stat, i, arr) => (
            <div
              key={stat.label}
              className="flex-1 min-w-[140px] text-center px-4 relative"
            >
              {i < arr.length - 1 && (
                <span
                  className="absolute right-0 top-[10%] bottom-[10%] w-px bg-line"
                  aria-hidden="true"
                />
              )}
              <div className="font-display font-semibold text-[30px] text-rust leading-none">
                {stat.value}
              </div>
              <div className="font-mono text-[11px] text-ink-soft mt-2 uppercase tracking-[0.03em]">
                {stat.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── LEAF DIVIDER ───────────────────────────────────────────────────── */}
      <div className="flex items-center justify-center gap-3.5 pt-16 pb-2 text-moss px-6 relative z-[1]">
        <span className="h-px w-16 bg-line" />
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
          <path d="M12 2C8 6 5 10 5 14a7 7 0 0014 0c0-4-3-8-7-12z" fill="#41573A" />
        </svg>
        <span className="h-px w-16 bg-line" />
      </div>

      {/* ── HOW IT WORKS ───────────────────────────────────────────────────── */}
      <section className="relative z-[1]">
        <div className="text-center mb-11">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-rust font-semibold mb-2.5">
            How it works
          </p>
          <h2 className="font-display font-semibold text-[34px] text-ink">
            Three steps to review crop health
          </h2>
        </div>

        <div className="max-w-[980px] mx-auto px-6 pb-20 grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
          {[
            { num: '01', title: 'Upload photo',   desc: 'Take a photo of your crop and upload it from any device — phone, tablet, or desktop.' },
            { num: '02', title: 'Review candidate', desc: 'The vision model describes visible symptoms and gives an uncalibrated confidence estimate for a candidate diagnosis.' },
            { num: '03', title: 'Explore guidance', desc: 'Review non-chemical management information with its reference sources when relevant evidence is available.' },
          ].map(step => (
            <div
              key={step.num}
              className="
                bg-paper-card border border-line rounded-2xl p-7
                transition-all duration-200 hover:-translate-y-1 hover:border-moss
              "
            >
              <span className="
                font-mono text-[13px] text-gold font-semibold
                bg-gold-soft inline-block px-2.5 py-0.5 rounded-md mb-[18px]
              ">
                {step.num}
              </span>
              <h3 className="font-display font-semibold text-[19px] text-ink mb-2">{step.title}</h3>
              <p className="text-ink-soft text-[14px] leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── FEATURES ───────────────────────────────────────────────────────── */}
      <section id="features" className="max-w-[980px] mx-auto px-6 pb-20 relative z-[1]">
        <div className="text-center mb-11">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-rust font-semibold mb-2.5">
            Features
          </p>
          <h2 className="font-display font-semibold text-[34px] text-ink">
            Everything you need
          </h2>
        </div>

        <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
          {[
            { icon: '🔬', title: 'Candidate assessment', desc: 'Review visible symptoms and an AI-assisted candidate diagnosis.' },
            { icon: '📊', title: 'Model estimate', desc: 'See an uncalibrated confidence estimate alongside the image assessment.' },
            { icon: '🌱', title: 'Non-chemical guidance', desc: 'Review source-backed management information when suitable references are available.' },
            { icon: '📱', title: 'Mobile friendly',   desc: 'Works on any device, no app download.' },
            { icon: '🔑', title: 'Provider access', desc: 'Requires OpenRouter and Groq API access; provider limits or charges may apply.' },
            { icon: '🌿', title: 'Field and weather context', desc: 'Use your field records and weather in the Farm Advisor.' },
          ].map(f => (
            <div
              key={f.title}
              className="
                bg-paper border border-line rounded-[14px] p-[22px]
                transition-all duration-200 hover:border-sky hover:bg-paper-card
              "
            >
              <div className="
                w-[38px] h-[38px] rounded-[10px] bg-moss-soft
                flex items-center justify-center text-[18px] mb-3.5
              ">
                {f.icon}
              </div>
              <h3 className="text-[15px] font-semibold text-ink mb-1">{f.title}</h3>
              <p className="text-[13px] text-ink-soft leading-[1.55]">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── CTA ────────────────────────────────────────────────────────────── */}
      <section className="max-w-[680px] mx-auto px-6 pb-24 relative z-[1]">
        <div
          className="bg-moss-deep rounded-[20px] px-9 py-14 text-center relative overflow-hidden"
        >
          {/* dot texture overlay */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundImage: 'radial-gradient(rgba(241,237,227,0.06) 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }}
          />
          <h2 className="font-display font-semibold text-[32px] text-paper mb-3.5 relative">
            Ready to protect<br />your crops?
          </h2>
          <p className="text-[15px] mb-7 relative" style={{ color: 'rgba(241,237,227,0.65)' }}>
            Start detecting diseases for free. No account needed.
          </p>
          <button
            onClick={() => setAuthModalOpen(true)}
            className="
              inline-flex items-center gap-2 px-[30px] py-[14px] rounded-xl
              bg-gold text-moss-deep font-semibold text-[15px]
              border border-gold relative
              transition-all duration-200 hover:brightness-110
            "
          >
            Start analyzing now →
          </button>
        </div>
      </section>

      {/* ── FOOTER ─────────────────────────────────────────────────────────── */}
      <footer className="border-t border-line px-6 py-8 text-center relative z-[1]">
        <p className="text-ink-soft text-[13px] mb-1.5">🌿 FarmLens AI — Built by Rohan</p>
        <p className="font-mono text-[12px]" style={{ color: '#948F79' }}>
          Powered by Groq · React · Express · PostgreSQL + pgvector
        </p>
      </footer>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={() => navigate('/dashboard', { replace: true })}
      />
    </div>
  )
}
