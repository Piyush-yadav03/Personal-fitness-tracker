"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, ChevronDown, Copy, HelpCircle, Plus, RotateCcw, Save, Timer, Trash2, Wifi, WifiOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useState } from "react";

import { Button, Card, ErrorState, LoadingState } from "@/components/primitives";
import { api, ApiError, formatFocus, formatSpareReps } from "@/lib/api";
import { useDismiss } from "@/lib/use-dismiss";
import type { Prescription, WorkoutSession } from "@/types/api";
import { type DraftSet, useWorkoutStore } from "./workout-store";

const EMPTY_DRAFTS: DraftSet[] = [];

/**
 * The four ratings the API accepts (`^(easy|good|hard|too_hard)$`), asked in the
 * words an athlete would use. Every session used to be filed as `good` / RPE 8
 * because the screen never asked — so three of the four were unreachable and the
 * one that was recorded was fiction.
 */
const FEELINGS = [
  { rating: "easy", session_rpe: 4, label: "Easy", hint: "Could have done a lot more" },
  { rating: "good", session_rpe: 7, label: "Just right", hint: "Hard work, but in control" },
  { rating: "hard", session_rpe: 9, label: "Hard", hint: "The last sets were a real fight" },
  { rating: "too_hard", session_rpe: 10, label: "Too hard", hint: "Cut sets short or lost form" },
] as const;

type Feeling = (typeof FEELINGS)[number];

