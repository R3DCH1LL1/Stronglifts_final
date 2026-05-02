import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

const LB_TO_KG = 0.45359237;
const STORAGE_KEY = "fiveByFiveMobileAppData";

const defaultProgram = {
  unit: "kg",
  increment: 2.5,
  restSeconds: 90,
  failedRestSeconds: 180,
  currentWorkout: "A",
  lifts: {
    squat: { name: "Squat", weight: 40, sets: 5, reps: 5 },
    bench: { name: "Bench Press", weight: 30, sets: 5, reps: 5 },
    row: { name: "Barbell Row", weight: 30, sets: 5, reps: 5 },
    overhead: { name: "Overhead Press", weight: 20, sets: 5, reps: 5 },
    deadlift: { name: "Deadlift", weight: 50, sets: 1, reps: 5 },
  },
};

const workoutTemplates = {
  A: ["squat", "bench", "row"],
  B: ["squat", "overhead", "deadlift"],
};

function getInitialData() {
  const fallback = { program: defaultProgram, history: [] };

  try {
    const combined = window.localStorage.getItem(STORAGE_KEY);
    if (combined) {
      const parsed = JSON.parse(combined);
      return {
        program: parsed.program || defaultProgram,
        history: Array.isArray(parsed.history) ? parsed.history : [],
      };
    }

    return fallback;
  } catch {
    return fallback;
  }
}

function safeSave(value) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Keep app running even if storage is blocked.
  }
}

