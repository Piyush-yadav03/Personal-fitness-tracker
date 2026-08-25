"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpDown, CalendarDays, Check, Clock3, History, MoreHorizontal, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import Link from "next/link";
import { FormEvent, useCallback, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button, Card, ErrorState, LoadingState } from "@/components/primitives";
import { api, formatDay, formatFocus, formatLoad, formatSpareReps } from "@/lib/api";
import { useDismiss } from "@/lib/use-dismiss";
import type { Exercise, Prescription, ProgramDay } from "@/types/api";

type EditValues = {
  exercise_id: string;
  exercise_name: string;
  target_sets: number;
  rep_min: number | null;
  rep_max: number | null;
  target_seconds: number | null;
  rest_seconds: number;
  target_rir: number | null;
  notes: string | null;
};

type EditResult = { program_id: string; day_id: string; prescribed_exercise_id?: string };

/** `90` → `1 min 30 sec rest`, the way a person would say it. */
function restLabel(seconds: number) {
  if (seconds < 60) return `${seconds} sec rest`;
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return remainder ? `${minutes} min ${remainder} sec rest` : `${minutes} min rest`;
}

export default function WorkoutDayPage() {
  const { dayId } = useParams<{ dayId: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);
  const [showDayEdit, setShowDayEdit] = useState(false);
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSearch, setEditSearch] = useState("");
  const [editValues, setEditValues] = useState<EditValues | null>(null);
  // Reordering is a mode rather than a pair of arrows on every row: it keeps one
  // 44px control per exercise the rest of the time.
  const [reordering, setReordering] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Prescription | null>(null);
  const closeMenu = useCallback(() => setOpenMenu(null), []);
  useDismiss(openMenu !== null, closeMenu, ".menu-wrap");

  const dayQuery = useQuery({
    queryKey: ["training-day", dayId],
    queryFn: () => api<{ day: ProgramDay }>(`/training/days/${dayId}`),
  });
  const exerciseQuery = useQuery({
    queryKey: ["plan-exercise-search", search],
    queryFn: () => api<{ items: Exercise[] }>(`/exercises?q=${encodeURIComponent(search)}&page_size=12`),
    enabled: showAdd,
  });
  const replacementQuery = useQuery({
    queryKey: ["plan-exercise-replacement", editSearch],
    queryFn: () => api<{ items: Exercise[] }>(`/exercises?q=${encodeURIComponent(editSearch)}&page_size=12`),
    enabled: Boolean(editingId && editSearch.trim()),
  });

  const finishEdit = async (result: EditResult) => {
    setShowAdd(false);
    setEditingId(null);
    setEditValues(null);
    setPendingDelete(null);
    await queryClient.invalidateQueries({ queryKey: ["active-program"] });
    router.replace(`/workouts/day/${result.day_id}`);
  };

  const start = useMutation({
    mutationFn: () => api<{ session_id: string }>("/workouts", { method: "POST", body: JSON.stringify({ program_day_id: dayId }) }),
    onSuccess: (result) => router.push(`/workouts/session/${result.session_id}`),
  });
  const addExercise = useMutation({
    mutationFn: ({ day, exerciseId }: { day: ProgramDay; exerciseId: string }) => api<EditResult>(`/programs/${day.program_id}/days/${day.id}/exercises`, { method: "POST", body: JSON.stringify({ exercise_id: exerciseId }) }),
    onSuccess: finishEdit,
  });
  const updateExercise = useMutation({
    mutationFn: ({ day, itemId, values, orderIndex }: { day: ProgramDay; itemId: string; values: EditValues; orderIndex?: number }) => api<EditResult>(`/programs/${day.program_id}/days/${day.id}/exercises/${itemId}`, {
      method: "PATCH",
      body: JSON.stringify({
        exercise_id: values.exercise_id,
        order_index: orderIndex,
        target_sets: values.target_sets,
        rep_min: values.rep_min,
        rep_max: values.rep_max,
        target_seconds: values.target_seconds,
        rest_seconds: values.rest_seconds,
        target_rir: values.target_rir,
        notes: values.notes,
      }),
    }),
    onSuccess: finishEdit,
  });
  const deleteExercise = useMutation({
    mutationFn: ({ day, itemId }: { day: ProgramDay; itemId: string }) => api<EditResult>(`/programs/${day.program_id}/days/${day.id}/exercises/${itemId}`, { method: "DELETE" }),
    onSuccess: finishEdit,
  });
  const updateDay = useMutation({
    mutationFn: ({ day, title, focus, scheduledDate, minutes }: { day: ProgramDay; title: string; focus: string; scheduledDate: string | null; minutes: number }) => api<EditResult>(`/programs/${day.program_id}/days/${day.id}`, {
      method: "PATCH",
      body: JSON.stringify({ title, focus: focus.split(",").map((value) => value.trim()).filter(Boolean), scheduled_date: scheduledDate, estimated_minutes: minutes }),
    }),
    onSuccess: (result) => { setShowDayEdit(false); finishEdit(result); },
  });

  if (dayQuery.isLoading) return <LoadingState label="Opening this workout…" />;
  if (dayQuery.isError || !dayQuery.data) return <ErrorState message={dayQuery.error?.message} onRetry={() => dayQuery.refetch()} />;
  const day = dayQuery.data.day;
  const actionError = start.error ?? addExercise.error ?? updateExercise.error ?? deleteExercise.error ?? updateDay.error;
  const empty = day.exercises.length === 0;
  const startLabel = start.isPending ? "Opening…" : "Start workout";

  function beginEdit(item: Prescription) {
    setEditingId(item.id);
    setEditSearch("");
    setEditValues(valuesFor(item));
  }

  function valuesFor(item: Prescription): EditValues {
    return {
      exercise_id: item.exercise.id,
      exercise_name: item.exercise.name,
      target_sets: item.target_sets,
      rep_min: item.rep_min,
      rep_max: item.rep_max,
      target_seconds: item.target_seconds,
      rest_seconds: item.rest_seconds,
      target_rir: item.target_rir,
      notes: item.notes,
    };
  }

  return <>
    <header className="page-head">
      <div>
        <Link className="tiny" href="/workouts"><ArrowLeft size={13} style={{ display: "inline" }} /> Your plan</Link>
        <h1 style={{ marginTop: 12 }}>{day.title}</h1>
        <p>{formatFocus(day.focus)} · {day.exercises.length === 1 ? "1 exercise" : `${day.exercises.length} exercises`} · about {day.estimated_minutes} minutes</p>
        {day.scheduled_date && <span className="scheduled-day-label"><CalendarDays size={14} /> {formatDay(day.scheduled_date)}</span>}
      </div>
      <div className="head-actions">
        <div className="menu-wrap">
          <button className="icon-button" aria-label="More workout options" aria-expanded={openMenu === "day"} onClick={() => setOpenMenu((value) => (value === "day" ? null : "day"))}><MoreHorizontal size={18} /></button>
          {openMenu === "day" && <div className="menu">
            <button className="menu-item" onClick={() => { setOpenMenu(null); setShowDayEdit(true); setShowAdd(false); }}><Pencil size={15} /> Rename, move or resize</button>
            <button className="menu-item" disabled={day.exercises.length < 2} onClick={() => { setOpenMenu(null); setReordering((value) => !value); setEditingId(null); }}><ArrowUpDown size={15} /> {reordering ? "Finish reordering" : "Change the order"}</button>
          </div>}
        </div>
        <Button variant="secondary" onClick={() => { setShowAdd((value) => !value); setShowDayEdit(false); }}><Plus size={16} /> Add exercise</Button>
        <Button className="desktop-only" disabled={start.isPending || empty} onClick={() => start.mutate()}>{startLabel}<ArrowRight size={17} /></Button>
      </div>
    </header>

    {actionError && <div className="inline-alert" role="alert">{actionError.message}</div>}

    {reordering && <div className="reorder-note"><ArrowUpDown size={15} /> <span>Use the arrows to move exercises. Changes save as you go.</span><Button variant="secondary" className="button-small" onClick={() => setReordering(false)}><Check size={14} /> Done</Button></div>}

    {showDayEdit && <DayEditor day={day} pending={updateDay.isPending} onClose={() => setShowDayEdit(false)} onSave={(values) => updateDay.mutate({ day, ...values })} />}

    {showAdd && <Card className="plan-editor-panel">
      <div className="editor-panel-head"><div><span className="eyebrow">Exercise library</span><h2>Add an exercise</h2><p>Search the whole library. You can change the sets, reps and rest after adding it.</p></div><button className="icon-button" aria-label="Close exercise search" onClick={() => setShowAdd(false)}><X size={17} /></button></div>
      <div className="search-input-wrap plan-exercise-search"><Search size={17} /><input className="input" aria-label="Search exercises to add" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name, muscle or equipment" /></div>
      {exerciseQuery.isLoading ? <LoadingState label="Searching…" /> : <div className="exercise-option-grid">{exerciseQuery.data?.items.map((exercise) => {
        const alreadyAdded = day.exercises.some((item) => item.exercise.id === exercise.id);
        return <button type="button" className="exercise-option" key={exercise.id} disabled={alreadyAdded || addExercise.isPending} onClick={() => addExercise.mutate({ day, exerciseId: exercise.id })}><span><strong>{exercise.name}</strong><small>{exercise.category} · {exercise.equipment_display}</small></span><span>{alreadyAdded ? "Added" : <Plus size={15} />}</span></button>;
      })}</div>}
    </Card>}

    <div className="day-view-list">{day.exercises.map((item, index) => <div key={item.id}>
      <Card className="exercise-row editable-exercise-row">
        <span className="exercise-order">{item.order_index}</span>
        <div>
          <h3>{item.exercise.name}</h3>
          <p>{item.exercise.primary_muscles.join(", ")} · {restLabel(item.rest_seconds)}{formatSpareReps(item.target_rir) ? ` · ${formatSpareReps(item.target_rir)}` : ""}</p>
          <div className="previous-line"><History size={12} style={{ display: "inline" }} /> {item.previous.length ? `Last time: ${item.previous.map((set) => `${formatLoad(set.load_kg)} × ${set.reps ?? "—"}`).join(", ")}` : "First time doing this one"}</div>
        </div>
        <div className="target">{item.target_sets} × {item.target_seconds ? `${item.target_seconds}s` : `${item.rep_min}–${item.rep_max}`}<small className="tiny">{item.target_seconds ? "sets × hold" : "sets × reps"}</small></div>
        {reordering
          ? <div className="exercise-edit-actions">
            <button className="icon-button" aria-label={`Move ${item.exercise.name} up`} disabled={index === 0 || updateExercise.isPending} onClick={() => updateExercise.mutate({ day, itemId: item.id, values: valuesFor(item), orderIndex: item.order_index - 1 })}><ArrowUp size={16} /></button>
            <button className="icon-button" aria-label={`Move ${item.exercise.name} down`} disabled={index === day.exercises.length - 1 || updateExercise.isPending} onClick={() => updateExercise.mutate({ day, itemId: item.id, values: valuesFor(item), orderIndex: item.order_index + 1 })}><ArrowDown size={16} /></button>
          </div>
          : <div className="exercise-edit-actions menu-wrap">
            <button className="icon-button" aria-label={`More options for ${item.exercise.name}`} aria-expanded={openMenu === item.id} onClick={() => setOpenMenu((value) => (value === item.id ? null : item.id))}><MoreHorizontal size={18} /></button>
            {openMenu === item.id && <div className="menu">
              <button className="menu-item" onClick={() => { setOpenMenu(null); if (editingId === item.id) setEditingId(null); else beginEdit(item); }}><Pencil size={15} /> Change sets, reps or exercise</button>
              <div className="menu-separator" />
              <button className="menu-item danger" disabled={day.exercises.length === 1 || deleteExercise.isPending} onClick={() => { setOpenMenu(null); setPendingDelete(item); }}><Trash2 size={15} /> Remove from this workout</button>
            </div>}
          </div>}
      </Card>
      {editingId === item.id && editValues && <Card className="exercise-edit-form">
        <div className="editor-panel-head"><div><span className="eyebrow">Exercise settings</span><h3>{editValues.exercise_name}</h3></div><button className="icon-button" aria-label="Close exercise editor" onClick={() => setEditingId(null)}><X size={16} /></button></div>
        <div className="search-input-wrap"><Search size={16} /><input className="input" aria-label="Find a replacement exercise" value={editSearch} onChange={(event) => setEditSearch(event.target.value)} placeholder="Swap this for another exercise — search by name" /></div>
        {editSearch.trim() && <div className="replacement-results">{replacementQuery.data?.items.map((exercise) => <button type="button" key={exercise.id} onClick={() => { setEditValues({ ...editValues, exercise_id: exercise.id, exercise_name: exercise.name }); setEditSearch(""); }}><span>{exercise.name}</span><small>{exercise.equipment_display}</small></button>)}</div>}
        <form className="prescription-form" onSubmit={(event) => { event.preventDefault(); updateExercise.mutate({ day, itemId: item.id, values: editValues }); }}>
          <NumberField label="Sets" value={editValues.target_sets} min={1} max={10} onChange={(value) => setEditValues({ ...editValues, target_sets: value ?? 1 })} />
          <NumberField label="Reps from" value={editValues.rep_min} min={1} max={1000} onChange={(value) => setEditValues({ ...editValues, rep_min: value })} />
          <NumberField label="Reps to" value={editValues.rep_max} min={1} max={1000} onChange={(value) => setEditValues({ ...editValues, rep_max: value })} />
          <NumberField label="Rest (seconds)" value={editValues.rest_seconds} min={0} max={1800} onChange={(value) => setEditValues({ ...editValues, rest_seconds: value ?? 0 })} />
          {/* The three fields almost nobody changes. Still here, just not first. */}
          <details className="disclosure prescription-more">
            <summary>More options</summary>
            <div className="disclosure-body prescription-more-body">
              <NumberField label="Hold time (seconds)" value={editValues.target_seconds} min={1} max={86400} onChange={(value) => setEditValues({ ...editValues, target_seconds: value })} />
              <NumberField label="Reps left in the tank" value={editValues.target_rir} min={0} max={10} onChange={(value) => setEditValues({ ...editValues, target_rir: value })} />
              <label className="field prescription-notes"><span>Notes</span><input className="input" value={editValues.notes ?? ""} onChange={(event) => setEditValues({ ...editValues, notes: event.target.value || null })} placeholder="Anything you want to remember about this movement" /></label>
            </div>
          </details>
          <Button type="submit" disabled={updateExercise.isPending}>{updateExercise.isPending ? "Saving…" : "Save changes"}</Button>
        </form>
      </Card>}
    </div>)}</div>

    {empty && <Card className="empty-state"><h3>Nothing in this workout yet</h3><p>Add at least one exercise and you can start the session.</p><Button onClick={() => setShowAdd(true)}><Plus size={15} /> Add your first exercise</Button></Card>}

    <details className="disclosure" style={{ marginTop: 16 }}>
      <summary><Clock3 size={14} style={{ display: "inline", marginRight: 8 }} /> How to run this session safely</summary>
      <div className="disclosure-body">
        <p>Warm up properly before your first heavy set.</p>
        <p>Stop a set that causes sharp pain, and leave the number of spare reps shown on each exercise.</p>
        <p>Changing this workout never rewrites sessions you have already finished.</p>
      </div>
    </details>

    {/* Mobile counterpart of the header primary — the one on the left is hidden
        below 768px, so only ever one is on screen. */}
    <div className="sticky-action-bar">
      <Button className="button-wide" disabled={start.isPending || empty} onClick={() => start.mutate()}>{startLabel}<ArrowRight size={17} /></Button>
      {empty && <p className="helper-line">Add an exercise first.</p>}
    </div>

    {pendingDelete && <ConfirmDialog
      title={`Remove ${pendingDelete.exercise.name}?`}
      body="It comes out of this workout only. Sets you have already logged for it stay in your history."
      confirmLabel="Remove exercise"
      pending={deleteExercise.isPending}
      onCancel={() => setPendingDelete(null)}
      onConfirm={() => deleteExercise.mutate({ day, itemId: pendingDelete.id })}
    />}
  </>;
}