function clock(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

/** `3 × 8–12`, or `3 × 45s` for a hold. */
function targetLabel(prescription: Prescription) {
  const reps = prescription.exercise.modality === "isometric_hold"
    ? `${prescription.target_seconds}s`
    : `${prescription.rep_min}–${prescription.rep_max}`;
  return `${prescription.target_sets} × ${reps}`;
}

function blankSet(prescription: Prescription, setIndex: number, previous?: DraftSet): DraftSet {
  const comparable = prescription.previous[setIndex - 1];
  return {
    prescribed_exercise_id: prescription.id,
    set_index: setIndex,
    client_operation_id: crypto.randomUUID(),
    load_kg: previous?.load_kg ?? comparable?.load_kg ?? (prescription.exercise.modality === "weighted_reps" ? 0 : null),
    reps: previous?.reps ?? comparable?.reps ?? prescription.rep_min,
    seconds: previous?.seconds ?? prescription.target_seconds,
    assistance_kg: previous?.assistance_kg ?? null,
    rir: previous?.rir ?? prescription.target_rir,
    completed: false,
    sync: "draft",
  };
}

export function LiveWorkout({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const feelingsTitleId = useId();
  const sessionQuery = useQuery({ queryKey: ["workout", sessionId], queryFn: () => api<{ session: WorkoutSession }>(`/workouts/${sessionId}`) });
  const storedDrafts = useWorkoutStore((state) => state.drafts[sessionId]);
  const drafts = storedDrafts ?? EMPTY_DRAFTS;
  const replace = useWorkoutStore((state) => state.replace);
  const update = useWorkoutStore((state) => state.update);
  const remove = useWorkoutStore((state) => state.remove);
  const clear = useWorkoutStore((state) => state.clear);
  const [rest, setRest] = useState(0);
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  // One exercise is expanded at a time. `null` means "whichever one I have not
  // finished yet"; saving a set pins the card so it never folds up mid-exercise.
  const [openId, setOpenId] = useState<string | null>(null);
  const [popover, setPopover] = useState<"sync" | "help" | null>(null);
  const [showFeelings, setShowFeelings] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const closePopover = useCallback(() => setPopover(null), []);
  const closeFeelings = useCallback(() => setShowFeelings(false), []);
  useDismiss(popover !== null, closePopover, ".popover-wrap");
  useDismiss(showFeelings, closeFeelings, ".sheet");

  useEffect(() => { const on = () => setOnline(true); const off = () => setOnline(false); window.addEventListener("online", on); window.addEventListener("offline", off); return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); }; }, []);
  useEffect(() => { if (rest <= 0) return; const timer = window.setInterval(() => setRest((value) => Math.max(0, value - 1)), 1000); return () => window.clearInterval(timer); }, [rest]);
  useEffect(() => {
    if (sessionQuery.data?.session.status === "completed") {
      router.replace(`/workouts/summary/${sessionId}`);
    }
  }, [router, sessionId, sessionQuery.data?.session.status]);
  useEffect(() => {
    const session = sessionQuery.data?.session;
    if (!session || drafts.length) return;
    const serverSets: DraftSet[] = session.sets.map((set) => ({ ...set, sync: "saved" }));
    const initialized = [...serverSets];
    for (const prescription of session.day.exercises) {
      for (let index = 1; index <= prescription.target_sets; index += 1) {
        if (!initialized.some((set) => set.prescribed_exercise_id === prescription.id && set.set_index === index)) initialized.push(blankSet(prescription, index));
      }
    }
    replace(sessionId, initialized);
  }, [sessionQuery.data, drafts.length, replace, sessionId]);

  const saveSet = useCallback(async (draft: DraftSet) => {
    setProblem(null);
    setOpenId(draft.prescribed_exercise_id);
    update(sessionId, draft.client_operation_id, { sync: "pending", completed: true });
    try {
      const result = await api<{ set: { id: string } }>(`/workouts/${sessionId}/sets`, { method: "POST", body: JSON.stringify({ ...draft, completed: true, sync: undefined }) });
      update(sessionId, draft.client_operation_id, { id: result.set.id, sync: "saved", completed: true });
      const prescription = sessionQuery.data?.session.day.exercises.find((item) => item.id === draft.prescribed_exercise_id);
      setRest(prescription?.rest_seconds ?? 90);
    } catch (error) {
      update(sessionId, draft.client_operation_id, { sync: error instanceof ApiError ? "error" : "pending", completed: true });
    }
  }, [sessionId, sessionQuery.data, update]);

  async function syncPending() { for (const draft of drafts.filter((item) => item.sync === "pending" || item.sync === "error")) await saveSet(draft); }
  const finish = useMutation({
    mutationFn: async (feeling: Feeling | null) => {
      await syncPending();
      const stillWaiting = useWorkoutStore.getState().drafts[sessionId]?.some((item) => item.completed && item.sync !== "saved");
      if (stillWaiting) throw new Error("Some sets have not reached your account yet. Check your connection and try again.");
      return api(`/workouts/${sessionId}/complete`, {
        method: "POST",
        body: JSON.stringify({ rating: feeling?.rating ?? null, session_rpe: feeling?.session_rpe ?? null }),
      });
    },
    onSuccess: () => { clear(sessionId); router.push(`/workouts/summary/${sessionId}`); },
  });

  const pendingCount = drafts.filter((item) => item.completed && item.sync !== "saved").length;
  const savedCount = drafts.filter((item) => item.sync === "saved").length;
  const grouped = useMemo(() => Object.groupBy(drafts, (item) => item.prescribed_exercise_id), [drafts]);
  if (sessionQuery.isLoading) return <LoadingState label="Restoring your active workout…" />;
  if (sessionQuery.isError || !sessionQuery.data) return <ErrorState message={sessionQuery.error?.message} onRetry={() => sessionQuery.refetch()} />;
  const session = sessionQuery.data.session;
  if (session.status === "completed") return null;

  function addSet(prescription: Prescription) { const current = grouped[prescription.id] ?? []; replace(sessionId, [...drafts, blankSet(prescription, current.length + 1, current.at(-1))]); }
  async function deleteSet(draft: DraftSet) {
    try {
      if (draft.id) await api(`/workouts/${sessionId}/sets/${draft.id}`, { method: "DELETE" });
      remove(sessionId, draft.client_operation_id);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "That set could not be removed. Try again in a moment.");
    }
  }

  const exercises = session.day.exercises;
  const savedFor = (prescription: Prescription) => (grouped[prescription.id] ?? []).filter((set) => set.sync === "saved").length;
  const unfinished = exercises.find((item) => savedFor(item) < item.target_sets);
  const activeId = openId ?? unfinished?.id ?? exercises[0]?.id;
  const activeIndex = exercises.findIndex((item) => item.id === activeId);
  const nextExercise = activeIndex === -1 ? undefined : exercises[activeIndex + 1];

  // One word on the chip, the full story one tap away.
  const syncWord = !online ? "Offline" : pendingCount ? "Saving" : "Saved";
  const syncTitle = !online
    ? "You are offline"
    : pendingCount
      ? `${pendingCount} set${pendingCount === 1 ? "" : "s"} still going up`
      : "Everything is saved";
  const syncDetail = !online
    ? "Keep logging. AthleteOS sends your sets the moment you have a signal again."
    : pendingCount
      ? "This usually takes a second. Carry on with your next set in the meantime."
      : "Every set you have completed is safely on your account.";

  return <>
    <header className="page-head">
      <div>
        <span className="eyebrow">Workout in progress</span>
        <h1>{session.day.title}</h1>
        <p>{formatFocus(session.day.focus)} · {savedCount} of {drafts.length} sets logged</p>
      </div>
      <div className="head-actions">
        <div className="popover-wrap">
          <button type="button" className="sync-status" aria-haspopup="dialog" aria-expanded={popover === "sync"} onClick={() => setPopover((value) => (value === "sync" ? null : "sync"))}>
            <span className={`dot ${pendingCount || !online ? "pending" : ""}`} />
            {online ? <Wifi size={15} /> : <WifiOff size={15} />}
            {syncWord}
          </button>
          {popover === "sync" && <div className="popover" role="dialog" aria-label="Saving status">
            <span className="popover-title">{syncTitle}</span>
            <p>{syncDetail}</p>
            <p>Everything you type is kept on this phone first, so a dropped signal never costs you a set.</p>
            {pendingCount > 0 && online && <button type="button" className="text-link" onClick={() => { setPopover(null); syncPending(); }}>Try sending them now</button>}
          </div>}
        </div>
        <div className="popover-wrap">
          <button type="button" className="icon-button" aria-label="Tips for using this screen in the gym" aria-haspopup="dialog" aria-expanded={popover === "help"} onClick={() => setPopover((value) => (value === "help" ? null : "help"))}><HelpCircle size={18} /></button>
          {popover === "help" && <div className="popover" role="dialog" aria-label="Using this screen in the gym">
            <span className="popover-title">Built for use between sets</span>
            <p>Every box opens a number pad, and last time&apos;s numbers are already filled in — change what moved and press save.</p>
            <p>Saving a set starts your rest timer on its own.</p>
            <p>One exercise is open at a time. Tap any row to jump to it.</p>
          </div>}
        </div>
        <Button disabled={finish.isPending || !drafts.some((item) => item.completed)} onClick={() => setShowFeelings(true)}>{finish.isPending ? "Finishing…" : "Finish workout"}<Check size={17} /></Button>
      </div>
    </header>

    {problem && <div className="inline-alert" role="alert">{problem}</div>}
    {!showFeelings && finish.error && <div className="inline-alert" role="alert">{finish.error.message}</div>}

    <div className="session-layout">
      <div className="session-exercise-list">{exercises.map((prescription) => {
        const sets = (grouped[prescription.id] ?? []).toSorted((a, b) => a.set_index - b.set_index);
        const done = sets.filter((set) => set.sync === "saved").length;
        const finished = done >= prescription.target_sets;
        const timed = prescription.exercise.modality === "isometric_hold";
        const spare = formatSpareReps(prescription.target_rir);

        // Everything you are not doing right now folds down to one tappable line.
        if (prescription.id !== activeId) {
          return <button type="button" className="accordion-row" key={prescription.id} onClick={() => setOpenId(prescription.id)}>
            <span className={`set-number ${finished ? "saved" : ""}`}>{finished ? <Check size={14} /> : prescription.order_index}</span>
            <div>
              <strong>{prescription.exercise.name}</strong>
              <small>{done} of {sets.length} sets done · {targetLabel(prescription)}</small>
            </div>
            <ChevronDown size={17} />
          </button>;
        }

        return <Card className="session-exercise" key={prescription.id}>
          <div className="session-exercise-head">
            <div>
              <h2>{prescription.exercise.name}</h2>
              <span className="focus-list">{targetLabel(prescription)}{spare ? ` · ${spare}` : ""}</span>
            </div>
            <span className="pill"><Timer size={13} /> {clock(prescription.rest_seconds)} rest</span>
          </div>
          <div className="set-table-wrap">
            <table className="set-table">
              <thead>
                <tr>
                  <th>Set</th>
                  {!timed && <th>Weight kg</th>}
                  <th>{timed ? "Seconds" : "Reps"}</th>
                  <th><abbr title="Reps in reserve — how many more you could have done">Reps left</abbr></th>
                  <th>Save</th>
                  <th><span className="sr-only">Copy or remove a set</span></th>
                </tr>
              </thead>
              <tbody>{sets.map((draft, index) => <tr key={draft.client_operation_id}>
                <td><span className={`set-number ${draft.sync === "saved" ? "saved" : ""}`}>{draft.sync === "saved" ? <Check size={14} /> : draft.set_index}</span></td>
                {!timed && <td><input className="input" inputMode="decimal" type="number" min="0" step="0.5" aria-label={`Weight in kg for set ${draft.set_index}`} value={draft.load_kg ?? ""} onChange={(e) => update(sessionId, draft.client_operation_id, { load_kg: e.target.value === "" ? null : Number(e.target.value), sync: "draft", completed: false })} /></td>}
                <td><input className="input" inputMode="numeric" type="number" min="0" aria-label={`${timed ? "Seconds held" : "Reps"} for set ${draft.set_index}`} value={(timed ? draft.seconds : draft.reps) ?? ""} onChange={(e) => update(sessionId, draft.client_operation_id, timed ? { seconds: Number(e.target.value), sync: "draft", completed: false } : { reps: Number(e.target.value), sync: "draft", completed: false })} /></td>
                <td><input className="input" inputMode="numeric" type="number" min="0" max="10" aria-label={`Reps left in the tank for set ${draft.set_index}`} value={draft.rir ?? ""} onChange={(e) => update(sessionId, draft.client_operation_id, { rir: e.target.value === "" ? null : Number(e.target.value), sync: "draft", completed: false })} /></td>
                <td><button className="icon-button" type="button" aria-label={`Save set ${draft.set_index}`} disabled={draft.sync === "pending"} onClick={() => saveSet(draft)}>{draft.sync === "pending" ? <RotateCcw className="spinner" size={15} /> : draft.sync === "saved" ? <Check size={16} /> : <Save size={16} />}</button></td>
                <td><div className="set-row-actions">
                  {index > 0 && <button className="icon-button" type="button" aria-label={`Copy set ${sets[index - 1].set_index} into set ${draft.set_index}`} onClick={() => { const previous = sets[index - 1]; update(sessionId, draft.client_operation_id, { load_kg: previous.load_kg, reps: previous.reps, seconds: previous.seconds, rir: previous.rir, sync: "draft", completed: false }); }}><Copy size={14} /></button>}
                  {sets.length > prescription.target_sets && <button className="icon-button" type="button" aria-label={`Remove set ${draft.set_index}`} onClick={() => deleteSet(draft)}><Trash2 size={14} /></button>}
                </div></td>
              </tr>)}</tbody>
            </table>
          </div>
          <div className="session-actions">
            <Button variant="ghost" type="button" onClick={() => addSet(prescription)}><Plus size={15} /> Add set</Button>
            {/* Moving on is a choice, not something that happens to you when the
                last set saves and the timer starts. */}
            {nextExercise && <Button variant="secondary" className="next-exercise" type="button" onClick={() => setOpenId(nextExercise.id)}><span>Next: {nextExercise.exercise.name}</span><ArrowRight size={15} /></Button>}
          </div>
        </Card>;
      })}</div>

      <aside className="session-side">
        <Card className="timer-card">
          <span className="eyebrow">Rest timer</span>
          <div className="timer-display">{clock(rest)}</div>
          <div style={{ display: "flex", gap: 7, justifyContent: "center" }}>
            <Button variant="ghost" onClick={() => setRest((value) => value + 30)}>+30s</Button>
            <Button variant="ghost" onClick={() => setRest(0)}>Skip</Button>
          </div>
        </Card>
      </aside>
    </div>

    {/* The countdown used to live only in the right rail, which becomes a static
        block below 1101px — so on a phone it landed thousands of pixels below the
        fold at the exact moment saving a set started it. The rail is hidden at
        that width and this bar takes over, so only one of the two is ever live. */}
    {rest > 0 && <div className="rest-bar">
      <Timer size={20} />
      <div className="rest-bar-copy">
        <strong className="rest-bar-time">{clock(rest)}</strong>
        <span>Rest, then start your next set</span>
      </div>
      <div className="rest-bar-actions">
        <Button variant="secondary" className="button-small" onClick={() => setRest((value) => value + 30)}>+30s</Button>
        <Button variant="ghost" className="button-small" onClick={() => setRest(0)}>Skip</Button>
      </div>
    </div>}

    {showFeelings && <div className="sheet-backdrop">
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={feelingsTitleId}>
        <h2 id={feelingsTitleId}>How did that feel?</h2>
        <p>One tap. It is how AthleteOS decides what to load on the bar next time.</p>
        <div className="sheet-options">{FEELINGS.map((feeling) => <button type="button" className="sheet-option" key={feeling.rating} disabled={finish.isPending} onClick={() => finish.mutate(feeling)}>
          <span>{feeling.label}<small>{feeling.hint}</small></span>
        </button>)}</div>
        {finish.error && <p className="field-error" role="alert" style={{ marginTop: 12 }}>{finish.error.message}</p>}
        <div className="sheet-foot">
          <button type="button" className="text-link" disabled={finish.isPending} onClick={() => finish.mutate(null)}>Finish without answering</button>
          <button type="button" className="text-link" disabled={finish.isPending} onClick={closeFeelings}>Keep training</button>
        </div>
      </div>
    </div>}
  </>;
}