function makeId() {
  try {
    if (crypto.randomUUID) return crypto.randomUUID();
  } catch {}
  return `session-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function formatDate(date = new Date()) {
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function Card({ children, className = "" }) {
  return <div className={`rounded-3xl border border-neutral-800 bg-neutral-900 shadow-xl ${className}`}>{children}</div>;
}

function AppButton({ children, onClick, variant = "primary", className = "", type = "button" }) {
  const styles =
    variant === "danger"
      ? "bg-red-600 text-white active:bg-red-500 hover:bg-red-500"
      : variant === "secondary"
        ? "bg-neutral-800 text-neutral-100 active:bg-neutral-700 hover:bg-neutral-700"
        : "bg-white text-neutral-950 active:bg-neutral-200 hover:bg-neutral-200";

  return (
    <button
      type={type}
      onClick={onClick}
      className={`inline-flex min-h-12 touch-manipulation items-center justify-center rounded-2xl px-4 py-3 font-semibold transition ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

function FiveByFiveStrengthTracker() {
  const initialData = useMemo(() => getInitialData(), []);
  const [program, setProgram] = useState(initialData.program);
  const [history, setHistory] = useState(initialData.history);
  const [view, setView] = useState("workout");
  const [timer, setTimer] = useState({ running: false, remaining: 0 });
  const [completed, setCompleted] = useState({});
  const [notes, setNotes] = useState("");
  const [saveStatus, setSaveStatus] = useState("Saved on this device");
  const [backupText, setBackupText] = useState("");

  const currentWorkout = program.currentWorkout === "B" ? "B" : "A";
  const todaysLiftIds = workoutTemplates[currentWorkout];

  const todaysLifts = useMemo(
    () => todaysLiftIds.map((id) => ({ id, ...program.lifts[id] })).filter((lift) => Boolean(lift.name)),
    [todaysLiftIds, program.lifts]
  );

  useEffect(() => {
    safeSave({ program, history });
    setSaveStatus("Saved on this device");
  }, [program, history]);

  useEffect(() => {
    if (!timer.running || timer.remaining <= 0) return undefined;

    const id = window.setInterval(() => {
      setTimer((current) => {
        if (current.remaining <= 1) return { running: false, remaining: 0 };
        return { ...current, remaining: current.remaining - 1 };
      });
    }, 1000);

    return () => window.clearInterval(id);
  }, [timer.running, timer.remaining]);

  const completionStats = useMemo(() => {
    const totalSets = todaysLifts.reduce((sum, lift) => sum + lift.sets, 0);
    const doneSets = todaysLifts.reduce((sum, lift) => {
      const liftDoneSets = Array.from({ length: lift.sets }).filter((_, i) => completed[`${lift.id}-${i}`]).length;
      return sum + liftDoneSets;
    }, 0);

    return {
      totalSets,
      doneSets,
      pct: totalSets ? Math.round((doneSets / totalSets) * 100) : 0,
    };
  }, [completed, todaysLifts]);

  function startTimer(seconds) {
    setTimer({ running: true, remaining: Number(seconds) || 0 });
  }

  function toggleSet(liftId, setIndex) {
    const key = `${liftId}-${setIndex}`;
    setCompleted((current) => {
      const next = { ...current, [key]: !current[key] };
      if (!current[key]) startTimer(program.restSeconds);
      return next;
    });
  }

  function adjustWeight(liftId, delta) {
    setProgram((current) => {
      const lift = current.lifts[liftId];
      if (!lift) return current;

      return {
        ...current,
        lifts: {
          ...current.lifts,
          [liftId]: {
            ...lift,
            weight: Math.max(0, Number((Number(lift.weight) + delta).toFixed(2))),
          },
        },
      };
    });
  }

  function successfulLift(liftId) {
    const lift = program.lifts[liftId];
    if (!lift) return false;
    return Array.from({ length: lift.sets }).every((_, i) => completed[`${liftId}-${i}`]);
  }

  function finishWorkout() {
    const session = {
      id: makeId(),
      date: new Date().toISOString(),
      workout: currentWorkout,
      unit: program.unit,
      notes,
      lifts: todaysLiftIds.map((id) => {
        const lift = program.lifts[id];
        const completedSets = Array.from({ length: lift.sets }).filter((_, i) => completed[`${id}-${i}`]).length;

        return {
          id,
          name: lift.name,
          weight: lift.weight,
          target: `${lift.sets}x${lift.reps}`,
          completed: completedSets,
          sets: lift.sets,
          success: completedSets === lift.sets,
        };
      }),
    };

    const nextLifts = { ...program.lifts };

    todaysLiftIds.forEach((id) => {
      const lift = program.lifts[id];
      if (successfulLift(id)) {
        nextLifts[id] = {
          ...lift,
          weight: Number((Number(lift.weight) + 2.5).toFixed(2)),
        };
      }
    });

    setHistory((current) => [session, ...current].slice(0, 200));
    setProgram((current) => ({
      ...current,
      lifts: nextLifts,
      currentWorkout: currentWorkout === "A" ? "B" : "A",
    }));
    setCompleted({});
    setNotes("");
    setTimer({ running: false, remaining: 0 });
    setSaveStatus("Workout saved");
  }

  function resetAll() {
    const confirmed = window.confirm("Reset all workout data on this device?");
    if (!confirmed) return;

    setProgram(defaultProgram);
    setHistory([]);
    setCompleted({});
    setNotes("");
    setTimer({ running: false, remaining: 0 });
    setBackupText("");
    window.localStorage.removeItem(STORAGE_KEY);
  }

  function convertUnit() {
    setProgram((current) => {
      const toLb = current.unit === "kg";
      const factor = toLb ? 1 / LB_TO_KG : LB_TO_KG;
      const nextLifts = {};

      Object.entries(current.lifts).forEach(([id, lift]) => {
        nextLifts[id] = {
          ...lift,
          weight: Math.round(Number(lift.weight) * factor),
        };
      });

      return {
        ...current,
        unit: toLb ? "lb" : "kg",
        increment: toLb ? 5 : 2.5,
        lifts: nextLifts,
      };
    });
  }

  function updateLiftWeight(liftId, value) {
    setProgram((current) => ({
      ...current,
      lifts: {
        ...current.lifts,
        [liftId]: {
          ...current.lifts[liftId],
          weight: Number(value) || 0,
        },
      },
    }));
  }

  async function exportBackup() {
    const data = JSON.stringify({ program, history, exportedAt: new Date().toISOString() }, null, 2);
    setBackupText(data);

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(data);
        setSaveStatus("Backup copied");
      } else {
        setSaveStatus("Backup ready to copy");
      }
    } catch {
      setSaveStatus("Backup ready to copy");
    }
  }

  function importBackup() {
    try {
      const parsed = JSON.parse(backupText);
      if (!parsed.program || !parsed.program.lifts || !Array.isArray(parsed.history)) {
        setSaveStatus("Invalid backup format");
        return;
      }

      setProgram(parsed.program);
      setHistory(parsed.history);
      setCompleted({});
      setNotes("");
      setSaveStatus("Backup restored");
    } catch {
      setSaveStatus("Could not read backup");
    }
  }

  const minutes = String(Math.floor(timer.remaining / 60)).padStart(2, "0");
  const seconds = String(timer.remaining % 60).padStart(2, "0");

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100">
      <div className="mx-auto max-w-5xl space-y-5 px-3 pb-28 pt-4 sm:px-4 md:p-8">
        <header className="space-y-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-neutral-900 px-3 py-1 text-xs text-neutral-300 ring-1 ring-neutral-800 sm:text-sm">
              <span>🏋️</span> 5x5 Strength Tracker
            </div>
            <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">Workout {currentWorkout}</h1>
            <p className="mt-2 max-w-xl text-sm text-neutral-400 sm:text-base">
              {formatDate()} · A/B rotation · Add 2.5 kg after every successful lift
            </p>
            <p className="mt-1 text-xs text-green-400">{saveStatus}</p>
          </div>

          <Card className="p-4">
            <div className="flex items-center justify-between gap-5">
              <div>
                <div className="text-sm text-neutral-400">Rest timer</div>
                <div className="font-mono text-4xl font-semibold sm:text-5xl">
                  {minutes}:{seconds}
                </div>
              </div>
              <div className="flex gap-2">
                <AppButton variant="secondary" onClick={() => startTimer(program.restSeconds)} className="px-4">
                  Start
                </AppButton>
                <AppButton variant="secondary" onClick={() => setTimer({ running: false, remaining: 0 })} className="px-4">
                  Reset
                </AppButton>
              </div>
            </div>
          </Card>
        </header>

        <div className="hidden gap-3 md:grid md:grid-cols-3">
          <AppButton onClick={() => setView("workout")} variant={view === "workout" ? "primary" : "secondary"}>Workout</AppButton>
          <AppButton onClick={() => setView("history")} variant={view === "history" ? "primary" : "secondary"}>History</AppButton>
          <AppButton onClick={() => setView("settings")} variant={view === "settings" ? "primary" : "secondary"}>Settings</AppButton>
        </div>

        {view === "workout" && (
          <main className="space-y-5">
            <Card className="p-4 sm:p-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm text-neutral-400">Session progress</div>
                  <div className="mt-1 text-xl font-semibold">
                    {completionStats.doneSets}/{completionStats.totalSets} sets complete
                  </div>
                </div>
                <div className="grid h-16 w-16 shrink-0 place-items-center rounded-full border-4 border-neutral-700 font-bold">
                  {completionStats.pct}%
                </div>
              </div>
            </Card>

            <div className="grid gap-4 md:grid-cols-3">
              {todaysLifts.map((lift) => (
                <Card key={lift.id} className="p-4 sm:p-5">
                  <div className="space-y-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="text-xl font-bold">{lift.name}</h2>
                        <p className="text-sm text-neutral-400">Target {lift.sets} × {lift.reps}</p>
                      </div>
                      <div className="rounded-2xl bg-neutral-800 px-3 py-2 text-lg font-bold">
                        {lift.weight} {program.unit}
                      </div>
                    </div>

                    <div className="grid grid-cols-[56px_1fr_56px] items-center gap-2 rounded-2xl bg-neutral-950 p-2">
                      <AppButton variant="secondary" onClick={() => adjustWeight(lift.id, -program.increment)} className="h-14 px-0 text-2xl">−</AppButton>
                      <span className="text-center text-sm text-neutral-400">Adjust weight</span>
                      <AppButton variant="secondary" onClick={() => adjustWeight(lift.id, program.increment)} className="h-14 px-0 text-2xl">+</AppButton>
                    </div>

                    <div className="grid grid-cols-5 gap-2">
                      {Array.from({ length: lift.sets }).map((_, i) => {
                        const key = `${lift.id}-${i}`;
                        const isDone = Boolean(completed[key]);

                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => toggleSet(lift.id, i)}
                            className={`grid min-h-16 touch-manipulation place-items-center rounded-2xl border text-xl font-bold transition ${
                              isDone
                                ? "border-green-500 bg-green-500/15 text-green-400"
                                : "border-neutral-700 bg-neutral-950 text-neutral-500 active:bg-neutral-800 hover:bg-neutral-800"
                            }`}
                            aria-label={`${lift.name} set ${i + 1}`}
                          >
                            {isDone ? "✓" : i + 1}
                          </button>
                        );
                      })}
                    </div>

                    <AppButton variant="secondary" onClick={() => startTimer(program.failedRestSeconds)} className="w-full bg-neutral-800 hover:bg-neutral-700">
                      Long rest / failed set
                    </AppButton>
                  </div>
                </Card>
              ))}
            </div>

            <Card className="p-4 sm:p-5">
              <div className="space-y-4">
                <textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Session notes: form, energy, injuries, etc."
                  className="min-h-28 w-full rounded-2xl border border-neutral-800 bg-neutral-950 p-4 text-base text-neutral-100 outline-none focus:border-neutral-600"
                />
                <AppButton onClick={finishWorkout} className="w-full py-4 text-base">
                  Finish workout and save
                </AppButton>
              </div>
            </Card>
          </main>
        )}

        {view === "history" && (
          <main className="space-y-4">
            {history.length === 0 ? (
              <Card className="p-8 text-center text-neutral-400">No completed sessions yet.</Card>
            ) : (
              history.map((session) => (
                <Card key={session.id} className="p-4 sm:p-5">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <h2 className="text-xl font-bold">Workout {session.workout}</h2>
                    <p className="text-sm text-neutral-400">{new Date(session.date).toLocaleString()}</p>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                    {session.lifts.map((lift) => (
                      <div key={lift.id} className="rounded-2xl bg-neutral-950 p-4">
                        <div className="font-semibold">{lift.name}</div>
                        <div className="text-sm text-neutral-400">
                          {lift.weight} {session.unit || program.unit} · {lift.completed}/{lift.sets} sets · {lift.success ? "Progressed" : "Repeat"}
                        </div>
                      </div>
                    ))}
                  </div>

                  {session.notes ? (
                    <p className="mt-4 rounded-2xl bg-neutral-950 p-4 text-sm text-neutral-300">{session.notes}</p>
                  ) : null}
                </Card>
              ))
            )}
          </main>
        )}

        {view === "settings" && (
          <main className="grid gap-5 md:grid-cols-2">
            <Card className="p-4 sm:p-5">
              <div className="space-y-4">
                <h2 className="text-xl font-bold">Programme settings</h2>

                <div className="grid gap-3">
                  <label className="text-sm text-neutral-400" htmlFor="upper-increment">Weight increment</label>
                  <input
                    id="upper-increment"
                    type="number"
                    inputMode="decimal"
                    value={program.increment}
                    onChange={(event) => setProgram({ ...program, increment: Number(event.target.value) || 0 })}
                    className="min-h-12 rounded-2xl border border-neutral-800 bg-neutral-950 p-3 text-base outline-none"
                  />

                  <label className="text-sm text-neutral-400" htmlFor="rest-seconds">Normal rest seconds</label>
                  <input
                    id="rest-seconds"
                    type="number"
                    inputMode="numeric"
                    value={program.restSeconds}
                    onChange={(event) => setProgram({ ...program, restSeconds: Number(event.target.value) || 0 })}
                    className="min-h-12 rounded-2xl border border-neutral-800 bg-neutral-950 p-3 text-base outline-none"
                  />
                </div>

                <AppButton onClick={convertUnit} variant="secondary" className="w-full">
                  Switch to {program.unit === "kg" ? "lb" : "kg"}
                </AppButton>
              </div>
            </Card>

            <Card className="p-4 sm:p-5">
              <div className="space-y-4">
                <h2 className="text-xl font-bold">Starting / current weights</h2>

                {Object.entries(program.lifts).map(([id, lift]) => (
                  <div key={id} className="grid grid-cols-[1fr_110px] items-center gap-3">
                    <label className="text-sm text-neutral-300" htmlFor={`weight-${id}`}>{lift.name}</label>
                    <input
                      id={`weight-${id}`}
                      type="number"
                      inputMode="decimal"
                      value={lift.weight}
                      onChange={(event) => updateLiftWeight(id, event.target.value)}
                      className="min-h-12 rounded-2xl border border-neutral-800 bg-neutral-950 p-3 text-base outline-none"
                    />
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-4 sm:p-5 md:col-span-2">
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold">Mobile backup</h2>
                  <p className="mt-1 text-sm text-neutral-400">
                    Your record is automatically saved in this phone/browser. Use backup to copy it to Notes, WhatsApp, Google Drive, or another device.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <AppButton onClick={exportBackup} variant="secondary" className="w-full">Copy backup</AppButton>
                  <AppButton onClick={importBackup} variant="secondary" className="w-full">Restore backup</AppButton>
                </div>

                <textarea
                  value={backupText}
                  onChange={(event) => setBackupText(event.target.value)}
                  placeholder="Tap Copy backup to generate your backup. To restore, paste backup text here and tap Restore backup."
                  className="min-h-36 w-full rounded-2xl border border-neutral-800 bg-neutral-950 p-4 text-sm text-neutral-100 outline-none focus:border-neutral-600"
                />

                <AppButton onClick={resetAll} variant="danger" className="w-full">
                  Reset app data on this device
                </AppButton>
              </div>
            </Card>
          </main>
        )}
      </div>

      <nav className="fixed bottom-0 left-0 right-0 border-t border-neutral-800 bg-neutral-950/95 p-3 backdrop-blur md:hidden">
        <div className="mx-auto grid max-w-md grid-cols-3 gap-2">
          <AppButton onClick={() => setView("workout")} variant={view === "workout" ? "primary" : "secondary"} className="text-sm">Workout</AppButton>
          <AppButton onClick={() => setView("history")} variant={view === "history" ? "primary" : "secondary"} className="text-sm">History</AppButton>
          <AppButton onClick={() => setView("settings")} variant={view === "settings" ? "primary" : "secondary"} className="text-sm">Settings</AppButton>
        </div>
      </nav>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<FiveByFiveStrengthTracker />);
