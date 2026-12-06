import {
  ChartGantt,
  ChartLine,
  Command,
  Ellipsis,
  Inbox,
  ListOrdered,
  ListTodo,
  type LucideIcon,
  Palette,
  SquareKanban,
  Timer,
  TriangleAlert,
  Users,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarPin,
  useSidebar,
} from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { OVERFLOW_ITEM, useOverflowItems } from "@/hooks/use-overflow-items";
import { PALETTES, paletteOf, readPalette, savePalette } from "./palette-preference.ts";

export interface ViewLink {
  view: string;
  label: string;
  href: string;
  current: boolean;
  go: () => void;
}

const ICONS: Readonly<Record<string, LucideIcon>> = {
  board: SquareKanban,
  backlog: ListTodo,
  roadmap: ChartGantt,
  analytics: ChartLine,
  sessions: Users,
  review: Inbox,
  sprints: Timer,
  queue: ListOrdered,
};

const HEADING_WAIT_MS = 10_000;

/**
 * Focus for a drawer navigation: the destination view's heading, or the main region until a
 * heading that loads with the view's data arrives, which then takes focus if it is still there.
 */
export function focusDestination(): HTMLElement | null {
  const main = document.querySelector("main");
  if (!(main instanceof HTMLElement)) return null;
  const focusable = (element: HTMLElement) => {
    if (!element.hasAttribute("tabindex")) element.tabIndex = -1;
    return element;
  };
  const heading = () => main.querySelector<HTMLElement>("h1");
  const now = heading();
  if (now !== null) return focusable(now);
  const observer = new MutationObserver(() => {
    const arrived = heading();
    if (arrived === null) return;
    observer.disconnect();
    if (document.activeElement === main) focusable(arrived).focus();
  });
  observer.observe(main, { childList: true, subtree: true });
  setTimeout(() => observer.disconnect(), HEADING_WAIT_MS);
  return focusable(main);
}

export function AppSidebar({ views }: { views: readonly ViewLink[] }) {
  const { onNavigate } = useSidebar();
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex h-8 items-center gap-2 px-1.5 font-semibold">
          <img src="./icon.svg" alt="" className="size-5 shrink-0" />
          <span className="min-w-0 flex-1 truncate group-data-[collapsible=icon]:hidden">
            beads-ui
          </span>
          <SidebarPin className="in-data-[mobile=true]:hidden" />
        </div>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Views">
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {views.map((entry) => {
                  const Icon = ICONS[entry.view] ?? SquareKanban;
                  return (
                    <SidebarMenuItem key={entry.view}>
                      <SidebarMenuButton
                        isActive={entry.current}
                        tooltip={entry.label}
                        render={
                          <a
                            href={entry.href}
                            aria-current={entry.current ? "page" : undefined}
                            onClick={(event) => {
                              if (
                                event.metaKey ||
                                event.ctrlKey ||
                                event.shiftKey ||
                                event.button !== 0
                              )
                                return;
                              event.preventDefault();
                              onNavigate();
                              entry.go();
                            }}
                          />
                        }
                      >
                        <Icon aria-hidden="true" />
                        <span>{entry.label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </nav>
      </SidebarContent>
    </Sidebar>
  );
}

export interface BarAction {
  id: string;
  bar: ReactNode;
  menu: ReactNode;
}

export function OverflowActions({ actions }: { actions: readonly BarAction[] }) {
  const { row, hidden } = useOverflowItems(actions.map((action) => action.id));
  const overflowed = actions.filter((action) => hidden.has(action.id));
  return (
    <>
      <div
        ref={row}
        className="flex h-(--bar-control) min-w-0 flex-1 flex-row-reverse flex-wrap content-start items-center gap-2 overflow-hidden"
      >
        {actions.map((action) => {
          const out = hidden.has(action.id);
          return (
            <div
              key={action.id}
              {...{ [OVERFLOW_ITEM]: action.id }}
              data-overflowed={out ? "" : undefined}
              aria-hidden={out ? true : undefined}
              inert={out}
              className="flex h-(--bar-control) shrink-0 items-center data-overflowed:invisible"
            >
              {action.bar}
            </div>
          );
        })}
      </div>
      {overflowed.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="More"
                className="pointer-coarse:size-11"
              />
            }
          >
            <Ellipsis aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto min-w-48">
            {overflowed.map((action) => (
              <DropdownMenuGroup key={action.id}>{action.menu}</DropdownMenuGroup>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );
}

export function useAppearanceAction(): BarAction {
  const [palette, setPalette] = useState(readPalette);
  const choices = (
    <DropdownMenuRadioGroup
      aria-label="Appearance"
      value={palette}
      onValueChange={(value) => {
        const next = paletteOf(value);
        setPalette(next);
        savePalette(next);
      }}
    >
      {PALETTES.map(({ id, label }) => (
        <DropdownMenuRadioItem key={id} value={id}>
          {label}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
  const label = (
    <>
      <Palette aria-hidden="true" />
      Appearance
    </>
  );
  return {
    id: "appearance",
    bar: (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="sm" className="pointer-coarse:min-h-11" />}
        >
          {label}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">{choices}</DropdownMenuContent>
      </DropdownMenu>
    ),
    menu: (
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>{label}</DropdownMenuSubTrigger>
        <DropdownMenuSubContent side="left">{choices}</DropdownMenuSubContent>
      </DropdownMenuSub>
    ),
  };
}

export function CommandsButton({ onOpen }: { onOpen: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-keyshortcuts="Control+K Meta+K"
            className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            onClick={onOpen}
          />
        }
      >
        <Command aria-hidden="true" />
        <span className="sr-only @3xl/bar:not-sr-only">Commands</span>
        <kbd className="hidden font-mono text-xs text-muted-foreground @3xl/bar:inline">Ctrl K</kbd>
      </TooltipTrigger>
      <TooltipContent>Commands (Ctrl K)</TooltipContent>
    </Tooltip>
  );
}

export function StaleNotice({ text }: { text: string }) {
  return (
    <span
      className="app-stale flex min-w-0 shrink items-center gap-1 text-xs text-muted-foreground"
      role="status"
      title={text}
    >
      <TriangleAlert aria-hidden="true" className="size-4 shrink-0 text-(--bu-warning)" />
      <span className="sr-only @5xl/bar:not-sr-only @5xl/bar:truncate">{text}</span>
    </span>
  );
}
