"use client";
import { useEffect, useState } from "react";

export default function Dashboard() {
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    fetch("/api/projects").then((r) => r.json()).then(setProjects);
  }, []);
  return <ul>{projects.map((p) => <li key={p.id}>{p.name}</li>)}</ul>;
}
