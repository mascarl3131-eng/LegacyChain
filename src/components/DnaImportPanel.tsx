import { useRef, useState } from 'react';
import { BrainCircuit, FileCheck2, LockKeyhole, Upload } from 'lucide-react';
import type { OriginRow } from '@/lib/data';
import type { LangCode } from '@/lib/i18n';
import { t } from '@/lib/i18n';
import { parseOrigins } from '@/lib/originImport';

type Analysis = {
  fileName: string;
  rows: OriginRow[];
};

export default function DnaImportPanel({ lang, onApply }: { lang: LangCode; onApply: (rows: OriginRow[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const analyze = async (file: File) => {
    setLoading(true);
    setError(null);
    setAnalysis(null);
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('dnaFileTooLarge');
      const text = await file.text();
      const rows = parseOrigins(text, file.name.toLowerCase().endsWith('.json'));
      setAnalysis({ fileName: file.name, rows });
    } catch (reason) {
      setError(reason instanceof Error && ['dnaFileTooLarge','dnaRawUnsupported','dnaNoOriginsFound','dnaInvalidOrigins','dnaReadError'].includes(reason.message) ? reason.message : 'dnaReadError');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="origins-import" style={{ marginBottom: '1.2rem', padding: '1rem', borderRadius: 12, border: '1px solid rgba(192,132,252,0.25)', background: 'linear-gradient(135deg,rgba(192,132,252,0.07),rgba(0,255,209,0.035))' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', color: 'var(--violet)', fontSize: '0.78rem', letterSpacing: '0.12em', marginBottom: '0.45rem' }}>
        <BrainCircuit size={17} />
        {t('dnaAssistantTitle', lang)}
      </div>
      <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', lineHeight: 1.65, marginBottom: '0.8rem' }}>
        {t('dnaAssistantDesc', lang)}
      </p>

      <input
        ref={inputRef}
        type="file"
        accept=".csv,.txt,.json,text/csv,text/plain,application/json"
        hidden
        onChange={event => {
          const file = event.target.files?.[0];
          if (file) void analyze(file);
          event.target.value = '';
        }}
      />
      <button type="button" className="btn-sec" onClick={() => inputRef.current?.click()} disabled={loading} style={{ width: '100%', minHeight: 52, borderStyle: 'dashed', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
        <Upload size={16} />
        {loading ? t('dnaAnalyzing', lang) : t('dnaUploadBtn', lang)}
      </button>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.32rem', marginTop: '0.55rem', color: 'var(--text-muted)', fontSize: '0.72rem' }}>
        <LockKeyhole size={11} />
        {t('dnaLocalPrivacy', lang)}
      </div>

      {analysis && (
        <div style={{ marginTop: '0.8rem', padding: '0.75rem', borderRadius: 8, background: 'var(--glass)', border: '1px solid rgba(239,246,255,0.09)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text)', fontSize: '0.62rem', marginBottom: '0.5rem' }}>
            <FileCheck2 size={14} color="#00FFD1" />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{analysis.fileName}</span>
          </div>
          {analysis.rows.map((row, index) => (
            <div key={`${row.c}-${index}`} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.28rem 0', borderBottom: '1px solid rgba(239,246,255,0.06)', fontSize: '0.8rem', color: 'var(--text)' }}>
              <span>{row.c}</span><strong style={{ color: 'var(--teal)' }}>{row.p}%</strong>
            </div>
          ))}
          {analysis.rows.length > 0 && (
            <button type="button" className="btn-primary" onClick={() => onApply(analysis.rows)} style={{ marginTop: '0.7rem' }}>
              {t('dnaApplyResults', lang)}
            </button>
          )}
        </div>
      )}

      {error && (
        <div style={{ marginTop: '0.7rem', padding: '0.65rem', borderRadius: 7, border: '1px solid rgba(255,179,71,0.3)', background: 'rgba(255,179,71,0.06)', color: 'var(--text)', fontSize: '0.8rem', lineHeight: 1.55 }}>
          {t(error,lang)}
        </div>
      )}
    </section>
  );
}
