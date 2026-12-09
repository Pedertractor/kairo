import { useCallback, useEffect, useState } from 'react'
import dayjs from 'dayjs'
import { Palmtree, PlaneLanding, PlaneTakeoff } from 'lucide-react'

import { DatePicker } from '@/components/date-picker'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useActiveTimer } from '@/hooks/use-active-timer'
import { useAuth } from '@/hooks/use-auth'
import { useVisibleRefresh } from '@/hooks/use-visible-refresh'
import { api } from '@/lib/api-handler'
import { fromDateKey, toDateKey } from '@/lib/date'
import type {
  PendingCollectiveLeave,
  PendingCollectiveLeaveResponse,
} from '@/types/collective-leave'

const DEPARTURE_FORMAT = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

/** Checks again every few minutes for people who keep Kairo open all day. */
const RECHECK_INTERVAL_MS = 5 * 60 * 1000

/**
 * Mandatory collective-leave prompt. It only closes once the user answers:
 * confirming creates their absence, declining just records the answer.
 */
export function CollectiveLeavePrompt() {
  const { user, refreshUser } = useAuth()
  const { refresh: refreshTimer } = useActiveTimer()
  const [pending, setPending] = useState<PendingCollectiveLeave | null>(null)
  const [returnDay, setReturnDay] = useState<Date | undefined>()
  const [step, setStep] = useState<'ask' | 'confirm-decline'>('ask')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const check = useCallback(async () => {
    const data = await api<PendingCollectiveLeaveResponse>(
      '/collective-leaves/pending',
      { toastOnError: false, toastOnSuccess: false },
    )

    // Keep what the user is filling in while the prompt is already open.
    setPending((current) =>
      current && data.collectiveLeave?.id === current.id
        ? current
        : data.collectiveLeave,
    )
  }, [])

  const eligible = Boolean(user && !user.production)

  useEffect(() => {
    if (!eligible) return
    void check().catch(() => undefined)
  }, [eligible, check])

  useVisibleRefresh(check, eligible && pending === null, RECHECK_INTERVAL_MS)

  useEffect(() => {
    setReturnDay(pending ? fromDateKey(pending.defaultReturnDay) : undefined)
    setStep('ask')
  }, [pending])

  async function answer(confirm: boolean) {
    if (!pending) return

    setIsSubmitting(true)
    try {
      await api(`/collective-leaves/${pending.id}/respond`, {
        method: 'POST',
        body: JSON.stringify(
          confirm
            ? { confirm, returnDay: returnDay ? toDateKey(returnDay) : undefined }
            : { confirm },
        ),
      })
      setPending(null)
      void refreshUser()
      void refreshTimer()
    } catch (error) {
      // Answered in another tab or the campaign ended: stop asking here too.
      if (
        error &&
        typeof error === 'object' &&
        'status' in error &&
        (error.status === 409 || error.status === 400)
      ) {
        void check().catch(() => undefined)
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!pending) return null

  const departureAt = new Date(pending.departureAt)
  const minReturnDay = dayjs(departureAt).add(1, 'day').startOf('day').toDate()
  const returnChanged =
    returnDay !== undefined && toDateKey(returnDay) !== pending.defaultReturnDay

  return (
    <Dialog open disablePointerDismissal onOpenChange={() => undefined}>
      <DialogContent showCloseButton={false} className='sm:max-w-md'>
        {step === 'ask' ? (
          <>
            <DialogHeader>
              <div className='mb-1 flex size-10 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'>
                <Palmtree className='size-5' />
              </div>
              <DialogTitle>{pending.title}</DialogTitle>
              <DialogDescription>
                Confirme o seu período de férias coletivas. Ele será registrado
                como ausência no Kairo. Se o seu retorno for em outra data,
                ajuste antes de confirmar.
              </DialogDescription>
            </DialogHeader>

            <div className='space-y-4'>
              <div className='flex items-start gap-3 rounded-lg border p-3'>
                <PlaneTakeoff className='mt-0.5 size-4 shrink-0 text-muted-foreground' />
                <div className='space-y-0.5'>
                  <p className='text-sm font-medium'>Saída</p>
                  <p className='text-sm capitalize'>
                    {DEPARTURE_FORMAT.format(departureAt)}
                  </p>
                  <p className='text-xs text-muted-foreground'>
                    {pending.departureFromShift
                      ? 'Ao fim do seu expediente no último dia trabalhado.'
                      : 'Horário padrão, pois você não tem turno cadastrado.'}
                  </p>
                </div>
              </div>

              <div className='space-y-2'>
                <label
                  htmlFor='collective-leave-return-day'
                  className='flex items-center gap-2 text-sm font-medium'
                >
                  <PlaneLanding className='size-4 text-muted-foreground' />
                  Data de retorno
                </label>
                <DatePicker
                  id='collective-leave-return-day'
                  date={returnDay}
                  onDateChange={(date) => {
                    if (date) setReturnDay(date)
                  }}
                  minDate={minReturnDay}
                  disabled={isSubmitting}
                />
                <p className='text-xs text-muted-foreground'>
                  {returnChanged
                    ? `Retorno padrão da empresa: ${dayjs(pending.defaultReturnDay).format('DD/MM/YYYY')}.`
                    : 'Primeiro dia de volta ao trabalho.'}
                </p>
              </div>
            </div>

            <DialogFooter>
              <Button
                type='button'
                variant='outline'
                onClick={() => setStep('confirm-decline')}
                disabled={isSubmitting}
              >
                Não estarei de férias
              </Button>
              <Button
                type='button'
                onClick={() => void answer(true)}
                disabled={isSubmitting || !returnDay}
              >
                {isSubmitting ? 'Confirmando...' : 'Confirmar férias'}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Você vai trabalhar nesse período?</DialogTitle>
              <DialogDescription>
                Nenhuma ausência será registrada para você. Essa resposta não
                pode ser alterada por aqui; se mudar de ideia, fale com o seu
                líder.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type='button'
                variant='cancel'
                onClick={() => setStep('ask')}
                disabled={isSubmitting}
              >
                Voltar
              </Button>
              <Button
                type='button'
                onClick={() => void answer(false)}
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Enviando...' : 'Sim, não estarei de férias'}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
