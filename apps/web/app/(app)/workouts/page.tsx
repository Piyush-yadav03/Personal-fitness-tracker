"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, Check, Clock3, Dumbbell, MoreHorizontal, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button, Card, EmptyState, ErrorState, LoadingState } from "@/components/primitives";
import { api, formatDay, formatFocus, todayIso } from "@/lib/api";
import { useDismiss } from "@/lib/use-dismiss";
import type { Program, ProgramDay } from "@/types/api";

type PlanTemplate = {
  id: string;
  name: string;
  approach_family: string;
  days_per_week: number;
  experience_min: string;
  experience_max: string;
  primary_goals: string[];
  athlete_types: string[];
  session_minutes: string;
  equipment_requirement: string;
  recovery_demand: string;
  description: string;
  recommended: boolean;
};

/**
 * The workout the athlete is most likely to open next: the soonest one still
 * ahead of them, or simply the first day when nothing is dated. ISO dates sort
 * correctly as strings, so no parsing is needed to compare them.
 */
function pickUpNext(days: ProgramDay[]) {
  const today = todayIso();
  const upcoming = days
    .filter((day) => day.scheduled_date && day.scheduled_date >= today)
    .sort((a, b) => a.scheduled_date!.localeCompare(b.scheduled_date!));
  return upcoming[0] ?? days[0];
}

function setSummary(day: ProgramDay) {
  const count = day.exercises.length;
  const exercises = count === 1 ? "1 exercise" : `${count} exercises`;
  return `${exercises} · about ${day.estimated_minutes} min`;
}

