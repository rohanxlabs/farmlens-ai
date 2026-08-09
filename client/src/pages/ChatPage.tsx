import FarmAdvisor from '../components/FarmAdvisor'

export default function ChatPage() {
  return (
    <div
      className="pb-28"
      style={{
        background: 'radial-gradient(circle at 10% 0%, rgba(92, 130, 91, 0.07), transparent 30%), #F3F0E7',
      }}
    >
      <div className="px-5 pt-5 pb-4">
        <p className="font-mono text-[10px] uppercase tracking-widest text-ink-soft mb-1">Intelligence</p>
        <h1 className="font-display text-[22px] font-semibold text-ink">Farm Advisor</h1>
        <p className="font-sans text-[12.5px] text-ink-soft mt-0.5">
          Ask anything about crops, diseases, soil, or farming practices
        </p>
      </div>
      <div className="px-5 pb-6">
        <FarmAdvisor />
      </div>
    </div>
  )
}
