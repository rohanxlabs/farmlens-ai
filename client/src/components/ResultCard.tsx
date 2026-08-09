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
  const [mounted] = useState(true);
  const [confidenceWidth, setConfidenceWidth] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setConfidenceWidth(result.confidence), 400);
    return () => clearTimeout(timer);
  }, [result.confidence]);

  const isHealthy = result.disease === 'Healthy';

  return (
    <div
      className="w-full space-y-4"
      style={{
        opacity: mounted ? 1 : 0,
        transform: mounted ? 'translateY(0)' : 'translateY(16px)',
        transition: 'opacity 0.35s ease, transform 0.35s ease',
      }}
    >
      {/* Main diagnosis glass card */}
      <div
        style={{
          background: 'rgba(255,255,255,0.62)',
          backdropFilter: 'blur(18px)',
          WebkitBackdropFilter: 'blur(18px)',
          border: '1px solid rgba(255,255,255,0.68)',
          borderRadius: '18px',
          padding: '20px',
          boxShadow: '0 12px 40px rgba(23,59,42,0.08)',
        }}
      >
        {/* Status badge */}
        <div className="flex items-center justify-between mb-4">
          <span
            className={`inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold px-3 py-1.5 rounded-full`}
            style={
              isHealthy
                ? { background: '#DCE8D8', color: '#173B2A' }
                : result.severity === 'High'
                ? { background: '#F3E0DC', color: '#A94D3F' }
                : { background: '#F3E7C4', color: '#B78635' }
            }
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
        <div className="mb-4">
          <h2 className="font-display text-[22px] font-semibold text-ink mb-1">
            {result.disease}
          </h2>
          <p className="font-sans text-[13px] text-ink-soft leading-relaxed">
            {result.description}
          </p>
        </div>

        {/* Confidence bar */}
        <div>
          <div className="flex justify-between items-center mb-1.5">
            <span className="font-mono text-[10px] uppercase tracking-widest text-ink-soft">Confidence</span>
            <span className="font-mono text-[13px] font-semibold" style={{ color: '#173B2A' }}>{result.confidence}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Confidence"
            aria-valuenow={result.confidence}
            aria-valuemin={0}
            aria-valuemax={100}
            className="w-full h-1.5 rounded-full overflow-hidden"
            style={{ background: 'rgba(23,59,42,0.10)' }}
          >
            <div
              className="h-full rounded-full transition-all duration-1000"
              style={{
                width: `${confidenceWidth}%`,
                background: isHealthy ? '#4D8058' : result.severity === 'High' ? '#A94D3F' : '#B78635',
              }}
            />
          </div>
          {result.affectedArea && (
            <p className="font-sans text-[11px] text-ink-soft mt-1.5">
              Affected area: {result.affectedArea}
            </p>
          )}
        </div>
      </div>

      {/* Treatment plan — separate card */}
      {!isHealthy && (
        <div className="card p-4 space-y-2.5">
          <p className="font-mono text-[10px] uppercase tracking-widest text-ink-soft mb-1">Treatment plan</p>
          {[
            { label: 'Pesticide', value: result.treatment.pesticide },
            { label: 'Dosage',    value: result.treatment.dosage },
            { label: 'Schedule',  value: result.treatment.schedule },
          ]
            .filter(item => item.value)
            .map((item, i, arr) => (
              <div
                key={item.label}
                className={`flex justify-between font-sans text-sm ${i < arr.length - 1 ? 'pb-2.5 border-b border-[rgba(23,59,42,0.07)]' : ''}`}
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
