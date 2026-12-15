import { useMemo, useState } from "react";
import {
  BookmarkPlus,
  Check,
  Code,
  Copy,
  Download,
  Spline,
  Trash2,
  Upload,
} from "lucide-react";
import { getMachine } from "./sim/catalog";
import {
  decodeExperiment,
  encodeExperiment,
  parseSaved,
  preset,
  type SavedExperiment,
} from "./sim/experiment";
import { MachineIcon, Modal } from "./widgets";

const storage = "torquelab.setups.1";
type SavedBench = {
  kind: "workshop";
  name: string;
  id: string;
  machine: string;
  link: string;
};
type Item = SavedExperiment | SavedBench;

// Bench links are resolved by the same lazy loader as an ordinary visit.
// Reading the list must not fetch every saved machine's solver at startup.
function benchRecord(value: unknown): value is SavedBench {
  if (!value || typeof value !== "object") return false;
  const b = value as SavedBench;
  return (
    b.kind === "workshop" &&
    typeof b.name === "string" &&
    !!b.name.trim() &&
    b.name.length <= 50 &&
    typeof b.id === "string" &&
    /^[a-z0-9-]+$/.test(b.id) &&
    typeof b.machine === "string" &&
    typeof b.link === "string" &&
    b.link.length <= 4096 &&
    b.link.startsWith("#lab/" + b.id + "?")
  );
}

function readSaved(): Item[] {
  try {
    const items: unknown[] = JSON.parse(localStorage.getItem(storage) || "[]");
    return items
      .map((item) => (benchRecord(item) ? item : parseSaved(item)))
      .filter((item): item is Item => !!item);
  } catch {
    return [];
  }
}

export function useSetups() {
  const [items, setItems] = useState(readSaved);
  // Only native presets can be used as baselines by the dyno and 3D tools.
  const saved = useMemo(
    () => items.filter((item): item is SavedExperiment => !("kind" in item)),
    [items],
  );
  return { items, setItems, saved };
}

export function savedLink(name: string, link: string): SavedExperiment {
  return { name, ...decodeExperiment(link).a, link };
}

export function savedBench(
  name: string,
  bench: { id: string; name: string },
  link: string,
): SavedBench {
  return { kind: "workshop", name, id: bench.id, machine: bench.name, link };
}

function exportSetup(item: Item) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(item, null, 2)], { type: "application/json" }),
  );
  a.download = item.id + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function SetupsDialog({
  list: { items, setItems },
  machine,
  naming,
  current,
  load,
  close,
}: {
  list: ReturnType<typeof useSetups>;
  machine: string;
  naming: boolean;
  current: (name: string) => Item;
  load: (link: string) => void;
  close: () => void;
}) {
  const [saving, setSaving] = useState(naming);
  const [name, setName] = useState(machine + " #" + (items.length + 1));
  const [error, warn] = useState("");
  const [busy, setBusy] = useState(false);
  function store(next: Item[]) {
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      setItems(next);
      warn("");
      return true;
    } catch {
      warn("Browser storage unavailable.");
      return false;
    }
  }
  async function importSetup(file: File) {
    setBusy(true);
    warn("");
    try {
      if (file.size > 32768) throw Error();
      const data: unknown = JSON.parse(await file.text());
      if (benchRecord(data)) {
        const { readBenchLink } = await import("./benchLoader");
        const { link } = await readBenchLink(data.link);
        if (!link.bench || link.embed || link.bench.id !== data.id)
          throw Error();
        store([...items, savedBench(data.name.trim(), link.bench, data.link)]);
      } else {
        const setup = parseSaved(data);
        if (!setup) throw Error();
        store([...items, setup]);
      }
    } catch {
      warn(
        "This file is not a valid TorqueLab setup. Check the machine, parameter ranges and firing order.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={saving ? "Save setup" : "Saved setups"} close={close}>
      {saving ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const title = name.trim();
            if (title && store([...items, current(title)])) setSaving(false);
          }}
        >
          <label>
            Setup name
            <input
              maxLength={50}
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button className="primary" disabled={!name.trim()}>
            <Check />
            Save locally
          </button>
        </form>
      ) : (
        <div className="savedList">
          {!items.length && (
            <p>Save a setup to reopen it here or export it as a JSON file.</p>
          )}
          {items.map((s, i) => (
            <div key={i}>
              <button
                onClick={() => {
                  const link =
                    "kind" in s
                      ? s.link
                      : (s.link ??
                        encodeExperiment(preset(getMachine(s.id), s.p)));
                  load(link);
                }}
              >
                {"kind" in s ? (
                  <Spline />
                ) : (
                  <MachineIcon m={getMachine(s.id)} />
                )}
                <span>
                  {s.name}
                  <small>
                    {"kind" in s ? s.machine : getMachine(s.id).name}
                    {s.link && ("kind" in s ? " · Workshop" : " · Experiment")}
                  </small>
                </span>
              </button>
              <button title="Export setup JSON" onClick={() => exportSetup(s)}>
                <Download />
              </button>
              <button
                title="Delete setup"
                disabled={busy}
                onClick={() => store(items.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          <label className="import">
            <Upload />
            Import setup JSON
            <input
              type="file"
              accept=".json"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void importSetup(file);
                e.target.value = "";
              }}
            />
          </label>
          <button
            className="primary"
            disabled={busy}
            onClick={() => {
              setName(machine + " #" + (items.length + 1));
              warn("");
              setSaving(true);
            }}
          >
            Save current setup
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}

export function ShareActions({
  fragment,
  embed,
  save,
}: {
  fragment: string;
  embed?: { fragment: string; title: string };
  save: () => void;
}) {
  const [status, report] = useState("");
  const [fallback, setFallback] = useState("");
  const url = new URL(fragment, location.href).href;
  async function copy(value: string, message: string) {
    setFallback("");
    try {
      await navigator.clipboard.writeText(value);
      report(message);
    } catch {
      setFallback(value);
      report("Select and copy the text below.");
    }
  }
  return (
    <>
      <label>
        Experiment link
        <input
          readOnly
          value={url}
          onFocus={(event) => event.target.select()}
        />
      </label>
      <button className="primary" onClick={() => void copy(url, "Link copied")}>
        {status === "Link copied" ? <Check /> : <Copy />}
        Copy link
      </button>
      {embed && (
        <button
          className="text"
          title="Copy an iframe that shows only this bench"
          onClick={() => {
            const frame = document.createElement("iframe");
            frame.src = new URL(embed.fragment, location.href).href;
            frame.title = embed.title;
            frame.width = "960";
            frame.height = "720";
            frame.loading = "lazy";
            void copy(frame.outerHTML, "Embed code copied");
          }}
        >
          <Code /> Embed
        </button>
      )}
      <span role="status">{status}</span>
      {fallback && (
        <input
          aria-label="Copy manually"
          readOnly
          value={fallback}
          onFocus={(event) => event.target.select()}
        />
      )}
      <button className="text" onClick={save}>
        <BookmarkPlus />
        Save experiment locally
      </button>
    </>
  );
}
