import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ProfilePage } from '@/pages/profile-page'
import { AccountActionPage } from '@/pages/account-action-page'

import { AppLayout } from '@/components/app-layout'
import { useAuth } from '@/hooks/use-auth'
import { AdminDashboardPage } from '@/pages/admin-dashboard-page'
import { GestaoApontamentosPage } from '@/pages/gestao-apontamentos-page'
import { AbsencesPage } from '@/pages/absences-page'
import { CollectiveLeavesPage } from '@/pages/collective-leaves-page'
import { InfractionsPage } from '@/pages/infractions-page'
import { AnalyticsPage } from '@/pages/analytics-page'
import { ChangePasswordPage } from '@/pages/change-password-page'
import { HomePage } from '@/pages/home-page'
import { LoginPage } from '@/pages/login-page'
import { ActivityDetailPage } from '@/pages/activity-detail-page'
import { TeamDetailPage } from '@/pages/team-detail-page'
import { LeaderTeamsPage } from '@/pages/leader-teams-page'
import { ProjectDetailPage } from '@/pages/project-detail-page'
import { TaskDetailPage } from '@/pages/task-detail-page'
import { ApontamentosPage } from '@/pages/apontamentos-page'
import { AtividadesPage } from '@/pages/atividades-page'
import { ProjetosPage } from '@/pages/projetos-page'
import { TeamsPage } from '@/pages/teams-page'
import { UsuariosPage } from '@/pages/usuarios-page'
import { ProductionPage } from '@/pages/production-page'

function ProtectedRoute({
  children,
  title = 'Início',
  hideHeader = false,
  mainClassName,
  requireAdmin = false,
  requireAdminOrLeader = false,
  requireTeamOwner = false,
}: {
  children: React.ReactNode
  title?: string
  hideHeader?: boolean
  mainClassName?: string
  requireAdmin?: boolean
  requireAdminOrLeader?: boolean
  requireTeamOwner?: boolean
}) {
  const { isAuthenticated, user } = useAuth()

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  if (user?.production) return <Navigate to="/producao/atividades" replace />

  if (requireAdmin && user?.role !== 'ADMIN') {
    return <Navigate to="/" replace />
  }

  if (
    requireAdminOrLeader &&
    user?.role !== 'ADMIN' &&
    user?.role !== 'LEADER' &&
    user?.role !== 'SUPERVISOR'
  ) {
    return <Navigate to="/" replace />
  }

  if (requireTeamOwner && !user?.hasOwnedTeams) {
    return <Navigate to="/" replace />
  }

  return (
    <AppLayout
      title={title}
      hideHeader={hideHeader}
      mainClassName={mainClassName}
    >
      {children}
    </AppLayout>
  )
}

function GuestRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user } = useAuth()

  if (isAuthenticated) {
    return <Navigate to={user?.production ? '/producao/atividades' : '/'} replace />
  }

  return children
}

function App() {
  const { isAuthenticated, isLoading, pendingPasswordChange } = useAuth()
  const { pathname } = useLocation()
  const publicAction = pathname === '/confirmar-email' || pathname === '/redefinir-senha'

  if (isLoading && !publicAction) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <p className="text-sm text-muted-foreground">Carregando...</p>
      </div>
    )
  }

  if (pendingPasswordChange && !publicAction) {
    return <ChangePasswordPage />
  }

  return (
    <Routes>
      <Route path="/confirmar-email" element={<AccountActionPage key="confirm" mode="confirm" />} />
      <Route path="/redefinir-senha" element={<AccountActionPage key="reset" mode="reset" />} />
      <Route path="/perfil" element={<ProtectedRoute key="perfil" title="Perfil"><ProfilePage /></ProtectedRoute>} />
      <Route path="/producao" element={<GuestRoute><LoginPage production /></GuestRoute>} />
      <Route path="/producao/atividades" element={<ProductionPage />} />
      <Route
        path="/login"
        element={
          <GuestRoute>
            <LoginPage />
          </GuestRoute>
        }
      />
      <Route
        path="/"
        element={
          <ProtectedRoute key="home" hideHeader mainClassName="bg-background">
            <HomePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/equipes"
        element={
          <ProtectedRoute key="equipes" title="Equipes">
            <TeamsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/atividades"
        element={
          <ProtectedRoute key="atividades" title="Atividades">
            <AtividadesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/projetos"
        element={
          <ProtectedRoute key="projetos" title="Projetos">
            <ProjetosPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/apontamentos"
        element={
          <ProtectedRoute key="apontamentos" title="Apontamentos">
            <ApontamentosPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/ausencias"
        element={
          <ProtectedRoute key="ausencias" title="Ausências">
            <AbsencesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/painel"
        element={
          <ProtectedRoute key="painel" title="Painel" requireAdmin>
            <AdminDashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/gestao-apontamentos"
        element={
          <ProtectedRoute
            key="gestao-apontamentos"
            title="Gestão de apontamentos"
            requireAdmin
          >
            <GestaoApontamentosPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/ferias-coletivas"
        element={
          <ProtectedRoute
            key="ferias-coletivas"
            title="Férias coletivas"
            requireAdmin
          >
            <CollectiveLeavesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/infracoes"
        element={
          <ProtectedRoute key="infracoes" title="Infrações" requireAdminOrLeader>
            <InfractionsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/analytics"
        element={
          <ProtectedRoute key="analytics" title="Analytics" requireTeamOwner>
            <AnalyticsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/usuarios"
        element={
          <ProtectedRoute
            key="usuarios"
            title="Usuários"
            requireAdminOrLeader
          >
            <UsuariosPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/projetos/:projectId/tarefas/:taskId"
        element={
          <ProtectedRoute key="tarefa" title="Tarefa">
            <TaskDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/projetos/:projectId"
        element={
          <ProtectedRoute key="projeto" title="Projeto">
            <ProjectDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/equipes/lider/:leaderId"
        element={
          <ProtectedRoute key="equipes-lider" title="Equipes do líder">
            <LeaderTeamsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/equipes/:teamId"
        element={
          <ProtectedRoute key="equipe" title="Equipe">
            <TeamDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/equipes/:teamId/atividades/:activityId"
        element={
          <ProtectedRoute key="atividade" title="Atividade">
            <ActivityDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="*"
        element={<Navigate to={isAuthenticated ? '/' : '/login'} replace />}
      />
    </Routes>
  )
}

export default App
