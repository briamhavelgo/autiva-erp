"use client";

import { useState, type ReactNode } from "react";
import { Menu } from "lucide-react";
import {
  Button,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from "@autiva/ui/components";
import { AdminNav } from "./admin-nav";

export function AdminMobileNav({ userMenu }: { userMenu: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b bg-background/95 px-4 backdrop-blur md:hidden">
      <div className="flex min-w-0 items-center gap-2">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="sm" className="h-9 w-9 p-0" aria-label="Abrir navegación">
              <Menu className="h-5 w-5" aria-hidden="true" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[280px] max-w-[85vw] p-0">
            <SheetHeader className="border-b px-4 py-3 text-left">
              <SheetTitle>Autiva · Admin</SheetTitle>
            </SheetHeader>
            <AdminNav onNavigate={() => setOpen(false)} />
          </SheetContent>
        </Sheet>
        <span className="truncate text-sm font-semibold">Autiva · Admin</span>
      </div>
      <div className="shrink-0">{userMenu}</div>
    </header>
  );
}
