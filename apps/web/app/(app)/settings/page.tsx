"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, ExternalLink, LockKeyhole, LogOut, Palette, ScanLine, ShieldCheck, Trash2, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Card, ErrorState, LoadingState } from "@/components/primitives";
import { ThemeToggle } from "@/components/theme-toggle";
import { api } from "@/lib/api";

type Profile = { unit_system: string; country: string; experience_level: string | null; training_type: string | null; primary_goal: string | null; equipment: string[]; schedule: Record<string, unknown> };
type Consent = { type: string; version: string; granted: boolean; granted_at: string | null; revoked_at: string | null };

// The consent `type` values are the API's; the label and sentence beside each one
// are what an athlete actually needs to decide yes or no.
const CONSENTS: Array<{ type: string; label: string; copy: string }> = [
  { type: "cv_processing", label: "Body scan measurements", copy: "Work out your measurements from a photo. The photo is analysed on your own device and never uploaded." },
  { type: "analytics", label: "Help improve the app", copy: "Share which screens you use. Never your workouts, weight or photos." },
  { type: "research", label: "Training research", copy: "Let anonymised training data help improve how programs are built." },
];

// Profile values arrive as `strength_training`-style keys.
function readable(value: string | null) {
  return value ? `${value[0].toUpperCase()}${value.slice(1)}`.replaceAll("_", " ") : "Not set yet";
}

export default function SettingsPage() {
  const router = useRouter(); const [confirmDelete, setConfirmDelete] = useState(false);
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => api<{ profile: Profile }>("/me/profile") });
  const consents = useQuery({ queryKey: ["consents"], queryFn: () => api<{ items: Consent[] }>("/privacy/consents") });
  const toggleConsent = useMutation({ mutationFn: ({ type, granted }: { type: string; granted: boolean }) => api(`/privacy/consents/${type}`, { method: "PUT", body: JSON.stringify({ granted, version: "1.0" }) }), onSuccess: () => consents.refetch() });
  const logout = useMutation({ mutationFn: () => api("/auth/logout", { method: "POST" }), onSuccess: () => router.replace("/login") });
  const deletion = useMutation({ mutationFn: () => api("/account", { method: "DELETE" }), onSuccess: () => router.replace("/") });
  const downloadExport = async () => { const data = await api<Record<string, unknown>>("/account/export"); const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `athleteos-export-${new Date().toISOString().slice(0,10)}.json`; anchor.click(); URL.revokeObjectURL(url); };
  if (profile.isLoading || consents.isLoading) return <LoadingState label="Loading your controls…" />; if (profile.isError || consents.isError || !profile.data || !consents.data) return <ErrorState message={profile.error?.message ?? consents.error?.message} />;
  const getConsent = (type: string) => consents.data.items.find((item) => item.type === type)?.granted ?? false;
  return <><header className="page-head"><div><span className="eyebrow">Your account</span><h1>Settings</h1><p>Your training setup, what AthleteOS is allowed to use, and how the app looks.</p></div></header><div className="settings-grid"><div className="dashboard-stack"><Card className="settings-section"><span className="eyebrow"><UserRound size={13} style={{ display: "inline" }} /> Your training setup</span><div className="settings-list"><div className="settings-row"><div><strong>How you train</strong><small>{readable(profile.data.profile.training_type)}</small></div><Button variant="ghost" onClick={() => router.push("/onboarding")}>Change <ExternalLink size={14} /></Button></div><div className="settings-row"><div><strong>What you&apos;re working towards</strong><small>{readable(profile.data.profile.primary_goal)}</small></div></div><div className="settings-row"><div><strong>Experience</strong><small>{readable(profile.data.profile.experience_level)}</small></div></div><div className="settings-row"><div><strong>Units</strong><small>{profile.data.profile.unit_system === "metric" ? "Kilograms and centimetres" : "Pounds and inches"}</small></div></div></div></Card>
      <Card className="settings-section"><span className="eyebrow"><ShieldCheck size={13} style={{ display: "inline" }} /> What AthleteOS may use</span><div className="settings-list">{CONSENTS.map(({ type, label, copy }) => { const granted = getConsent(type); return <div className="settings-row" key={type}><div><strong>{label}</strong><small>{copy}</small></div><button className={`toggle ${granted ? "on" : ""}`} aria-label={`${granted ? "Turn off" : "Turn on"} ${label}`} aria-pressed={granted} onClick={() => toggleConsent.mutate({ type, granted: !granted })} /></div>; })}</div><p className="tiny" style={{ marginTop: 14 }}>You can change any of these at any time. Everything here is off unless you turn it on.</p></Card></div>
      <aside className="dashboard-stack"><Card className="settings-section"><span className="eyebrow"><Palette size={13} style={{ display: "inline" }} /> Appearance</span><div className="settings-list"><div className="settings-row"><div><strong>Theme</strong><small>Dark is easier in the gym; light is easier in daylight.</small></div><div className="settings-row-control"><ThemeToggle /></div></div></div></Card>
        <Card className="settings-section"><span className="eyebrow"><LockKeyhole size={13} style={{ display: "inline" }} /> Account</span><div className="settings-list"><div className="settings-row"><div><strong>Download your data</strong><small>Everything AthleteOS holds about you, as one file</small></div><button className="icon-button" aria-label="Download your data" onClick={downloadExport}><Download size={16} /></button></div><div className="settings-row"><div><strong>Sign out</strong><small>Signs you out on this device and everywhere else</small></div><button className="icon-button" aria-label="Sign out" onClick={() => logout.mutate()}><LogOut size={16} /></button></div></div></Card><Card className="settings-section"><span className="eyebrow"><ScanLine size={13} style={{ display: "inline" }} /> Body scan photos</span><p className="tiny" style={{ marginTop: 13 }}>Your photos never leave your phone or laptop. AthleteOS only keeps the measurements worked out from them, and you can delete those from Body Scan.</p></Card><Card className="settings-section settings-danger"><span className="eyebrow" style={{ color: "var(--danger)" }}>Delete your account</span>{confirmDelete ? <><p className="tiny" style={{ marginTop: 12 }}>This signs you out and starts deleting your account, your workouts and your history. It cannot be undone.</p><Button variant="danger" className="button-wide" disabled={deletion.isPending} onClick={() => deletion.mutate()}><Trash2 size={15} /> {deletion.isPending ? "Deleting…" : "Yes, delete my account"}</Button></> : <Button variant="danger" className="button-wide" style={{ marginTop: 15 }} onClick={() => setConfirmDelete(true)}>Delete my account</Button>}</Card></aside></div></>;
}

