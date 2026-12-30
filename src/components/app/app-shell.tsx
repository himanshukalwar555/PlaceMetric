import { configuredChain } from "@/lib/ai/service";
import { SidebarContent } from "./sidebar";
import { Topbar } from "./topbar";

/** The frame around every signed-in page. */
export function AppShell({ user, children }: { user: { name: string; email: string; role: "user" | "admin" }; children: React.ReactNode }) {
  return (
    <div className="lg:grid lg:grid-cols-[256px_1fr]">
      <aside className="no-print sticky top-0 hidden h-dvh overflow-y-auto lg:block">
        <SidebarContent />
      </aside>
      <div className="min-w-0">
        <Topbar name={user.name} email={user.email} aiMode={configuredChain} admin={user.role === "admin"} />
        <main id="main" className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-10">
          {children}
        </main>
      </div>
    </div>
  );
}
