"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Dumbbell, Gauge, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { Button, Card, ErrorState, LoadingState } from "@/components/primitives";
import { api, formatNumber } from "@/lib/api";
import type { WorkoutSession } from "@/types/api";

/**
 * `/recommendations` is the athlete's whole decision history — the newest 50 rows
 * across every session. `evidence` is the snapshot the backend stores with each
 * one, and it is what ties a decision to the session and exercise it came from.
 */
type Decision = {
  id: string;
  decision_type: string;
  explanation: string;
  confidence: number;
  rule_set_version?: string | null;
  safety_checks?: string[] | null;
  evidence?: { session_id?: string; prescription_id?: string } | null;
};

/**
 * The backend's own wording — "another comparable exposure", "load progression" —
 * is written for the engine, not the athlete. Say the same thing plainly and keep
 * the original sentence in the "Why this?" disclosure underneath.
 */
const DECISION_COPY: Record<string, { pill: string; body: string }> = {
  increase_load: {
    pill: "Go a little heavier",
    body: "You finished the top of the rep range with reps to spare twice in a row, so add a small amount of weight next time.",
  },
  hold_plan: {
    pill: "Same weight again",
    body: "Repeat these numbers next time. One more session at this weight tells AthleteOS whether you are ready to go up.",
  },
  reduce_load: {
    pill: "Drop the weight a little",
    body: "The last sets cost more than they should have. Take a little off and build back up.",
  },
};

function decisionCopy(decisionType: string) {
  return DECISION_COPY[decisionType] ?? { pill: decisionType.replaceAll("_", " "), body: "" };
}

export default function WorkoutSummaryPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const sessionQuery = useQuery({ queryKey: ["workout", sessionId], queryFn: () => api<{ session: WorkoutSession }>(`/workouts/${sessionId}`) });
  const recommendations = useQuery({ queryKey: ["recommendations"], queryFn: () => api<{ items: Decision[] }>("/recommendations") });

  if (sessionQuery.isLoading) return <LoadingState label="Adding up your workout…" />;
  if (sessionQuery.isError || !sessionQuery.data) return <ErrorState message={sessionQuery.error?.message} onRetry={() => sessionQuery.refetch()} />;

  const session = sessionQuery.data.session;
  const duration = session.completed_at
    ? Math.max(1, Math.round((new Date(session.completed_at).getTime() - new Date(session.started_at).getTime()) / 60000))
    : 0;
  const completedSets = session.sets.filter((item) => item.completed);
  const reps = completedSets.reduce((total, item) => total + (item.reps ?? 0), 0);

  // The old page took the newest three decisions from the whole history and
  // printed them unlabelled, so the same sentence appeared three times over. One
  // decision belongs to one exercise in one session — say which.
  const seen = new Set<string>();
  const changes = (recommendations.data?.items ?? [])
    .filter((item) => item.evidence?.session_id === sessionId)
    .filter((item) => {
      const key = item.evidence?.prescription_id ?? item.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((item) => ({
      decision: item,
      exercise: session.day.exercises.find((prescription) => prescription.id === item.evidence?.prescription_id)?.exercise.name,
    }));

  return <>
    <header className="page-head">
      <div>
        <span className="eyebrow"><CheckCircle2 size={14} style={{ display: "inline" }} /> Workout finished</span>
        <h1>{session.day.title}, done.</h1>
        <p>Everything is saved. Here is what changes next time.</p>
      </div>
      <div className="head-actions">
        <Link href="/workouts"><Button variant="secondary">Your plan</Button></Link>
        <Link href="/dashboard"><Button>Go to dashboard <ArrowRight size={16} /></Button></Link>
      </div>
    </header>

    <section className="stat-strip">
      <div><span>Total lifted</span><strong>{formatNumber(session.total_volume_kg, 0)} kg</strong><small>weight × reps, added up</small></div>
      <div><span>Time in the gym</span><strong>{duration} min</strong><small>start to finish</small></div>
      <div><span>Sets</span><strong>{completedSets.length}</strong><small>completed</small></div>
      <div><span>Reps</span><strong>{formatNumber(reps, 0)}</strong><small>across every set</small></div>
    </section>

    <div className="report-grid" style={{ marginTop: 18 }}>
      <Card className="report-card">
        <span className="eyebrow"><Dumbbell size={13} style={{ display: "inline" }} /> What you did</span>
        <ul className="report-list">{session.day.exercises.map((item) => {
          const done = completedSets.filter((set) => set.prescribed_exercise_id === item.id).length;
          return <li key={item.id}>
            <span>{item.exercise.name}</span>
            <strong>{done === 0 ? "Skipped" : `${done} of ${item.target_sets} sets`}</strong>
          </li>;
        })}</ul>
      </Card>

      <Card className="report-card">
        <span className="eyebrow"><Gauge size={13} style={{ display: "inline" }} /> Next time</span>
        {recommendations.isLoading && <p className="tiny" style={{ marginTop: 16 }}>Working out what to change…</p>}
        {recommendations.isError && <p className="tiny" style={{ marginTop: 16 }}>Your sets are saved. AthleteOS could not load its notes for next time — they will be on your plan when you open it.</p>}
        {changes.map(({ decision, exercise }) => {
          const copy = decisionCopy(decision.decision_type);
          return <div className="next-change" key={decision.id}>
            <div className="next-change-head">
              <span className={`pill ${decision.decision_type === "increase_load" ? "pill-success" : ""}`}><TrendingUp size={13} /> {copy.pill}</span>
              {exercise && <strong>{exercise}</strong>}
            </div>
            {copy.body && <p>{copy.body}</p>}
            {/* "Confidence 60%" meant nothing on its own. The engine's own
                reasoning, its certainty and the checks it ran live here. */}
            <details className="disclosure">
              <summary>Why this?</summary>
              <div className="disclosure-body">
                <p>{decision.explanation}</p>
                <p>AthleteOS is {Math.round(decision.confidence * 100)}% confident in this call{decision.rule_set_version ? `, using plan rules ${decision.rule_set_version}` : ""}.</p>
                {decision.safety_checks?.length ? <p>Checked first: {decision.safety_checks.map((check) => check.replaceAll("_", " ")).join(", ")}.</p> : null}
              </div>
            </details>
          </div>;
        })}
        {!recommendations.isLoading && !recommendations.isError && !changes.length && <p className="tiny" style={{ marginTop: 16 }}>Nothing to change yet. AthleteOS needs one more workout at these weights before it suggests going heavier.</p>}
      </Card>
    </div>
  </>;
}