function NumberField({ label, value, min, max, onChange }: { label: string; value: number | null; min: number; max: number; onChange: (value: number | null) => void }) {
  return <label className="field"><span>{label}</span><input className="input" type="number" min={min} max={max} value={value ?? ""} onChange={(event) => onChange(event.target.value === "" ? null : Number(event.target.value))} /></label>;
}

function DayEditor({ day, pending, onClose, onSave }: { day: ProgramDay; pending: boolean; onClose: () => void; onSave: (values: { title: string; focus: string; scheduledDate: string | null; minutes: number }) => void }) {
  const [title, setTitle] = useState(day.title);
  const [focus, setFocus] = useState(day.focus.join(", "));
  const [scheduledDate, setScheduledDate] = useState(day.scheduled_date ?? "");
  const [minutes, setMinutes] = useState(day.estimated_minutes);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (title.trim()) onSave({ title: title.trim(), focus, scheduledDate: scheduledDate || null, minutes });
  }
  return <Card className="plan-editor-panel"><div className="editor-panel-head"><div><span className="eyebrow">Workout details</span><h2>Rename, move or resize</h2><p>Only this workout changes. The rest of your week stays as it is.</p></div><button className="icon-button" aria-label="Close day editor" onClick={onClose}><X size={17} /></button></div><form className="day-form" onSubmit={submit}><label className="field"><span>Workout name</span><input className="input" required value={title} onChange={(event) => setTitle(event.target.value)} /></label><label className="field"><span>Focus areas</span><input className="input" value={focus} onChange={(event) => setFocus(event.target.value)} placeholder="Chest, Back, Shoulders" /></label><label className="field"><span>Workout date</span><input className="input" type="date" value={scheduledDate} onChange={(event) => setScheduledDate(event.target.value)} /></label><label className="field"><span>Minutes</span><input className="input" type="number" min={15} max={240} value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} /></label><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save changes"}</Button></form></Card>;
}
