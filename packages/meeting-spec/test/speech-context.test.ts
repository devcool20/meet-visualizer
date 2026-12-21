import { describe, expect, it } from 'vitest';
import { analyzeSpeechContext, normalizeVoiceTranscript } from '../src/index.js';

describe('normalizeVoiceTranscript vocabulary correction', () => {
  it('corrects phonetic brand/name typos from active vocabulary without mangling common English', () => {
    const vocab = ['Orumi', 'Proofr', 'Divyanshu'];
    expect(normalizeVoiceTranscript('show me the prufer pitch deck', vocab)).toBe('show me the Proofr pitch deck');
    expect(normalizeVoiceTranscript('ask divyanshoo about revenue', vocab)).toBe('ask Divyanshu about revenue');
    // Common English words stay untouched
    expect(normalizeVoiceTranscript('show me proof and prefer profit over growth', vocab)).toBe(
      'show me proof and prefer profit over growth',
    );
  });
});

describe('analyzeSpeechContext', () => {
  it('extracts topics, entities, metrics, decisions, and open questions deterministically', () => {
    const brief = analyzeSpeechContext(
      [
        { speaker: 'Divyanshu', text: 'Proofr hit $520K revenue in Q4 2026 with 28% net margin.' },
        { speaker: 'Client', text: 'How does that compare with Q3 pricing?' },
        { speaker: 'Divyanshu', text: "Let's focus on enterprise growth as our next step." },
      ],
      ['Proofr', 'Orumi'],
    );
    expect(brief.entities).toContain('Proofr');
    expect(brief.metrics).toEqual(expect.arrayContaining(['$520K', 'Q4 2026', '28%', 'Q3']));
    expect(brief.decisions.some((d) => d.includes('next step'))).toBe(true);
    expect(brief.openQuestions.some((q) => q.includes('compare'))).toBe(true);
    expect(brief.digest.length).toBeGreaterThan(20);
  });

  it('returns an empty brief when no captions exist', () => {
    expect(analyzeSpeechContext([]).digest).toBe('');
  });
});
