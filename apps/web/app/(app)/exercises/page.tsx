"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Clock3, Database, Dumbbell, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { Button, Card, EmptyState, ErrorState, LoadingState } from "@/components/primitives";
import { api } from "@/lib/api";
import type { Exercise } from "@/types/api";

type Facet = { value: string; count: number };
type ExerciseResults = {
  items: Exercise[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
  facets: {
    categories: Facet[];
    equipment: Facet[];
    difficulties: Facet[];
    training_types: Facet[];
    tracking_metrics: Facet[];
  };
  dataset: { version: string; exercise_count: number; split_template_count: number; prescription_count: number };
};

function label(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function target(exercise: Exercise) {
  const range = `${exercise.default_rep_min}–${exercise.default_rep_max}`;
  if (exercise.tracking_metric === "seconds") return `${range} sec`;
  if (exercise.tracking_metric === "meters") return `${range} m`;
  if (exercise.tracking_metric === "minutes") return `${range} min`;
  return `${range} reps`;
}

export default function ExercisesPage() {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [trainingType, setTrainingType] = useState("");
  const [category, setCategory] = useState("");
  const [equipment, setEquipment] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [compound, setCompound] = useState("");
  const [page, setPage] = useState(1);
  // Five dropdowns used to sit permanently across the top, clipping their own
  // labels. Search is what people actually use; the rest is one tap away.
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const search = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), page_size: "24" });
    if (debounced) params.set("q", debounced);
    if (trainingType) params.set("training_type", trainingType);
    if (category) params.set("category", category);
    if (equipment) params.set("equipment", equipment);
    if (difficulty) params.set("difficulty", difficulty);
    if (compound) params.set("compound", compound);
    return params.toString();
  }, [category, compound, debounced, difficulty, equipment, page, trainingType]);

  const exercises = useQuery({
    queryKey: ["exercises", search],
    queryFn: () => api<ExerciseResults>(`/exercises?${search}`),
  });
  const data = exercises.data;
  const activeFilters = [trainingType, category, equipment, difficulty, compound].filter(Boolean).length;
  const hasFilters = Boolean(query) || activeFilters > 0;
  function clearFilters() {
    setQuery("");
    setDebounced("");
    setTrainingType("");
    setCategory("");
    setEquipment("");
    setDifficulty("");
    setCompound("");
    setPage(1);
  }

  return <>
    <header className="page-head">
      <div>
        <h1>Exercise library</h1>
        <p>Search every movement AthleteOS knows. Each one tells you what it works, the kit you need, how to do it safely and what to use instead.</p>
      </div>
    </header>

    <Card className="catalog-toolbar">
      <div className="search-input-wrap catalog-search"><Search size={18} /><input className="input" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Search a name, a muscle or a piece of kit" aria-label="Search exercise catalogue" /></div>
      <Button variant={showFilters ? "secondary" : "ghost"} className="catalog-filter-toggle" aria-expanded={showFilters} onClick={() => setShowFilters((value) => !value)}>
        <SlidersHorizontal size={16} /> Filters{activeFilters > 0 ? ` (${activeFilters})` : ""}
      </Button>
      {hasFilters && <Button variant="ghost" className="catalog-filter-clear" onClick={clearFilters}><X size={15} /> Start over</Button>}
      {showFilters && <div className="catalog-filters">
        <select className="select" value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }} aria-label="Filter by body area"><option value="">All body areas</option>{data?.facets.categories.map((item) => <option key={item.value} value={item.value}>{label(item.value)} ({item.count})</option>)}</select>
        <select className="select" value={equipment} onChange={(event) => { setEquipment(event.target.value); setPage(1); }} aria-label="Filter by equipment"><option value="">Any equipment</option>{data?.facets.equipment.map((item) => <option key={item.value} value={item.value}>{label(item.value)} ({item.count})</option>)}</select>
        <select className="select" value={difficulty} onChange={(event) => { setDifficulty(event.target.value); setPage(1); }} aria-label="Filter by experience level"><option value="">Any experience level</option>{data?.facets.difficulties.map((item) => <option key={item.value} value={item.value}>{label(item.value)} ({item.count})</option>)}</select>
        <select className="select" value={trainingType} onChange={(event) => { setTrainingType(event.target.value); setPage(1); }} aria-label="Filter by athlete type"><option value="">Any athlete type</option>{data?.facets.training_types.map((item) => <option key={item.value} value={item.value}>{label(item.value)} ({item.count})</option>)}</select>
        <select className="select" value={compound} onChange={(event) => { setCompound(event.target.value); setPage(1); }} aria-label="Filter by how many muscles a movement works"><option value="">One muscle or several</option><option value="true">Works several muscles</option><option value="false">Works one muscle</option></select>
      </div>}
    </Card>

    {exercises.isLoading ? <LoadingState label="Loading the exercise library…" /> : exercises.isError ? <ErrorState message={exercises.error.message} onRetry={() => exercises.refetch()} /> : data?.items.length ? <>
      <div className="section-title"><h2>{data.total} movement{data.total === 1 ? "" : "s"}</h2><span className="tiny">Page {data.page} of {data.pages}</span></div>
      <div className="plan-grid exercise-catalog-grid">{data.items.map((exercise) => <Card className="day-card exercise-card" key={exercise.id}>
        <div className="exercise-card-top"><span className="pill"><Dumbbell size={13} /> {exercise.equipment_display ?? exercise.equipment.map(label).join(" · ")}</span></div>
        <h3>{exercise.name}</h3>
        <span className="focus-list">Works your {exercise.primary_muscles.join(", ").toLowerCase()}</span>
        <div className="exercise-card-target"><strong>{exercise.default_sets} sets</strong><span>{target(exercise)}</span><span><Clock3 size={13} /> {exercise.rest_seconds}s rest</span></div>
        <div className="chip-grid compact-chips"><span className="pill">{label(exercise.category)}</span><span className="pill">{label(exercise.movement_pattern)}</span><span className="pill">{label(exercise.difficulty)}</span>{exercise.is_unilateral && <span className="pill">One side at a time</span>}</div>
        <Link href={`/exercises/${exercise.id}`} className="text-link">How to do it <ArrowRight size={13} /></Link>
      </Card>)}</div>
      {data.pages > 1 && <nav className="pagination" aria-label="Exercise pages"><Button variant="secondary" disabled={page === 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ArrowLeft size={15} /> Previous</Button><span>Page {page} of {data.pages}</span><Button variant="secondary" disabled={page === data.pages} onClick={() => setPage((value) => Math.min(data.pages, value + 1))}>Next <ArrowRight size={15} /></Button></nav>}
    </> : <EmptyState icon={<Search />} title="Nothing matched that" message="Try a shorter word, or clear a filter and search again." action={hasFilters ? <Button onClick={clearFilters}>Start over</Button> : undefined} />}

    {/* The dataset counts and the version pill used to be the first thing on the
        page, above the search box. They are reference numbers, not a starting
        point — so they live here, closed, with nothing removed. */}
    {data && <details className="disclosure catalog-details">
      <summary><Database size={14} style={{ display: "inline", marginRight: 8 }} /> Library details</summary>
      <div className="disclosure-body">
        <p>AthleteOS ships a fixed, versioned library, so a plan you followed last year still means the same thing today.</p>
        <div className="catalog-stats">
          <Card><strong>{data.dataset.exercise_count}</strong><span>Exercises</span></Card>
          <Card><strong>{data.dataset.split_template_count}</strong><span>Ready-made plans</span></Card>
          <Card><strong>{data.dataset.prescription_count}</strong><span>Set-and-rep recipes</span></Card>
          <Card><strong>{data.facets.categories.length}</strong><span>Body areas</span></Card>
        </div>
        <p>Library version {data.dataset.version}.</p>
      </div>
    </details>}
  </>;
}
