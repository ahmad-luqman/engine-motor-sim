import { useState, type ReactNode } from "react";

export type PredictState<T extends string> = {
  value: { guess?: T; tested: boolean };
  set: (value: { guess?: T; tested: boolean }) => void;
};

// Commit to an answer, take the action that tests it, then read why.
// State stays local: a shared link reopens the lab, not the lesson.
// An answer computed after the action, as in a worker, may arrive later.
export function Predict<T extends string>({
  question,
  hint,
  choices,
  answer,
  test,
  explain,
  note,
  state,
}: {
  question: string;
  hint?: ReactNode;
  choices: { id: T; label: string }[];
  answer?: T;
  test: { label: string; run: () => void };
  explain?: ReactNode;
  // Shown instead of a verdict when the test has no single answer.
  note?: ReactNode;
  // A parent that unmounts this panel, such as a tab switch, can keep the
  // guess and the tested flag itself.
  state?: PredictState<T>;
}) {
  const local = useState<PredictState<T>["value"]>({ tested: false });
  const [value, set] = state ? [state.value, state.set] : local;
  const { guess, tested } = value;
  const setGuess = (g: T) => set({ ...value, guess: g });
  const setTested = (t: boolean) => set({ ...value, tested: t });
  return (
    <section className="predict">
      <h3>{question}</h3>
      {hint && <p>{hint}</p>}
      <div className="pills">
        {choices.map((c) => (
          <button
            key={c.id}
            aria-pressed={guess === c.id}
            className={guess === c.id ? "selected" : ""}
            disabled={tested}
            onClick={() => setGuess(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>
      {guess !== undefined && !tested && (
        <button
          className="primary"
          onClick={() => {
            test.run();
            setTested(true);
          }}
        >
          {test.label}
        </button>
      )}
      {tested && answer === undefined && (
        <p role={note ? "status" : undefined}>{note ?? "Running the test…"}</p>
      )}
      {tested && answer !== undefined && (
        <p role="status">
          <b>{guess === answer ? "Yes." : "Not quite."}</b> {explain}
        </p>
      )}
    </section>
  );
}
