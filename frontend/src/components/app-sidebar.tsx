import type { ComponentProps } from 'react';
import { useLocation } from 'react-router-dom';

import { NavMain } from '@/components/nav-main';
import { NavUser } from '@/components/nav-user';
import { SidebarBrand } from '@/components/sidebar-brand';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from '@/components/ui/sidebar';
import { useAuth } from '@/hooks/use-auth';
import { useUnseenAbsencesCount } from '@/hooks/use-unseen-absences';
import type { UnitType } from '@/types/auth';
import {
  ChartNoAxesCombinedIcon,
  ShieldAlertIcon,
  CalendarOffIcon,
  ClockAlertIcon,
  ClockIcon,
  ClipboardListIcon,
  FolderKanbanIcon,
  HomeIcon,
  LayoutDashboardIcon,
  PalmtreeIcon,
  UserCogIcon,
  UsersIcon,
} from 'lucide-react';

const UNIT_LABELS: Record<UnitType, string> = {
  PEDERTRACTOR: 'Pedertractor',
  TRACTOR: 'Tractor',
};

const baseNavItems = [
  {
    title: 'Início',
    url: '/',
    icon: <HomeIcon />,
  },
  {
    title: 'Equipes',
    url: '/equipes',
    icon: <UsersIcon />,
  },
  {
    title: 'Atividades',
    url: '/atividades',
    icon: <ClipboardListIcon />,
  },
  {
    title: 'Projetos',
    url: '/projetos',
    icon: <FolderKanbanIcon />,
  },
  {
    title: 'Apontamentos',
    url: '/apontamentos',
    icon: <ClockIcon />,
  },
  {
    title: 'Ausências',
    url: '/ausencias',
    icon: <CalendarOffIcon />,
  },
];

const teamOwnerNavItems = [
  {
    title: 'Analytics',
    url: '/analytics',
    icon: <ChartNoAxesCombinedIcon />,
  },
];

const adminDashboardNavItems = [
  {
    title: 'Painel',
    url: '/painel',
    icon: <LayoutDashboardIcon />,
  },
  {
    title: 'Gestão de apontamentos',
    url: '/gestao-apontamentos',
    icon: <ClockAlertIcon />,
  },
  {
    title: 'Férias coletivas',
    url: '/ferias-coletivas',
    icon: <PalmtreeIcon />,
  },
];

const infractionsNavItems = [
  {
    title: 'Infrações',
    url: '/infracoes',
    icon: <ShieldAlertIcon />,
  },
];

const userManagementNavItems = [
  {
    title: 'Usuários',
    url: '/usuarios',
    icon: <UserCogIcon />,
  },
];

export function AppSidebar({ ...props }: ComponentProps<typeof Sidebar>) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { count: unseenAbsencesCount } = useUnseenAbsencesCount();

  const canSeeInfractionsAndUsers =
    user?.role === 'ADMIN' ||
    user?.role === 'LEADER' ||
    user?.role === 'SUPERVISOR';

  const managementNavItems = [
    ...(user?.role === 'ADMIN' ? adminDashboardNavItems : []),
    ...(canSeeInfractionsAndUsers ? infractionsNavItems : []),
    ...(user?.hasOwnedTeams ? teamOwnerNavItems : []),
    ...(canSeeInfractionsAndUsers ? userManagementNavItems : []),
  ];

  const withNavigationState = (items: typeof baseNavItems) => items.map((item) => ({
    ...item,
    isActive:
      item.url === '/'
        ? pathname === '/'
        : pathname === item.url || pathname.startsWith(`${item.url}/`),
    badge:
      item.url === '/ausencias' && user?.hasOwnedTeams
        ? unseenAbsencesCount
        : undefined,
  }));

  return (
    <Sidebar collapsible='icon' {...props}>
      <SidebarHeader>
        {user ? (
          <SidebarBrand name='kairo' subtitle={UNIT_LABELS[user.unit]} />
        ) : null}
      </SidebarHeader>
      <SidebarContent>
        <NavMain label='Plataforma' items={withNavigationState(baseNavItems)} />
        {managementNavItems.length > 0 ? (
          <NavMain label='Gestão' items={withNavigationState(managementNavItems)} />
        ) : null}
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
