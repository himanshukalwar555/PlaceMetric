"use client";
import { FileUp, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export function ResumeUpload({ hasExisting }: { hasExisting: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<"file" | "text">("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [drag, setDrag] = useState(false);
  const [loading, setLoading] = useState(false);

  function pick(f: File | undefined) {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return toast.error("That file is over 5 MB. Export a smaller PDF.");
    setFile(f);
  }

  async function submit() {
    const fd = new FormData();
    if (tab === "file") {
      if (!file) return toast.error("Choose a PDF or .txt file first.");
      fd.set("file", file);
    } else {
      if (text.trim().split(/\s+/).length < 40) return toast.error("Paste your full resume — at least 40 words.");
      fd.set("text", text);
    }
    setLoading(true);
    try {
      const res = await fetch("/api/resume", { method: "POST", body: fd });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Analysis failed. Try again.");
      }
      toast.success("Resume analysed");
      setFile(null);
      setText("");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Analysis failed. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-5">
      <div role="tablist" aria-label="Resume input" className="mb-4 inline-flex rounded-md border border-line bg-sunken p-0.5 text-sm">
        {(["file", "text"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn("rounded px-3 py-1.5", tab === t ? "bg-surface font-medium shadow-sm" : "text-muted")}>
            {t === "file" ? "Upload file" : "Paste text"}
          </button>
        ))}
      </div>
      {tab === "file" ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
          className={cn("flex w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors", drag ? "border-brand bg-brand/5" : "border-line hover:border-muted")}
        >
          {file ? <FileUp className="size-6 text-brand" aria-hidden /> : <Upload className="size-6 text-muted" aria-hidden />}
          <span className="font-medium">{file ? file.name : "Drop your resume here, or browse"}</span>
          <span className="text-sm text-muted">{file ? `${(file.size / 1024).toFixed(0)} KB — ready to analyse` : "PDF or .txt, up to 5 MB"}</span>
        </button>
      ) : (
        <Textarea aria-label="Resume text" value={text} onChange={(e) => setText(e.target.value)} className="min-h-56" placeholder="Paste the full text of your resume…" />
      )}
      <input ref={input} type="file" accept=".pdf,.txt,.md,application/pdf,text/plain" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
      <div className="mt-4 flex items-center justify-between gap-4">
        <p className="text-xs text-muted">Your resume is stored privately and only used for your reports.</p>
        <Button onClick={submit} loading={loading}>
          {loading ? "Analysing…" : hasExisting ? "Analyse new version" : "Analyse resume"}
        </Button>
      </div>
    </div>
  );
}
