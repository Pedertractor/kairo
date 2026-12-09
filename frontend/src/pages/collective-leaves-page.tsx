import { useCallback, useEffect, useMemo, useState } from 'react'
import dayjs from 'dayjs'
import {
  Eye,
  Palmtree,
  Pencil,
  Plus,
  Power,
  PowerOff,
  Search,
  Trash2,
} from 'lucide-react'

import { CollectiveLeaveFormDialog } from '@/components/collective-leave-form-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api-handler'
import { cn } from '@/lib/utils'
import type { UserRole } from '@/types/auth'
import type {
  CollectiveLeave,
  CollectiveLeaveListResponse,
  CollectiveLeaveReport,
  CollectiveLeaveReportStatus,
} from '@/types/collective-leave'

const DATE_TIME_FORMAT = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
})

function formatDay(dateKey: string) {
  return dayjs(dateKey).format('DD/MM/YYYY')
}

const STATUS_META: Record<
  CollectiveLeaveReportStatus,
  { label: string; className: string }
> = {
  CONFIRMED: {
    label: 'Confirmou',
    className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  },
  DECLINED: {
    label: 'Não estará de férias',
    className: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  },
  PENDING: {
    label: 'Sem resposta',
    className: 'bg-muted text-muted-foreground',
  },
  HAS_ABSENCE: {
    label: 'Já tinha ausência',
    className: 'bg-blue-500/10 text-blue-700 dark:text-blue-400',
  },
}

const STATUS_ORDER: CollectiveLeaveReportStatus[] = [
  'CONFIRMED',
  'DECLINED',
  'PENDING',
  'HAS_ABSENCE',
]

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Admin',
  SUPERVISOR: 'Supervisor',
  LEADER: 'Líder',
  USER: 'Colaborador',
}

const ALL_STATUSES = 'all'

function campaignStatus(leave: CollectiveLeave) {
  if (leave.open) {
    return {
      label: 'Ativa',
      className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    }
  }

  if (leave.active) {
    return { label: 'Encerrada', className: 'bg-muted text-muted-foreground' }
  }

  return { label: 'Inativa', className: 'bg-muted text-muted-foreground' }
}

type PendingAction =
  | { kind: 'activate' | 'deactivate' | 'delete'; leave: CollectiveLeave }
  | null

const ACTION_COPY = {
  activate: {
    title: 'Ativar férias coletivas',
    description:
      'Todos os usuários ativos, exceto os de produção, passarão a ver o aviso obrigatório ao acessar o Kairo. Se outra campanha estiver ativa, ela será desativada.',
    confirm: 'Ativar',
    pending: 'Ativando...',
  },
  deactivate: {
    title: 'Desativar férias coletivas',
    description:
      'O aviso deixa de aparecer para quem ainda não respondeu. As respostas e ausências já registradas são mantidas.',
    confirm: 'Desativar',
    pending: 'Desativando...',
  },
  delete: {
    title: 'Excluir férias coletivas',
    description: 'A campanha ainda não tem respostas e será removida.',
    confirm: 'Excluir',
    pending: 'Excluindo...',
  },
} as const

