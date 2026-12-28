import { MapPin } from 'lucide-react';
import type { PlaceChoice } from '@/core/ai/research';

/** The places an unclear address may mean: one click asks the same question about that one. */
export function PlaceChoices({ choices, onAsk }: { choices: PlaceChoice[]; /** Absent while a question is running. */ onAsk?: (question: string) => void }) {
  return (
    <div className="rsx-suggest rsx-which" role="group" aria-label="Which place do you mean?">
      <p>Which place do you mean?</p>
      {choices.map((c) => <button key={c.label} type="button" disabled={!onAsk} onClick={() => onAsk?.(c.question)}><MapPin size={15} aria-hidden /> {c.label}</button>)}
    </div>
  );
}
