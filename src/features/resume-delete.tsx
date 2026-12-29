"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client";
import { toastError } from "./toast-error";

export function DeleteResume() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function remove() {
    setDeleting(true);
    try {
      await api("/api/resume", { method: "DELETE" });
      setOpen(false);
      toast.success("Resume deleted");
      router.refresh();
    } catch (e) {
      toastError(e, "Couldn't delete your resume. Try again.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !deleting && setOpen(next)}>
      <Dialog.Trigger asChild>
        <Button variant="secondary" size="sm"><Trash2 aria-hidden /> Delete resume</Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content role="alertdialog" className="fixed top-1/2 left-1/2 z-50 max-h-[90vh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[var(--radius-panel)] border border-line bg-surface p-6 shadow-xl">
          <Dialog.Title className="text-lg font-semibold">Delete your resume?</Dialog.Title>
          <Dialog.Description asChild>
            <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted">
              <p>This deletes every version you uploaded, with all resume scores and feedback and the data used for Best match. It can&apos;t be undone.</p>
              <p>Learning paths and job matches made from your resume stay, and can be deleted with your account. The same goes for your skill analyses, career insights, interviews and tracked jobs.</p>
            </div>
          </Dialog.Description>
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <Dialog.Close asChild><Button variant="secondary" disabled={deleting}>Cancel</Button></Dialog.Close>
            <Button variant="danger" loading={deleting} onClick={remove}>Delete resume</Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
