import { useMemo, useState } from "react";
import {
  Calendar,
  Copy,
  Eraser,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { formatDateFr, todayIso } from "@/lib/board/persist";
import { useBoard } from "@/lib/board/store";
import type { LibraryFolder, SessionMeta } from "@/lib/board/types";

export function LibraryModal() {
  const open = useBoard((s) => s.libraryOpen);
  const folders = useBoard((s) => s.folders);
  const sessions = useBoard((s) => s.sessions);
  const currentSessionId = useBoard((s) => s.currentSessionId);

  const [selectedFolder, setSelectedFolder] = useState<string | "all" | null>("all");
  const [query, setQuery] = useState("");
  const [newFolderName, setNewFolderName] = useState("");
  const [addingFolder, setAddingFolder] = useState(false);
  const [newSessionTitle, setNewSessionTitle] = useState("");
  const [newSessionDate, setNewSessionDate] = useState(todayIso());
  const [addingSession, setAddingSession] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [dupTarget, setDupTarget] = useState<{ session: SessionMeta; clearInk: boolean } | null>(null);
  const [dupFolderId, setDupFolderId] = useState<string | null>(null);
  const [dupTitle, setDupTitle] = useState("");

  // Build full path label for every folder (e.g. "5e / 501 / Ch. 5")
  const folderPath = useMemo(() => {
    const byId = new Map(folders.map((f) => [f.id, f]));
    const cache = new Map<string, string>();
    const compute = (id: string): string => {
      if (cache.has(id)) return cache.get(id)!;
      const f = byId.get(id);
      if (!f) return "";
      const p = f.parentId ? `${compute(f.parentId)} / ${f.name}` : f.name;
      cache.set(id, p);
      return p;
    };
    for (const f of folders) compute(f.id);
    return cache;
  }, [folders]);

  // All descendant folder ids of a folder (so clicking "5e" shows all 501 & 502 courses too!)
  const descendantsOf = useMemo(() => {
    const map = new Map<string, Set<string>>();
    const collect = (id: string): Set<string> => {
      if (map.has(id)) return map.get(id)!;
      const set = new Set<string>([id]);
      for (const f of folders) {
        if (f.parentId === id) {
          for (const sub of collect(f.id)) set.add(sub);
        }
      }
      map.set(id, set);
      return set;
    };
    for (const f of folders) collect(f.id);
    return map;
  }, [folders]);

  const filteredSessions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions
      .filter((s) => {
        if (selectedFolder === null) {
          if (s.folderId !== null) return false;
        } else if (selectedFolder !== "all") {
          const allowed = descendantsOf.get(selectedFolder);
          if (!s.folderId || !allowed?.has(s.folderId)) return false;
        }
        if (!q) return true;
        const path = s.folderId ? (folderPath.get(s.folderId) ?? "").toLowerCase() : "";
        return (
          s.title.toLowerCase().includes(q) ||
          formatDateFr(s.date).includes(q) ||
          s.date.includes(q) ||
          path.includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);
  }, [sessions, selectedFolder, query, descendantsOf, folderPath]);

  if (!open) return null;

  const targetFolderForCreate = selectedFolder === "all" ? null : selectedFolder;

  const handleCreateFolder = () => {
    const name = newFolderName.trim();
    if (!name) return;
    const id = useBoard.getState().createFolder(name, targetFolderForCreate);
    setNewFolderName("");
    setAddingFolder(false);
    if (id) setSelectedFolder(id);
  };

  const handleCreateSession = async () => {
    await useBoard.getState().createSession({
      title: newSessionTitle.trim() || `Séance du ${formatDateFr(newSessionDate)}`,
      folderId: targetFolderForCreate,
      date: newSessionDate,
    });
    setNewSessionTitle("");
    setAddingSession(false);
  };

  const renderFolderTree = (parentId: string | null, depth = 0) => {
    const children = folders
      .filter((f) => f.parentId === parentId)
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    return children.map((f) => {
      const isSelected = selectedFolder === f.id;
      const allowed = descendantsOf.get(f.id);
      const count = sessions.filter((s) => s.folderId && allowed?.has(s.folderId)).length;
      return (
        <div key={f.id}>
          <div
            className={`group flex h-9 items-center gap-1 rounded-sm pr-1 text-sm transition-colors ${
              isSelected ? "bg-accent text-on-accent" : "hover:bg-paper-deep"
            }`}
            style={{ paddingLeft: `${8 + depth * 14}px` }}
          >
            <button
              type="button"
              onClick={() => setSelectedFolder(f.id)}
              className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
            >
              {isSelected ? <FolderOpen size={15} className="shrink-0" /> : <Folder size={15} className="shrink-0 text-accent" />}
              <span className="truncate font-medium">{f.name}</span>
              <span className={`ml-auto text-[11px] ${isSelected ? "text-on-accent/80" : "text-muted"}`}>{count}</span>
            </button>
            <button
              type="button"
              title="Renommer le dossier"
              onClick={() => {
                const next = window.prompt("Nouveau nom du dossier :", f.name);
                if (next) useBoard.getState().renameFolder(f.id, next);
              }}
              className={`hidden h-6 w-6 items-center justify-center rounded-xs group-hover:inline-flex ${
                isSelected ? "hover:bg-accent-deep" : "text-muted hover:text-ink"
              }`}
            >
              <Pencil size={12} />
            </button>
            <button
              type="button"
              title="Supprimer le dossier (les cours sont conservés)"
              onClick={() => {
                useBoard.getState().deleteFolder(f.id);
                if (selectedFolder === f.id) setSelectedFolder("all");
              }}
              className={`hidden h-6 w-6 items-center justify-center rounded-xs group-hover:inline-flex ${
                isSelected ? "hover:bg-accent-deep" : "text-muted hover:text-ink"
              }`}
            >
              <Trash2 size={12} />
            </button>
          </div>
          {renderFolderTree(f.id, depth + 1)}
        </div>
      );
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-rail/55 p-3 backdrop-blur-xs"
      onClick={() => useBoard.getState().setLibraryOpen(false)}
    >
      <div
        className="flex h-[min(86dvh,680px)] w-full max-w-4xl flex-col overflow-hidden rounded-md border border-line bg-paper text-ink shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Classeur de cours"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <p className="font-display text-xl leading-none">Mes cours & séances</p>
            <p className="mt-1 text-xs text-muted">
              Tout est enregistré automatiquement dans ce navigateur (classe → chapitre → date).
            </p>
          </div>
          <button
            type="button"
            onClick={() => useBoard.getState().setLibraryOpen(false)}
            aria-label="Fermer le classeur"
            className="inline-flex h-9 w-9 items-center justify-center rounded-sm text-ink-soft hover:bg-paper-deep"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Left: Nested Folder Tree */}
          <aside className="flex w-full shrink-0 flex-col border-b border-line bg-paper-deep/35 p-3 md:w-68 md:border-r md:border-b-0">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wide text-muted uppercase">Dossiers</span>
              <button
                type="button"
                onClick={() => setAddingFolder((v) => !v)}
                className="inline-flex h-7 items-center gap-1 rounded-sm bg-rail px-2 text-xs font-medium text-chalk hover:bg-rail-soft"
              >
                <FolderPlus size={13} /> Nouveau
              </button>
            </div>

            {addingFolder && (
              <form
                className="mb-2 flex gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCreateFolder();
                }}
              >
                <input
                  autoFocus
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder={targetFolderForCreate ? "Sous-dossier (ex : 501, Ch. 5)" : "Dossier (ex : 5e)"}
                  className="h-8 min-w-0 flex-1 rounded-sm border border-accent bg-paper px-2 text-xs text-ink outline-none"
                />
                <button type="submit" className="h-8 rounded-sm bg-accent px-2.5 text-xs font-medium text-on-accent">
                  OK
                </button>
              </form>
            )}

            <div className="flex-1 space-y-0.5 overflow-y-auto">
              <button
                type="button"
                onClick={() => setSelectedFolder("all")}
                className={`flex h-9 w-full items-center gap-2 rounded-sm px-2 text-left text-sm ${
                  selectedFolder === "all" ? "bg-accent font-medium text-on-accent" : "hover:bg-paper-deep"
                }`}
              >
                <FolderOpen size={15} />
                <span className="flex-1">Tous les cours</span>
                <span className={`text-[11px] ${selectedFolder === "all" ? "text-on-accent/80" : "text-muted"}`}>
                  {sessions.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedFolder(null)}
                className={`flex h-9 w-full items-center gap-2 rounded-sm px-2 text-left text-sm ${
                  selectedFolder === null ? "bg-accent font-medium text-on-accent" : "hover:bg-paper-deep"
                }`}
              >
                <FileText size={15} />
                <span className="flex-1">Non classés</span>
                <span className={`text-[11px] ${selectedFolder === null ? "text-on-accent/80" : "text-muted"}`}>
                  {sessions.filter((s) => s.folderId === null).length}
                </span>
              </button>

              {folders.length > 0 && <div className="my-1.5 border-t border-line" />}
              {renderFolderTree(null, 0)}

              {folders.length === 0 && (
                <button
                  type="button"
                  onClick={() => useBoard.getState().createExampleFolders()}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-sm border border-dashed border-line px-2 py-2 text-xs text-ink-soft hover:bg-paper-deep"
                >
                  <Sparkles size={13} className="text-accent" />
                  Créer l’exemple 5e → 501 / 502
                </button>
              )}
            </div>
          </aside>

          {/* Right: Sessions List */}
          <div className="flex min-h-0 flex-1 flex-col p-3">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="relative min-w-44 flex-1">
                <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Rechercher une séance, un chapitre, une date…"
                  className="h-9 w-full rounded-sm border border-line bg-paper pr-3 pl-8 text-sm text-ink outline-none focus:border-accent"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setNewSessionDate(todayIso());
                  setAddingSession((v) => !v);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-sm bg-accent px-3 text-xs font-medium text-on-accent hover:bg-accent-deep"
              >
                <Plus size={15} /> Nouvelle séance
              </button>
            </div>

            {addingSession && (
              <form
                className="mb-3 flex flex-wrap items-end gap-2 rounded-sm border border-accent/60 bg-paper-deep/40 p-2.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleCreateSession();
                }}
              >
                <label className="flex min-w-40 flex-1 flex-col gap-0.5 text-xs text-muted">
                  Nom de la séance
                  <input
                    autoFocus
                    value={newSessionTitle}
                    onChange={(e) => setNewSessionTitle(e.target.value)}
                    placeholder="Ex : S1 — Activité angles"
                    className="h-8 rounded-sm border border-line bg-paper px-2 text-sm text-ink"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-xs text-muted">
                  Date
                  <input
                    type="date"
                    value={newSessionDate}
                    onChange={(e) => setNewSessionDate(e.target.value)}
                    className="h-8 rounded-sm border border-line bg-paper px-2 text-sm text-ink"
                  />
                </label>
                <button type="submit" className="h-8 rounded-sm bg-accent px-3 text-xs font-medium text-on-accent">
                  Créer et ouvrir
                </button>
              </form>
            )}

            {/* Duplicate-for-another-class mini dialog */}
            {dupTarget && (
              <div className="mb-3 rounded-sm border border-accent bg-paper-deep/50 p-3 text-xs">
                <p className="font-semibold text-ink">
                  {dupTarget.clearInk
                    ? `Dupliquer « ${dupTarget.session.title} » sans l’encre (prêt pour une autre classe)`
                    : `Dupliquer « ${dupTarget.session.title} »`}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    value={dupTitle}
                    onChange={(e) => setDupTitle(e.target.value)}
                    className="h-8 min-w-40 flex-1 rounded-sm border border-line bg-paper px-2 text-sm text-ink"
                    placeholder="Nom de la copie"
                  />
                  <select
                    value={dupFolderId ?? ""}
                    onChange={(e) => setDupFolderId(e.target.value || null)}
                    className="h-8 rounded-sm border border-line bg-paper px-2 text-xs text-ink"
                  >
                    <option value="">Non classé</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {folderPath.get(f.id)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      await useBoard.getState().duplicateSession(dupTarget.session.id, {
                        targetFolderId: dupFolderId,
                        title: dupTitle,
                        clearInk: dupTarget.clearInk,
                      });
                      setDupTarget(null);
                    }}
                    className="h-8 rounded-sm bg-accent px-3 font-medium text-on-accent"
                  >
                    Valider
                  </button>
                  <button
                    type="button"
                    onClick={() => setDupTarget(null)}
                    className="h-8 rounded-sm border border-line px-2 text-ink-soft"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}

            <div className="flex-1 space-y-1.5 overflow-y-auto">
              {filteredSessions.length === 0 && (
                <div className="flex h-40 flex-col items-center justify-center text-center text-sm text-muted">
                  <p>Aucune séance dans ce dossier.</p>
                  <p className="mt-1 text-xs">Clique sur « Nouvelle séance » ou classe une séance existante ici.</p>
                </div>
              )}

              {filteredSessions.map((s) => {
                const isCurrent = s.id === currentSessionId;
                const isEditing = editingSessionId === s.id;
                const pathLabel = s.folderId ? folderPath.get(s.folderId) : "Non classé";

                return (
                  <div
                    key={s.id}
                    className={`rounded-sm border p-2.5 transition-colors ${
                      isCurrent ? "border-accent bg-paper-deep/55" : "border-line bg-paper hover:bg-paper-deep/30"
                    }`}
                  >
                    {isEditing ? (
                      <SessionEditRow
                        session={s}
                        folders={folders}
                        folderPath={folderPath}
                        onDone={() => setEditingSessionId(null)}
                      />
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void useBoard.getState().openSession(s.id)}
                          className="min-w-44 flex-1 text-left"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-ink">{s.title}</span>
                            {isCurrent && (
                              <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-on-accent">
                                Ouverte
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                            <span className="inline-flex items-center gap-1">
                              <Calendar size={12} /> {formatDateFr(s.date)}
                            </span>
                            <span>·</span>
                            <span>
                              {s.pageCount} feuille{s.pageCount > 1 ? "s" : ""}
                            </span>
                            <span>·</span>
                            <span className="truncate text-ink-soft">{pathLabel}</span>
                          </div>
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            title="Renommer, changer la date ou classer dans un dossier"
                            onClick={() => setEditingSessionId(s.id)}
                            className="inline-flex h-8 items-center gap-1 rounded-sm border border-line px-2 text-xs text-ink-soft hover:bg-paper-deep hover:text-ink"
                          >
                            <Pencil size={13} /> Classer
                          </button>
                          <button
                            type="button"
                            title="Dupliquer sans l’encre (idéal pour passer de 501 à 502 !)"
                            onClick={() => {
                              setDupTarget({ session: s, clearInk: true });
                              setDupFolderId(s.folderId);
                              setDupTitle(s.title);
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-sm border border-line px-2 text-xs text-ink-soft hover:bg-paper-deep hover:text-ink"
                          >
                            <Eraser size={13} /> Vierge
                          </button>
                          <button
                            type="button"
                            title="Dupliquer avec l’encre"
                            onClick={() => {
                              setDupTarget({ session: s, clearInk: false });
                              setDupFolderId(s.folderId);
                              setDupTitle(`${s.title} (copie)`);
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-line text-ink-soft hover:bg-paper-deep hover:text-ink"
                          >
                            <Copy size={13} />
                          </button>
                          <button
                            type="button"
                            title="Supprimer cette séance"
                            onClick={() => {
                              if (window.confirm(`Supprimer « ${s.title} » ?`)) {
                                void useBoard.getState().deleteSession(s.id);
                              }
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-muted hover:bg-paper-deep hover:text-accent"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SessionEditRow({
  session,
  folders,
  folderPath,
  onDone,
}: {
  session: SessionMeta;
  folders: LibraryFolder[];
  folderPath: Map<string, string>;
  onDone: () => void;
}) {
  const [title, setTitle] = useState(session.title);
  const [date, setDate] = useState(session.date);
  const [folderId, setFolderId] = useState<string | null>(session.folderId);

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        useBoard.getState().updateSessionMeta(session.id, {
          title: title.trim() || session.title,
          date,
          folderId,
        });
        onDone();
      }}
    >
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="h-8 min-w-40 flex-1 rounded-sm border border-accent bg-paper px-2 text-sm text-ink"
      />
      <input
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        className="h-8 rounded-sm border border-line bg-paper px-2 text-xs text-ink"
      />
      <select
        value={folderId ?? ""}
        onChange={(e) => setFolderId(e.target.value || null)}
        className="h-8 rounded-sm border border-line bg-paper px-2 text-xs text-ink"
      >
        <option value="">Non classé</option>
        {folders.map((f) => (
          <option key={f.id} value={f.id}>
            {folderPath.get(f.id)}
          </option>
        ))}
      </select>
      <button type="submit" className="h-8 rounded-sm bg-accent px-3 text-xs font-medium text-on-accent">
        OK
      </button>
      <button type="button" onClick={onDone} className="h-8 rounded-sm border border-line px-2 text-xs text-ink-soft">
        Annuler
      </button>
    </form>
  );
}