export default function WorkoutsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [showEditor, setShowEditor] = useState(false);
  const [editorTab, setEditorTab] = useState<"plan" | "day">("plan");
  const [templateId, setTemplateId] = useState("");
  const [title, setTitle] = useState("");
  const [focus, setFocus] = useState("");
  const [scheduledDate, setScheduledDate] = useState("");
  const [minutes, setMinutes] = useState(60);
  // Which day's `⋯` menu is open, which day is being rescheduled, and which
  // destructive action is waiting on a confirmation.
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [rescheduling, setRescheduling] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ProgramDay | null>(null);
  const [confirmRebuild, setConfirmRebuild] = useState(false);
  const closeMenu = useCallback(() => setOpenMenu(null), []);
  useDismiss(openMenu !== null, closeMenu, ".menu-wrap");

  const programQuery = useQuery({
    queryKey: ["active-program"],
    queryFn: () => api<{ program: Program | null }>("/programs/active"),
  });
  const templatesQuery = useQuery({
    queryKey: ["program-templates"],
    queryFn: () => api<{ items: PlanTemplate[]; total: number }>("/programs/templates"),
    enabled: showEditor,
  });

  const refreshProgram = () => queryClient.invalidateQueries({ queryKey: ["active-program"] });
  const generate = useMutation({
    mutationFn: () => api("/programs/generate", { method: "POST" }),
    onSuccess: async () => {
      setConfirmRebuild(false);
      await refreshProgram();
    },
  });
  const activate = useMutation({
    mutationFn: (splitId: string) => api(`/programs/templates/${splitId}/activate`, { method: "POST" }),
    onSuccess: async () => {
      setShowEditor(false);
      await refreshProgram();
    },
  });
  const addWorkout = useMutation({
    mutationFn: ({ programId }: { programId: string }) => api(`/programs/${programId}/days`, {
      method: "POST",
      body: JSON.stringify({
        title,
        focus: focus.split(",").map((value) => value.trim()).filter(Boolean),
        scheduled_date: scheduledDate || null,
        estimated_minutes: minutes,
      }),
    }),
    onSuccess: async () => {
      setTitle("");
      setFocus("");
      setScheduledDate("");
      setShowEditor(false);
      await refreshProgram();
    },
  });
  const deleteWorkout = useMutation({
    mutationFn: ({ programId, dayId }: { programId: string; dayId: string }) => api(`/programs/${programId}/days/${dayId}`, { method: "DELETE" }),
    onSuccess: async () => {
      setPendingDelete(null);
      await refreshProgram();
    },
  });
  const rescheduleWorkout = useMutation({
    mutationFn: ({ day, scheduledDate: nextDate }: { day: ProgramDay; scheduledDate: string | null }) => api(`/programs/${day.program_id}/days/${day.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        title: day.title,
        focus: day.focus,
        scheduled_date: nextDate,
        estimated_minutes: day.estimated_minutes,
      }),
    }),
    onSuccess: async () => {
      setRescheduling(null);
      await refreshProgram();
    },
  });
  const startWorkout = useMutation({
    mutationFn: (program_day_id: string) => api<{ session_id: string }>("/workouts", { method: "POST", body: JSON.stringify({ program_day_id }) }),
    onSuccess: (result) => router.push(`/workouts/session/${result.session_id}`),
  });

  if (programQuery.isLoading) return <LoadingState label="Loading your plan…" />;
  if (programQuery.isError) return <ErrorState message={programQuery.error.message} onRetry={() => programQuery.refetch()} />;
  const program = programQuery.data?.program;
  const templates = templatesQuery.data?.items ?? [];
  const selectedTemplate = templates.find((item) => item.id === templateId)
    ?? templates.find((item) => item.recommended)
    ?? templates[0];
  const actionError = generate.error ?? activate.error ?? addWorkout.error ?? deleteWorkout.error ?? rescheduleWorkout.error ?? startWorkout.error;
  const upNext = program?.days.length ? pickUpNext(program.days) : null;
  const restOfWeek = program?.days.filter((day) => day.id !== upNext?.id) ?? [];

  function submitDay(event: FormEvent) {
    event.preventDefault();
    if (program && title.trim()) addWorkout.mutate({ programId: program.id });
  }

  function openEditor(tab: "plan" | "day") {
    setEditorTab(tab);
    setShowEditor(true);
    setOpenMenu(null);
  }

  return <>
    <header className="page-head">
      <div>
        <span className="eyebrow">Your plan</span>
        <h1>{program?.name ?? "Your training week"}</h1>
        <p>{program ? "Editing your plan never changes workouts you have already finished." : "Finish setting up and AthleteOS will build your first week."}</p>
      </div>
      {program && <div className="head-actions">
        <Button variant="secondary" onClick={() => openEditor("plan")}><Pencil size={16} /> Edit plan</Button>
        <div className="menu-wrap">
          <button className="icon-button" aria-label="More plan options" aria-expanded={openMenu === "program"} onClick={() => setOpenMenu((value) => (value === "program" ? null : "program"))}><MoreHorizontal size={18} /></button>
          {openMenu === "program" && <div className="menu">
            <button className="menu-item" onClick={() => openEditor("day")}><Plus size={15} /> Add a workout</button>
            <div className="menu-separator" />
            <button className="menu-item danger" onClick={() => { setOpenMenu(null); setConfirmRebuild(true); }}><RefreshCw size={15} /> Rebuild this plan</button>
          </div>}
        </div>
      </div>}
    </header>

    {actionError && <div className="inline-alert" role="alert">{actionError.message}</div>}

    {program && showEditor && <Card className="plan-editor-panel">
      <div className="editor-panel-head">
        <div><span className="eyebrow">Edit plan</span><h2>Make a change</h2><p>Swap the whole structure for a different one, or add a single extra workout to the plan you already have.</p></div>
        <button className="icon-button" aria-label="Close plan editor" onClick={() => setShowEditor(false)}><X size={17} /></button>
      </div>
      <div className="tabs" role="tablist" aria-label="Plan changes">
        <button role="tab" type="button" id="tab-plan" aria-selected={editorTab === "plan"} aria-controls="panel-plan" className={`tab ${editorTab === "plan" ? "active" : ""}`} onClick={() => setEditorTab("plan")}>Swap the plan</button>
        <button role="tab" type="button" id="tab-day" aria-selected={editorTab === "day"} aria-controls="panel-day" className={`tab ${editorTab === "day" ? "active" : ""}`} onClick={() => setEditorTab("day")}>Add a workout</button>
      </div>
      {editorTab === "plan"
        ? <div className="tab-panel" role="tabpanel" id="panel-plan" aria-labelledby="tab-plan">
          <h3>Change workout plan</h3>
          <p className="helper-line">Your current plan is kept, so nothing you have already done is lost.</p>
          {templatesQuery.isLoading ? <LoadingState label="Loading the available plans…" /> : templatesQuery.isError ? <ErrorState message={templatesQuery.error.message} onRetry={() => templatesQuery.refetch()} /> : selectedTemplate && <div className="template-picker" style={{ marginTop: 16 }}>
            <label className="field"><span>Workout plan</span><select className="select" value={selectedTemplate.id} onChange={(event) => setTemplateId(event.target.value)}>{templates.map((item) => <option key={item.id} value={item.id}>{item.recommended ? "Recommended · " : ""}{item.name}</option>)}</select></label>
            <div className="template-preview">
              <div><span className="pill">{selectedTemplate.days_per_week} days a week</span>{selectedTemplate.recommended && <span className="pill pill-success">Recommended for you</span>}</div>
              <h3>{selectedTemplate.name}</h3>
              <p>{selectedTemplate.description}</p>
              <div className="template-facts"><span>{selectedTemplate.session_minutes} min a session</span><span>{selectedTemplate.experience_min}–{selectedTemplate.experience_max}</span><span>{selectedTemplate.equipment_requirement}</span><span>{selectedTemplate.recovery_demand} recovery</span></div>
            </div>
            <Button disabled={activate.isPending} onClick={() => activate.mutate(selectedTemplate.id)}>{activate.isPending ? "Switching…" : "Use this plan"}<ArrowRight size={16} /></Button>
          </div>}
        </div>
        : <div className="tab-panel" role="tabpanel" id="panel-day" aria-labelledby="tab-day">
          <h3>Add a workout</h3>
          <p className="helper-line">Create the day first, then open it to add exercises.</p>
          <form className="day-form" onSubmit={submitDay} style={{ marginTop: 16 }}>
            <label className="field"><span>Workout name</span><input className="input" required minLength={2} maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Example: Upper body strength" /></label>
            <label className="field"><span>Focus areas</span><input className="input" value={focus} onChange={(event) => setFocus(event.target.value)} placeholder="Chest, Back, Shoulders" /></label>
            <label className="field"><span>Workout date</span><input className="input" type="date" value={scheduledDate} onChange={(event) => setScheduledDate(event.target.value)} /></label>
            <label className="field"><span>Minutes</span><input className="input" type="number" min={15} max={240} value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} /></label>
            <Button type="submit" disabled={addWorkout.isPending || !title.trim()}>{addWorkout.isPending ? "Adding…" : "Add workout"}</Button>
          </form>
        </div>}
    </Card>}

    {program && upNext ? <>
      <Card className="up-next-card">
        <div>
          <span className="eyebrow">Up next</span>
          <h2>{upNext.title}</h2>
        </div>
        <div className="up-next-meta">
          <span><CalendarDays size={14} /> {formatDay(upNext.scheduled_date)}</span>
          <span><Dumbbell size={14} /> {upNext.exercises.length === 1 ? "1 exercise" : `${upNext.exercises.length} exercises`}</span>
          <span><Clock3 size={14} /> about {upNext.estimated_minutes} min</span>
          <span>{formatFocus(upNext.focus)}</span>
        </div>
        {upNext.exercises.length
          ? <ul className="day-card-list" style={{ margin: 0 }}>{upNext.exercises.slice(0, 5).map((item) => <li key={item.id}><span>{item.exercise.name}</span><span>{item.target_sets} × {item.target_seconds ? `${item.target_seconds}s` : `${item.rep_min}–${item.rep_max}`}</span></li>)}{upNext.exercises.length > 5 && <li><span>and {upNext.exercises.length - 5} more</span><span /></li>}</ul>
          : <div className="empty-day-note" style={{ margin: 0 }}>No exercises in this workout yet. Open it to add your first movement.</div>}
        {upNext.exercises.length
          ? <div>
            <Button className="button-wide" disabled={startWorkout.isPending} onClick={() => startWorkout.mutate(upNext.id)}>{startWorkout.isPending ? "Starting…" : "Start workout"} <ArrowRight size={17} /></Button>
            <p className="helper-line" style={{ textAlign: "center" }}><Link href={`/workouts/day/${upNext.id}`}>See or change the exercises</Link></p>
          </div>
          : <Link href={`/workouts/day/${upNext.id}`}><Button variant="secondary" className="button-wide">Add exercises <ArrowRight size={15} /></Button></Link>}
      </Card>

      {restOfWeek.length > 0 && <>
        <div className="section-title"><h2>Rest of your week</h2><span className="tiny">{restOfWeek.length === 1 ? "1 more workout" : `${restOfWeek.length} more workouts`}</span></div>
        <ul className="week-list">{restOfWeek.map((day) => <li className="card day-card week-card" key={day.id}>
          <div className="week-row">
            <Link className="week-row-main" href={`/workouts/day/${day.id}`}>
              <strong>{day.title}</strong>
              <small>{setSummary(day)} · {formatFocus(day.focus)}</small>
            </Link>
            <span className="week-row-when">{formatDay(day.scheduled_date)}</span>
            <div className="menu-wrap">
              <button className="icon-button" aria-label={`More options for ${day.title}`} aria-expanded={openMenu === day.id} onClick={() => setOpenMenu((value) => (value === day.id ? null : day.id))}><MoreHorizontal size={18} /></button>
              {openMenu === day.id && <div className="menu">
                <Link className="menu-item" href={`/workouts/day/${day.id}`}><ArrowRight size={15} /> Open workout</Link>
                <button className="menu-item" onClick={() => { setOpenMenu(null); setRescheduling((value) => (value === day.id ? null : day.id)); }}><CalendarDays size={15} /> Reschedule</button>
                <div className="menu-separator" />
                <button className="menu-item danger" disabled={program.days.length === 1} onClick={() => { setOpenMenu(null); setPendingDelete(day); }}><Trash2 size={15} /> Remove from plan</button>
              </div>}
            </div>
          </div>
          {rescheduling === day.id && <ScheduleDateEditor day={day} pending={rescheduleWorkout.isPending} onSave={(nextDate) => rescheduleWorkout.mutate({ day, scheduledDate: nextDate })} />}
        </li>)}</ul>
      </>}

      {/* The reasoning behind the plan matters once, when you first look at it —
          so it is here, closed, rather than above the workout you came to start. */}
      <details className="disclosure" style={{ marginTop: 16 }}>
        <summary>Why this plan</summary>
        <div className="disclosure-body">
          {program.rationale.map((reason) => <p key={reason}>{reason}</p>)}
          <p className="tiny">Built by AthleteOS plan builder {program.generator_version}, starting {formatDay(program.starts_on)}.</p>
        </div>
      </details>
    </> : <EmptyState icon={<Dumbbell />} title="No plan yet" message="Tell AthleteOS how you train and it will build a first week around the equipment you actually have." action={<Link href="/onboarding"><Button>Finish setup</Button></Link>} />}

    {pendingDelete && <ConfirmDialog
      title={`Remove ${pendingDelete.title}?`}
      body="This takes the workout out of your plan. Sessions you have already finished stay in your history."
      confirmLabel="Remove workout"
      pending={deleteWorkout.isPending}
      onCancel={() => setPendingDelete(null)}
      onConfirm={() => program && deleteWorkout.mutate({ programId: program.id, dayId: pendingDelete.id })}
    />}

    {confirmRebuild && <ConfirmDialog
      title="Rebuild this plan?"
      body="AthleteOS will build a fresh week from your current profile. Any workouts you added or rescheduled by hand will be replaced. Your finished sessions stay in your history."
      confirmLabel="Rebuild plan"
      pending={generate.isPending}
      onCancel={() => setConfirmRebuild(false)}
      onConfirm={() => generate.mutate()}
    />}
  </>;
}

function ScheduleDateEditor({ day, pending, onSave }: { day: ProgramDay; pending: boolean; onSave: (value: string | null) => void }) {
  const [value, setValue] = useState(day.scheduled_date ?? "");
  const changed = value !== (day.scheduled_date ?? "");

  return <div className="day-date-editor">
    <div className="day-date-copy"><CalendarDays size={15} /><span><strong>Workout date</strong><small>{value ? formatDay(value) : "No fixed day — do it whenever you can"}</small></span></div>
    <div className="day-date-actions">
      <input className="date-input" aria-label={`Workout date for ${day.title}`} type="date" value={value} onChange={(event) => setValue(event.target.value)} />
      <button type="button" className="date-save" disabled={!changed || pending} onClick={() => onSave(value || null)}>{pending ? <RefreshCw size={14} /> : <Check size={14} />}<span>{pending ? "Saving" : "Save"}</span></button>
    </div>
  </div>;
}
