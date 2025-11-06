import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

type UploadStatus = "idle" | "uploading" | "done" | "error";
type UploadItem = {
  id: string;
  file: File;
  progress: number; // 0-100
  status: UploadStatus;
  error?: string;
};

export default function App() {
  const [status, setStatus] = useState<UploadStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const xhrsRef = useRef<Map<string, XMLHttpRequest>>(new Map());

  const generateUploadUrl = useMutation(api.files.generateUploadUrl);
  const saveAfterUpload = useMutation(api.files.saveAfterUpload);
  const files = useQuery(api.files.listFiles) || [];
  const deleteOne = useMutation(api.files.deleteFile);
  const deleteMany = useMutation(api.files.deleteMany);

  const [selected, setSelected] = useState<Set<any>>(new Set());
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const sortedFiles = useMemo(() => {
    return [...files].sort((a: any, b: any) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  }, [files]);
  const totalPages = Math.max(1, Math.ceil(sortedFiles.length / pageSize));
  const pageFiles = useMemo(() => {
    const start = (page - 1) * pageSize;
    return sortedFiles.slice(start, start + pageSize);
  }, [sortedFiles, page]);
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const allPageSelected = pageFiles.length > 0 && pageFiles.every((f: any) => selected.has(f._id));
  const somePageSelected = pageFiles.some((f: any) => selected.has(f._id));
  const [highlightIds, setHighlightIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = !allPageSelected && somePageSelected;
    }
  }, [allPageSelected, somePageSelected, pageFiles]);

  function updateUpload(id: string, partial: Partial<UploadItem>) {
    setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, ...partial } : u)));
  }

  async function handleUpload(file: File) {
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setMessage("Please select a PDF file.");
      return;
    }
    const id = (crypto as any)?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    setUploads((prev) => [
      ...prev,
      { id, file, progress: 0, status: "uploading" },
    ]);

    try {
      const url: string = await generateUploadUrl({});
      const { storageId } = await new Promise<{ storageId: string }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhrsRef.current.set(id, xhr);
        xhr.open("POST", url);
        xhr.setRequestHeader("Content-Type", file.type || "application/pdf");
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) updateUpload(id, { progress: Math.round((e.loaded / e.total) * 100) });
        };
        xhr.onerror = () => {
          xhrsRef.current.delete(id);
          reject(new Error("Network error during upload."));
        };
        xhr.onabort = () => {
          xhrsRef.current.delete(id);
          reject(new Error("Upload canceled."));
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const json = JSON.parse(xhr.responseText);
              xhrsRef.current.delete(id);
              resolve(json);
            } catch (e) {
              xhrsRef.current.delete(id);
              reject(new Error("Invalid response from server."));
            }
          } else {
            xhrsRef.current.delete(id);
            reject(new Error(`Upload failed: ${xhr.status} ${xhr.statusText}`));
          }
        };
        xhr.send(file);
      });

      const insertedId = await saveAfterUpload({ storageId, name: file.name, size: file.size, type: file.type || "application/pdf" });
      updateUpload(id, { status: "done", progress: 100 });
      // Remove completed upload row after 5s and highlight the new file for 5s
      setTimeout(() => {
        setUploads((prev) => prev.filter((u) => u.id !== id));
      }, 5000);
      if (insertedId) {
        const key = String(insertedId);
        setHighlightIds((prev) => {
          const next = new Set(prev);
          next.add(key);
          return next;
        });
        setTimeout(() => {
          setHighlightIds((prev) => {
            const next = new Set(prev);
            next.delete(key);
            return next;
          });
        }, 5000);
      }
    } catch (err: any) {
      updateUpload(id, { status: "error", error: err?.message || "An error occurred." });
      setStatus("error");
      setMessage(err?.message || "An error occurred.");
    }
  }

  function cancelUpload(id: string) {
    const xhr = xhrsRef.current.get(id);
    if (xhr) {
      try {
        xhr.abort();
      } catch {}
      xhrsRef.current.delete(id);
    }
    updateUpload(id, { status: "error", error: "Canceled by user." });
  }

  async function pickFiles(list: FileList | File[] | undefined) {
    if (!list) return;
    const arr = Array.from(list).filter(
      (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
    );
    if (arr.length === 0) {
      setMessage("Please select a PDF file.");
      return;
    }
    setMessage(null);
    // Upload concurrently
    arr.forEach((f) => {
      void handleUpload(f);
    });
  }

  function onDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    const files = e.dataTransfer.files;
    void pickFiles(files);
  }

  function toggleSelect(id: string, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function handleDelete(id: string) {
    try {
      const ok = window.confirm("Delete this file?");
      if (!ok) return;
      await deleteOne({ id } as any);
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    } catch (e: any) {
      setMessage(`Delete failed: ${e?.message || "Unknown error"}`);
      setStatus("error");
    }
  }

  async function handleBulkDelete() {
    if (selected.size === 0) return;
    try {
      const ok = window.confirm(`Are you sure you want to delete ${selected.size} selected file(s)?`);
      if (!ok) return;
      await deleteMany({ ids: Array.from(selected) } as any);
      setSelected(new Set());
    } catch (e: any) {
      setMessage(`Bulk delete failed: ${e?.message || "Unknown error"}`);
      setStatus("error");
    }
  }

  function toggleSelectAllPage(checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const f of pageFiles as any[]) {
        if (checked) next.add(f._id);
        else next.delete(f._id);
      }
      return next;
    });
  }

  return (
    <div className="min-h-screen grid place-items-center p-4">
      <Card className="w-full max-w-xl">
        <CardHeader>
          <CardTitle>Upload PDF</CardTitle>
          <CardDescription>Select a PDF and upload to Convex Storage</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label>Choose or drag & drop PDF file(s)</Label>
              <div
                role="button"
                tabIndex={0}
                onClick={() => inputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragActive(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragActive(false);
                }}
                onDrop={onDrop}
                className={
                  "flex flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-8 text-center cursor-pointer transition " +
                  (isDragActive ? "bg-accent border-primary" : "hover:bg-accent")
                }
              >
                <div className="text-sm text-muted-foreground">
                  Drag & drop PDF file(s) here or click to choose
                </div>
                <div className="text-xs text-muted-foreground">PDF files only</div>
                <Input
                  ref={inputRef}
                  id="file"
                  type="file"
                  multiple
                  accept="application/pdf"
                  className="hidden"
                  onChange={(e) => void pickFiles(e.target.files || undefined)}
                />
              </div>

              {uploads.length > 0 && (
                <div className="grid gap-2">
                  {uploads.map((u) => (
                    <div key={u.id} className="rounded-md border p-3">
                      <div className="flex items-center justify-between mb-2">
                        <span className="truncate mr-2" title={u.file.name}>{u.file.name}</span>
                        <span className="text-xs text-muted-foreground">{Math.round(u.file.size / 1024)} KB</span>
                      </div>
                      <div className="grid gap-1">
                        {u.status === "uploading" ? (
                          <div className="flex items-center gap-3">
                            <span className="text-xs text-muted-foreground w-16 capitalize">{u.status}</span>
                            <div className="flex-1"><Progress value={u.progress} /></div>
                            <div className="text-xs text-muted-foreground w-10 text-right">{u.progress}%</div>
                            <Button variant="destructive" onClick={() => cancelUpload(u.id)}>
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-3">
                            <span className="text-xs text-muted-foreground capitalize">
                              {u.status === "done" ? "Completed" : "Error"}
                            </span>
                            {u.status === "error" && (
                              <span className="text-xs text-red-600">{u.error}</span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {message && (
              <p className={"text-sm " + (status === "error" ? "text-red-600" : "text-green-600")}>{message}</p>
            )}
          </div>
        </CardContent>
        <CardFooter className="gap-2">
          <Button onClick={() => inputRef.current?.click()}>
            Choose files
          </Button>
          <Button variant="outline" onClick={() => setUploads([])}>
            Clear uploads
          </Button>
        </CardFooter>
      </Card>

      <div className="mt-10 w-full max-w-3xl">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-semibold">Uploaded Files</h2>
            <div>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  className="h-4 w-4"
                  checked={allPageSelected}
                  onChange={(e) => toggleSelectAllPage(e.target.checked)}
                  disabled={pageFiles.length === 0}
                />
                Select all (this page)
              </label>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="destructive"
              onClick={handleBulkDelete}
              disabled={selected.size === 0}
              title={selected.size === 0 ? "Select files to delete" : `Delete ${selected.size} file(s)`}
            >
              Delete selected
            </Button>
          </div>
        </div>
        <div className="grid gap-2">
          {files.length === 0 && <p className="text-sm text-muted-foreground">No files yet.</p>}
          {pageFiles.map((f: any) => (
            <div
              key={f._id}
              className={
                "flex items-center justify-between rounded-md border p-3 gap-3 transition-colors " +
                (highlightIds.has(f._id) ? "bg-yellow-100 dark:bg-yellow-900/40" : "")
              }
            >
              <div className="flex items-center gap-3 min-w-0">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={selected.has(f._id)}
                  onChange={(e) => toggleSelect(f._id, e.target.checked)}
                />
                <a
                  href={f.url ?? "#"}
                  target="_blank"
                  rel="noreferrer"
                  className="truncate hover:underline"
                  title={f.name}
                >
                  {f.name}
                </a>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-xs text-muted-foreground">{Math.round((f.size || 0) / 1024)} KB</span>
                <Button variant="outline" onClick={() => handleDelete(f._id)}>Delete</Button>
              </div>
            </div>
          ))}
        </div>
        {files.length > pageSize && (
          <div className="flex items-center justify-between mt-4">
            <div className="text-sm text-muted-foreground">
              Trang {page} / {totalPages}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>
                Prev
              </Button>
              <Button variant="outline" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
                Next
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
