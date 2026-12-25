export type VoiceAnswer = 'tired' | 'fine' | 'strong';

export interface VoiceOption {
  id: VoiceAnswer;
  label: string;
  hint: string;
}

export interface Suggestion {
  name: string;
  minutes: number;
  copy: string;
  cta: string;
  route: string;
  raga?: string;
}

export const VOICE_OPTIONS: VoiceOption[] = [
  { id: 'tired',  label: 'Tired',  hint: 'SHORT · LOW' },
  { id: 'fine',   label: 'Fine',   hint: 'STEADY' },
  { id: 'strong', label: 'Strong', hint: 'FULL RANGE' },
];

const STORAGE_KEY = 'swara-checkin';

/** Local calendar day, not UTC — the check-in follows the user's evening. */
export function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function suggestionFor(answer: VoiceAnswer, raga = 'Yaman'): Suggestion {
  switch (answer) {
    case 'tired':
      return {
        name: 'Rest, then drone',
        minutes: 5,
        copy: 'No singing tonight. Tanpura in Sa–Pa, and listen.',
        cta: 'Start drone',
        route: '/metronome',
      };
    case 'fine':
      return {
        name: 'Gentle warm-up',
        minutes: 8,
        copy: 'Low range only. Skip the upper octave until the voice settles.',
        cta: 'Begin warm-up',
        route: '/sing',
      };
    case 'strong':
      return {
        name: raga,
        minutes: 12,
        copy: 'Your voice is ready. Work the raga you are learning.',
        cta: 'Begin session',
        route: '/practice',
        raga,
      };
  }
}

export function readAnswer(
  storage: Pick<Storage, 'getItem'>,
  now: Date = new Date(),
): VoiceAnswer | null {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { date?: unknown; answer?: unknown };
    if (parsed?.date !== dayKey(now)) return null;
    const answer = parsed.answer;
    return answer === 'tired' || answer === 'fine' || answer === 'strong' ? answer : null;
  } catch {
    return null;
  }
}

export function saveAnswer(
  storage: Pick<Storage, 'setItem'>,
  answer: VoiceAnswer,
  now: Date = new Date(),
): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ date: dayKey(now), answer }));
  } catch {
    // Private mode or quota — the check-in still works for this visit.
  }
}
