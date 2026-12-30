"use client";
import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Gauge, LogOut, Menu as MenuIcon, Moon, Settings, Sun, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/auth-client";
import { SidebarContent } from "./sidebar";

export function Topbar({ name, email, aiMode, admin }: { name: string; email: string; aiMode: string; admin: boolean }) {
  const [open, setOpen] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();
  const router = useRouter();
  const initials = name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

  async function signOut() {
    await authClient.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-paper/85 px-4 backdrop-blur sm:px-6">
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger asChild>
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation">
            <MenuIcon />
          </Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
          <Dialog.Content className="fixed inset-y-0 left-0 z-50 w-72 shadow-xl" aria-describedby={undefined}>
            <Dialog.Title className="sr-only">Navigation</Dialog.Title>
            <Dialog.Close className="absolute top-4 right-3 z-10 rounded p-1 text-white/70 hover:text-white" aria-label="Close navigation">
              <X className="size-5" />
            </Dialog.Close>
            <SidebarContent onNavigate={() => setOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <div className="flex-1" />
      {aiMode === "offline" && (
        <span className="hidden rounded-full border border-line px-2.5 py-1 text-xs text-muted sm:inline" title="AI providers are off; results come from the built-in analysis engine">
          Offline analysis mode
        </span>
      )}
      <Button variant="ghost" size="icon" aria-label="Toggle dark mode" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
        <Sun className="hidden dark:block" />
        <Moon className="dark:hidden" />
      </Button>
      <Menu.Root>
        <Menu.Trigger className="grid size-9 place-items-center rounded-full bg-brand text-sm font-semibold text-brand-ink" aria-label="Account menu">
          {initials}
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content align="end" sideOffset={8} className="z-50 min-w-56 rounded-lg border border-line bg-surface p-1 text-sm shadow-lg">
            <div className="px-3 py-2">
              <div className="font-medium">{name}</div>
              <div className="truncate text-xs text-muted">{email}</div>
            </div>
            <Menu.Separator className="my-1 h-px bg-line" />
            {admin && (
              <Menu.Item asChild>
                <Link href="/admin" className="flex cursor-pointer items-center gap-2 rounded px-3 py-2 outline-none data-[highlighted]:bg-sunken">
                  <Gauge className="size-4" /> Admin
                </Link>
              </Menu.Item>
            )}
            <Menu.Item asChild>
              <Link href="/settings" className="flex cursor-pointer items-center gap-2 rounded px-3 py-2 outline-none data-[highlighted]:bg-sunken">
                <Settings className="size-4" /> Settings
              </Link>
            </Menu.Item>
            <Menu.Item onSelect={signOut} className="flex cursor-pointer items-center gap-2 rounded px-3 py-2 outline-none data-[highlighted]:bg-sunken">
              <LogOut className="size-4" /> Sign out
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
    </header>
  );
}
