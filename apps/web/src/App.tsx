import { useCallback, useEffect, useState, type FormEvent } from "react";
import "./app.css";

type Project = { id: string; name: string; baseUrl: string; description: string; createdAt: string; updatedAt: string };
const sections = ["Overview", "Projects", "Test runs", "Issues"] as const;
type Section = (typeof sections)[number];

export default function App() {
  const [section, setSection] = useState<Section>("Projects");
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const response = await fetch("/api/projects");
      if (!response.ok) throw new Error("Projects could not be loaded. Try again.");
      const result = await response.json() as { data: Project[] };
      setProjects(result.data);
    } catch {
      setLoadError("Projects could not be loaded. Check that the local API is running and try again.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true); setFormError(""); setNotice("");
    try {
      const response = await fetch("/api/projects", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, baseUrl, description }),
      });
      if (!response.ok) {
        const result = await response.json() as { error?: { message?: string } };
        throw new Error(result.error?.message ?? "Project could not be saved.");
      }
      setName(""); setBaseUrl(""); setDescription("");
      setNotice("Project created and saved.");
      await refresh();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Project could not be saved. Try again.");
    } finally { setSubmitting(false); }
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#projects" aria-label="BugProof home"><span className="brand-mark" aria-hidden="true">B</span><span>BugProof</span></a>
      <p className="workspace-label">WORKSPACE</p>
      <nav aria-label="Primary navigation">{sections.map((item, index) => <button className={`nav-item ${section === item ? "active" : ""}`} key={item} onClick={() => setSection(item)} aria-current={section === item ? "page" : undefined}><span className="nav-icon" aria-hidden="true">{["◫", "▣", "◷", "◇"][index]}</span>{item}</button>)}</nav>
      <div className="sidebar-note"><span className="status-dot" /><span>Local workspace</span></div>
    </aside>
    <main className="main-panel">
      <header className="topbar"><span className="breadcrumb">Workspace <span>/</span> {section}</span><span className="local-badge">LOCAL</span></header>
      <section className="content" aria-labelledby="page-title">
        <div className="eyebrow">EVIDENCE-FIRST WEBSITE QA</div>
        <h1 id="page-title">{section}</h1>
        <p className="intro">Create projects for sites you are authorized to test. Saving a project does not open its URL.</p>
        {section === "Projects" ? <div className="projects-layout">
          <section className="form-card" aria-labelledby="create-title">
            <h2 id="create-title">Create a project</h2>
            <form onSubmit={createProject}>
              <label htmlFor="project-name">Project name</label>
              <input id="project-name" name="name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={120} autoComplete="off" />
              <label htmlFor="project-url">Base URL</label>
              <input id="project-url" name="baseUrl" type="url" placeholder="https://example.com" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} required />
              <span className="field-hint">HTTP and HTTPS URLs only. Credentials in URLs are rejected.</span>
              <label htmlFor="project-description">Description <span className="optional">Optional</span></label>
              <textarea id="project-description" name="description" rows={3} maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} />
              {formError && <p className="form-message error" role="alert">{formError}</p>}
              {notice && <p className="form-message success" role="status">{notice}</p>}
              <button className="primary-button" type="submit" disabled={submitting}>{submitting ? "Saving…" : "Create project"}</button>
            </form>
          </section>
          <section className="project-list" aria-labelledby="projects-title">
            <div className="section-heading"><div><h2 id="projects-title">Your projects</h2><p>Saved in your local workspace</p></div><button className="refresh-button" onClick={() => void refresh()} disabled={loading} aria-label="Refresh projects">↻</button></div>
            {loading ? <p className="list-state" role="status">Loading projects…</p> : loadError ? <div className="list-state error" role="alert"><p>{loadError}</p><button className="secondary-button" onClick={() => void refresh()}>Try again</button></div> : projects.length === 0 ? <div className="list-state"><span className="empty-icon" aria-hidden="true">▣</span><h3>No projects yet</h3><p>Create your first project using the form.</p></div> : <ul className="project-cards">{projects.map((project) => <li className="project-card" key={project.id}><div className="project-card-top"><span className="project-icon" aria-hidden="true">▣</span><time dateTime={project.createdAt}>{new Date(project.createdAt).toLocaleDateString()}</time></div><h3>{project.name}</h3><span className="project-url">{project.baseUrl}</span>{project.description && <p>{project.description}</p>}</li>)}</ul>}
          </section>
        </div> : <div className="placeholder-panel"><span className="placeholder-symbol" aria-hidden="true">✳</span><h2>{section} are not available yet</h2><p>{section === "Test runs" ? "Run automated website checks, review results, and track testing history." : section === "Issues" ? "Review detected bugs, inspect evidence, and manage reported issues." : "Project management is available. This section will arrive in a later milestone."}</p></div>}
      </section>
      <footer className="footer"><span>BugProof</span><span>Local development workspace</span></footer>
    </main>
  </div>;
}
