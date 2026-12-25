import { expect, it } from 'vitest';
import { chooseVoiceAlternative, normalizeVoiceTranscript } from '../src/transcript';

it('normalizes explicit spoken quarters and acronyms while preserving figures and negation', () => {
  expect(normalizeVoiceTranscript('How was our queue three performance?')).toBe('How was our Q3 performance?');
  expect(normalizeVoiceTranscript('Show quarter third E B I T in 2021, not revenue')).toBe('Show Q3 EBIT in 2021, not revenue');
  expect(normalizeVoiceTranscript('Q tree losses')).toBe('Q3 losses');
  expect(normalizeVoiceTranscript('Show QT performance')).toBe('Show QT performance');
  expect(normalizeVoiceTranscript('cross profit')).toBe('cross profit');
  expect(normalizeVoiceTranscript('cross profit', ['Gross Profit'])).toBe('gross profit');
});

it('uses an explicit quarter alternative only when the primary quarter is ambiguous', () => {
  expect(chooseVoiceAlternative(['Show QT performance', 'Show Q three performance'])).toBe('Show Q3 performance');
  expect(chooseVoiceAlternative(['Show Q1 performance', 'Show Q3 performance'])).toBe('Show Q1 performance');
});

it('preserves spoken model decimals and never invents a minor version',()=>{
  expect(normalizeVoiceTranscript('GPT six point three Astra')).toBe('GPT-6.3 Astra');
  expect(chooseVoiceAlternative(['GPT six Astra','GPT 6.3 Astra'])).toBe('GPT-6.3 Astra');
  expect(chooseVoiceAlternative(['GPT 6.2 Astra','GPT 6.3 Astra'])).toBe('GPT-6.2 Astra');
  expect(normalizeVoiceTranscript('GPT six Astra')).toBe('GPT-6 Astra');
});

it('collapses immediate stuttered question words without altering legitimate doubled verbs', () => {
  expect(normalizeVoiceTranscript('What what do you think about that data?')).toBe('What do you think about that data?');
  expect(normalizeVoiceTranscript('She had had enough already')).toBe('She had had enough already');
});
