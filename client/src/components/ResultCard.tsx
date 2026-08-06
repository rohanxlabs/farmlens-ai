import { useEffect, useState } from 'react';
import { Pill } from './ui';

export interface AnalysisResult {
  disease: string;
  confidence: number;
  severity: 'Low' | 'Medium' | 'High' | 'None';
  affectedArea: string;
  treatment: {
    pesticide: string;
    dosage: string;
    schedule: string;
  };
  description: string;
}

interface ResultCardProps {
  result: AnalysisResult;
}

function severityToPillVariant(severity: AnalysisResult['severity']): 'low' | 'medium' | 'high' {
  if (severity === 'High') return 'high';
  if (severity === 'Medium') return 'medium';
  return 'low';
}

export default function ResultCard({ result }: ResultCardProps) {
  // mounted is set synchronously once the component first renders — no effect needed
  const [mounted] = useState(true);
  const [confidenceWidth, setConfidenceWidth] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setConfidenceWidth(result.confidence), 400);
    return () => clearTimeout(timer);
  }, [result.confidence]);

  const isHealthy = result.disease === 'Healthy';

  return (
    <div
      className="w-full bg-paper-card border border-line rounded-2xl p-5 space-y-5 transition-all duration-400"
      style={{
        opacity: mounted ? 1 : 0,
        transform: mounted ? 'translateY(0)' : 'translateY(16px)',
        transition: 'opacity 0.4s ease, transform 0.4s ease',
      }}
    >
      {/* Status badge */}
      <div className="flex items-center justify-between">
        <span
          className={`inline-flex items-center gap-1.5 font-sans text-xs font-semibold px-3 py-1 rounded-full border ${
            isHealthy
              ? 'bg-moss-soft text-moss-deep border-moss-soft'
              : result.severity === 'High'
              ? 'bg-rust-soft text-rust border-rust-soft'
              : 'bg-gold-soft text-gold border-gold-soft'
          }`}
        >
          {isHealthy ? '✓ Healthy' : result.severity === 'High' ? '✕ Severe Infection' : '⚠ Disease Detected'}
        </span>
        {!isHealthy && (
          <Pill variant={severityToPillVariant(result.severity)}>
            {result.severity}
          </Pill>
        )}
      </div>

      {/* Disease name + description */}
      <div>
        <h2 className="font-display text-2xl font-semibold text-ink mb-1">
          {result.disease}
        </h2>
        <p className="font-sans text-sm text-ink-soft leading-relaxed">
          {result.description}
        </p>
      </div>

      {/* Confidence bar */}
      <div>
        <div className="flex justify-between items-center mb-1.5">
          <span className="font-mono text-[11px] uppercase tracking-widest text-ink-soft">Confidence</span>
          <span className="font-mono text-sm font-medium text-moss">{result.confidence}%</span>
        </div>
        <div
          role="progressbar"
          aria-label="Confidence"
          aria-valuenow={result.confidence}
          aria-valuemin={0}
          aria-valuemax={100}
          className="w-full h-1.5 bg-line rounded-full overflow-hidden"
        >
          <div
            className="h-full rounded-full bg-moss transition-all duration-1000"
            style={{ width: `${confidenceWidth}%` }}
          />
        </div>
        {result.affectedArea && (
          <p className="font-sans text-xs text-ink-soft mt-1.5">
            Affected area: {result.affectedArea}
          </p>
        )}
      </div>

      {/* Treatment plan */}
      {!isHealthy && (
        <div className="bg-paper border border-line rounded-xl p-4 space-y-2">
          <p className="font-sans text-xs font-semibold text-ink mb-1">Treatment plan</p>
          {[
            { label: 'Pesticide', value: result.treatment.pesticide },
            { label: 'Dosage',    value: result.treatment.dosage },
            { label: 'Schedule',  value: result.treatment.schedule },
          ]
            .filter(item => item.value)
            .map((item, i, arr) => (
              <div
                key={item.label}
                className={`flex justify-between font-sans text-sm ${i < arr.length - 1 ? 'pb-2 border-b border-line' : ''}`}
              >
                <span className="text-ink-soft">{item.label}</span>
                <span className="text-ink font-medium text-right max-w-[60%]">{item.value}</span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