export function CollectiveLeavesPage() {
  const [leaves, setLeaves] = useState<CollectiveLeave[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [formOpen, setFormOpen] = useState(false)
  const [toEdit, setToEdit] = useState<CollectiveLeave | null>(null)
  const [pendingAction, setPendingAction] = useState<PendingAction>(null)
  const [isActing, setIsActing] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [report, setReport] = useState<CollectiveLeaveReport | null>(null)
  const [isReportLoading, setIsReportLoading] = useState(false)
  const [statusFilter, setStatusFilter] = useState<
    CollectiveLeaveReportStatus | typeof ALL_STATUSES
  >(ALL_STATUSES)
  const [query, setQuery] = useState('')

  const applyLeaves = useCallback((data: CollectiveLeaveListResponse) => {
    setLeaves(data.collectiveLeaves)
    setSelectedId(
      (current) =>
        (current &&
          data.collectiveLeaves.some((leave) => leave.id === current) &&
          current) ||
        data.collectiveLeaves[0]?.id ||
        null,
    )
  }, [])

  useEffect(() => {
    let cancelled = false

    void (async () => {
      try {
        const data = await api<CollectiveLeaveListResponse>('/collective-leaves')
        if (!cancelled) applyLeaves(data)
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [applyLeaves])

  const loadReport = useCallback(async (id: string) => {
    setIsReportLoading(true)
    try {
      setReport(await api<CollectiveLeaveReport>(`/collective-leaves/${id}/report`))
    } finally {
      setIsReportLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!selectedId) {
      setReport(null)
      return
    }

    void loadReport(selectedId)
  }, [selectedId, loadReport, leaves])

  async function runPendingAction() {
    if (!pendingAction) return

    const { kind, leave } = pendingAction
    setIsActing(true)
    try {
      const data = await api<CollectiveLeaveListResponse>(
        kind === 'delete'
          ? `/collective-leaves/${leave.id}`
          : `/collective-leaves/${leave.id}/${kind}`,
        { method: kind === 'delete' ? 'DELETE' : 'POST' },
      )
      applyLeaves(data)
      setPendingAction(null)
    } finally {
      setIsActing(false)
    }
  }

  const rows = useMemo(() => {
    if (!report) return []

    const normalizedQuery = query.trim().toLocaleLowerCase('pt-BR')

    return report.rows
      .filter(
        (row) => statusFilter === ALL_STATUSES || row.status === statusFilter,
      )
      .filter(
        (row) =>
          !normalizedQuery ||
          row.name.toLocaleLowerCase('pt-BR').includes(normalizedQuery) ||
          row.employeeId.toLocaleLowerCase('pt-BR').includes(normalizedQuery),
      )
      .sort(
        (left, right) =>
          STATUS_ORDER.indexOf(left.status) - STATUS_ORDER.indexOf(right.status) ||
          left.name.localeCompare(right.name, 'pt-BR'),
      )
  }, [report, statusFilter, query])

  return (
    <div className='space-y-6'>
      <div className='flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between'>
        <div>
          <h1 className='text-2xl font-semibold tracking-tight'>
            Férias coletivas
          </h1>
          <p className='text-sm text-muted-foreground'>
            Crie o período e acompanhe quem confirmou pelo aviso obrigatório.
          </p>
        </div>
        <Button
          onClick={() => {
            setToEdit(null)
            setFormOpen(true)
          }}
        >
          <Plus className='size-4' />
          Novas férias coletivas
        </Button>
      </div>

      {isLoading ? (
        <Skeleton className='h-28 w-full rounded-xl' />
      ) : leaves.length === 0 ? (
        <div className='flex min-h-64 flex-col items-center justify-center rounded-xl border border-dashed text-center'>
          <Palmtree className='mb-3 size-9 text-muted-foreground' />
          <p className='font-medium'>Nenhuma férias coletivas criada</p>
          <p className='text-sm text-muted-foreground'>
            Crie o período para os colaboradores confirmarem.
          </p>
        </div>
      ) : (
        <div className='space-y-3'>
          {leaves.map((leave) => {
            const status = campaignStatus(leave)
            const canChange = leave.responsesCount === 0

            return (
              <article
                key={leave.id}
                className={cn(
                  'flex flex-col gap-4 rounded-xl border bg-card p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between',
                  selectedId === leave.id && 'ring-2 ring-primary/40',
                )}
              >
                <div className='min-w-0 space-y-2'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <h2 className='font-medium'>{leave.title}</h2>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${status.className}`}
                    >
                      {status.label}
                    </span>
                  </div>
                  <p className='text-sm'>
                    Último dia trabalhado {formatDay(leave.lastWorkDay)} · Retorno
                    padrão {formatDay(leave.defaultReturnDay)}
                  </p>
                  <p className='text-xs text-muted-foreground'>
                    Saída sem turno cadastrado às {leave.fallbackDepartureTime} ·{' '}
                    {leave.responsesCount}{' '}
                    {leave.responsesCount === 1 ? 'resposta' : 'respostas'} ·
                    Criada por {leave.createdByName}
                  </p>
                </div>

                <div className='flex flex-wrap gap-2'>
                  <Button
                    variant='outline'
                    size='sm'
                    onClick={() => setSelectedId(leave.id)}
                  >
                    <Eye className='size-4' />
                    Respostas
                  </Button>
                  {leave.active ? (
                    <Button
                      variant='outline'
                      size='sm'
                      onClick={() => setPendingAction({ kind: 'deactivate', leave })}
                    >
                      <PowerOff className='size-4' />
                      Desativar
                    </Button>
                  ) : (
                    <Button
                      size='sm'
                      onClick={() => setPendingAction({ kind: 'activate', leave })}
                    >
                      <Power className='size-4' />
                      Ativar
                    </Button>
                  )}
                  {canChange ? (
                    <>
                      <Button
                        variant='ghost'
                        size='icon-sm'
                        aria-label={`Editar ${leave.title}`}
                        onClick={() => {
                          setToEdit(leave)
                          setFormOpen(true)
                        }}
                      >
                        <Pencil className='size-4' />
                      </Button>
                      <Button
                        variant='ghost'
                        size='icon-sm'
                        aria-label={`Excluir ${leave.title}`}
                        onClick={() => setPendingAction({ kind: 'delete', leave })}
                      >
                        <Trash2 className='size-4' />
                      </Button>
                    </>
                  ) : null}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {selectedId ? (
        <section className='space-y-4'>
          <div>
            <h2 className='text-lg font-semibold tracking-tight'>Respostas</h2>
            <p className='text-sm text-muted-foreground'>
              {report?.collectiveLeave.title ?? 'Carregando...'}
            </p>
          </div>

          {report ? (
            <div className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
              {STATUS_ORDER.map((status) => (
                <button
                  key={status}
                  type='button'
                  onClick={() =>
                    setStatusFilter((current) =>
                      current === status ? ALL_STATUSES : status,
                    )
                  }
                  className={cn(
                    'rounded-xl border bg-card p-4 text-left shadow-sm transition-colors hover:bg-muted/50',
                    statusFilter === status && 'ring-2 ring-primary/40',
                  )}
                >
                  <p className='text-2xl font-semibold tabular-nums'>
                    {report.summary[status]}
                  </p>
                  <p className='text-sm text-muted-foreground'>
                    {STATUS_META[status].label}
                  </p>
                </button>
              ))}
            </div>
          ) : null}

          <div className='flex flex-col gap-3 sm:flex-row'>
            <div className='relative max-w-md flex-1'>
              <Search className='absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground' />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder='Buscar por nome ou matrícula'
                className='pl-9'
              />
            </div>
            <Select
              value={statusFilter}
              onValueChange={(value) =>
                setStatusFilter(
                  (value as CollectiveLeaveReportStatus | null) ?? ALL_STATUSES,
                )
              }
            >
              <SelectTrigger className='w-full sm:w-56'>
                <SelectValue>
                  {(value) =>
                    value === ALL_STATUSES
                      ? 'Todas as situações'
                      : STATUS_META[value as CollectiveLeaveReportStatus].label
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_STATUSES}>Todas as situações</SelectItem>
                {STATUS_ORDER.map((status) => (
                  <SelectItem key={status} value={status}>
                    {STATUS_META[status].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {isReportLoading && !report ? (
            <Skeleton className='h-64 w-full rounded-xl' />
          ) : rows.length === 0 ? (
            <div className='flex min-h-40 items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground'>
              Nenhum usuário encontrado.
            </div>
          ) : (
            <div className='overflow-hidden rounded-xl border bg-card'>
              <div className='overflow-x-auto'>
                <table className='w-full min-w-[900px] text-sm'>
                  <thead>
                    <tr className='border-b bg-brand-soft text-left text-xs text-sidebar-primary'>
                      <th className='px-4 py-3 font-medium'>Colaborador</th>
                      <th className='px-4 py-3 font-medium'>Função</th>
                      <th className='px-4 py-3 font-medium'>Situação</th>
                      <th className='px-4 py-3 font-medium'>Saída</th>
                      <th className='px-4 py-3 font-medium'>Retorno</th>
                      <th className='px-4 py-3 font-medium'>Respondido em</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.userId} className='border-b last:border-b-0'>
                        <td className='px-4 py-3'>
                          <p className='font-medium'>{row.name}</p>
                          <p className='text-xs text-muted-foreground'>
                            {row.employeeId}
                          </p>
                        </td>
                        <td className='px-4 py-3'>{ROLE_LABELS[row.role]}</td>
                        <td className='px-4 py-3'>
                          <div className='flex flex-wrap gap-1'>
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_META[row.status].className}`}
                            >
                              {STATUS_META[row.status].label}
                            </span>
                            {row.absenceRemoved ? (
                              <span className='inline-flex rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive'>
                                Ausência removida
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className='px-4 py-3'>
                          {row.status === 'CONFIRMED' && row.absence
                            ? DATE_TIME_FORMAT.format(new Date(row.absence.startedAt))
                            : DATE_TIME_FORMAT.format(new Date(row.departureAt))}
                        </td>
                        <td className='px-4 py-3'>
                          {row.returnDay ? (
                            <span className='inline-flex items-center gap-2'>
                              {formatDay(row.returnDay)}
                              {row.returnChanged ? (
                                <span className='rounded-full bg-violet-500/10 px-2 py-0.5 text-xs font-medium text-violet-700 dark:text-violet-400'>
                                  Alterado
                                </span>
                              ) : null}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className='px-4 py-3'>
                          {row.respondedAt
                            ? DATE_TIME_FORMAT.format(new Date(row.respondedAt))
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      ) : null}

      <CollectiveLeaveFormDialog
        open={formOpen}
        collectiveLeave={toEdit}
        onOpenChange={setFormOpen}
        onSaved={applyLeaves}
      />

      <Dialog
        open={pendingAction !== null}
        onOpenChange={(open) => {
          if (!open && !isActing) setPendingAction(null)
        }}
      >
        <DialogContent>
          {pendingAction ? (
            <>
              <DialogHeader>
                <DialogTitle>{ACTION_COPY[pendingAction.kind].title}</DialogTitle>
                <DialogDescription>
                  <span className='font-medium text-foreground'>
                    {pendingAction.leave.title}
                  </span>
                  : {ACTION_COPY[pendingAction.kind].description}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  type='button'
                  variant='cancel'
                  onClick={() => setPendingAction(null)}
                  disabled={isActing}
                >
                  Voltar
                </Button>
                <Button
                  type='button'
                  variant={pendingAction.kind === 'delete' ? 'destructive' : 'default'}
                  onClick={() => void runPendingAction()}
                  disabled={isActing}
                >
                  {isActing
                    ? ACTION_COPY[pendingAction.kind].pending
                    : ACTION_COPY[pendingAction.kind].confirm}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
