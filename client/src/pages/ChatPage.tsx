import FarmAdvisor from '../components/FarmAdvisor'

export default function ChatPage() {
  return (
    <div className="min-h-screen bg-paper pb-24">
      <div className="px-5 pt-5 pb-4">
        <h1 className="font-display text-[22px] font-semibold text-ink">AI Farm Advisor</h1>
        <p className="font-sans text-xs text-ink-soft mt-0.5">
          Ask anything about crops, diseases, soil, or farming practices
        </p>
      </div>
      <div className="px-5">
        <FarmAdvisor />
      </div>
    </div>
  )
}
