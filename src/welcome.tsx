import { FlaskConical, X } from "lucide-react";
import { useState } from "react";

const storage = "torquelab.welcome.1";

// Whether to offer the guided experiments. Only a visit to the bare address
// counts as arriving new: any link (a machine, an experiment, a bench) means
// the visitor already has somewhere to be. Once dismissed or used, the chip
// stays away for good.
export function shouldWelcome(hash: string, seen: string | null) {
  return hash === "" && seen === null;
}

// When storage cannot be read (some private modes), stay quiet rather than
// offer the chip on every visit.
function seen() {
  try {
    return localStorage.getItem(storage);
  } catch {
    return "unavailable";
  }
}
function remember() {
  try {
    localStorage.setItem(storage, "done");
  } catch {
    // A refused write only means the chip returns on the next visit.
  }
}

export function useWelcome() {
  const [open, setOpen] = useState(() => shouldWelcome(location.hash, seen()));
  return {
    open,
    done: () => {
      remember();
      setOpen(false);
    },
  };
}

export function Welcome({
  start,
  dismiss,
}: {
  start: () => void;
  dismiss: () => void;
}) {
  return (
    <div className="welcome" role="note">
      <button className="welcomeStart" onClick={start}>
        <FlaskConical />
        New here? Try a guided experiment
      </button>
      <button className="welcomeClose" onClick={dismiss} title="Dismiss">
        <X />
      </button>
    </div>
  );
}
