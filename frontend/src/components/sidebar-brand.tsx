import { PlatformIcon } from '@/components/platform-icon'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { useTheme } from '@/hooks/use-theme'

interface SidebarBrandProps {
  name: string
  subtitle: string
}

function SantaHat() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 24"
      className="pointer-events-none absolute -top-2 -left-1.5 h-4 w-6 -rotate-[16deg]"
    >
      <path d="M4 18 C6 8 14 2 22 4 C27 5 29 9 30 14 L26 15 C25 11 23 9 20 9 L24 18 Z" fill="#d42a2a" />
      <circle cx="28.5" cy="15.5" r="3" fill="#fbfbf8" />
      <rect x="2" y="16" width="24" height="5.5" rx="2.75" fill="#fbfbf8" />
    </svg>
  )
}

export function SidebarBrand({ name, subtitle }: SidebarBrandProps) {
  const { palette } = useTheme()

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          size="lg"
          tooltip={name}
          className="pointer-events-none hover:bg-transparent active:bg-transparent"
        >
          <div className="relative flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
            <PlatformIcon className="!text-sidebar-primary-foreground" />
            {palette === 'christmas' ? <SantaHat /> : null}
          </div>
          <div className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
            <span className="truncate font-medium">{name}</span>
            <span className="truncate text-xs">{subtitle}</span>
          </div>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
