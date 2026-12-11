import Link from "next/link";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/ui/primitives";

export function NeedResume({ what }: { what: string }) {
  return (
    <Panel>
      <EmptyState
        icon={<FileText />}
        title="Upload your resume first"
        body={`${what} is built from the skills and experience on your resume. It takes about a minute.`}
        action={<Button asChild><Link href="/resume">Go to Resume Analyzer</Link></Button>}
      />
    </Panel>
  );
}
