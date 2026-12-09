import { useEffect, useState } from 'react'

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
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api-handler'
import { fromDateKey, toDateKey } from '@/lib/date'
import type {
  CollectiveLeave,
  CollectiveLeaveInput,
  CollectiveLeaveListResponse,
} from '@/types/collective-leave'

interface CollectiveLeaveFormDialogProps {
  open: boolean
  /** Edits this campaign; creates a new one when null. */
  collectiveLeave: CollectiveLeave | null
  onOpenChange: (open: boolean) => void
  onSaved: (data: CollectiveLeaveListResponse) => void
}

const DEFAULT_DEPARTURE_TIME = '17:48'

export function CollectiveLeaveFormDialog({
  open,
  collectiveLeave,
  onOpenChange,
  onSaved,
}: CollectiveLeaveFormDialogProps) {
  const [title, setTitle] = useState('')
  const [lastWorkDay, setLastWorkDay] = useState<Date | undefined>()
  const [defaultReturnDay, setDefaultReturnDay] = useState<Date | undefined>()
  const [fallbackTime, setFallbackTime] = useState(DEFAULT_DEPARTURE_TIME)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return

    setTitle(collectiveLeave?.title ?? 'Férias coletivas')
    setLastWorkDay(
      collectiveLeave ? fromDateKey(collectiveLeave.lastWorkDay) : undefined,
    )
    setDefaultReturnDay(
      collectiveLeave ? fromDateKey(collectiveLeave.defaultReturnDay) : undefined,
    )
    setFallbackTime(
      collectiveLeave?.fallbackDepartureTime ?? DEFAULT_DEPARTURE_TIME,
    )
  }, [open, collectiveLeave])

  const periodIsValid =
    lastWorkDay !== undefined &&
    defaultReturnDay !== undefined &&
    toDateKey(defaultReturnDay) > toDateKey(lastWorkDay)
  const canSubmit =
    !isSubmitting &&
    title.trim().length > 0 &&
    periodIsValid &&
    /^\d{2}:\d{2}$/.test(fallbackTime)

  async function handleSubmit() {
    if (!canSubmit || !lastWorkDay || !defaultReturnDay) return

    const body: CollectiveLeaveInput = {
      title: title.trim(),
      lastWorkDay: toDateKey(lastWorkDay),
      defaultReturnDay: toDateKey(defaultReturnDay),
      fallbackDepartureTime: fallbackTime,
    }

    setIsSubmitting(true)
    try {
      const data = await api<CollectiveLeaveListResponse>(
        collectiveLeave
          ? `/collective-leaves/${collectiveLeave.id}`
          : '/collective-leaves',
        {
          method: collectiveLeave ? 'PUT' : 'POST',
          body: JSON.stringify(body),
        },
      )
      onSaved(data)
      onOpenChange(false)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {collectiveLeave ? 'Editar férias coletivas' : 'Novas férias coletivas'}
          </DialogTitle>
          <DialogDescription>
            A saída de cada colaborador é o fim do seu turno no último dia
            trabalhado. A campanha começa inativa: ative-a quando os usuários
            devem ver o aviso.
          </DialogDescription>
        </DialogHeader>

        <div className='space-y-4'>
          <div className='space-y-2'>
            <label className='text-sm font-medium' htmlFor='collective-leave-title'>
              Título
            </label>
            <Input
              id='collective-leave-title'
              value={title}
              maxLength={120}
              onChange={(event) => setTitle(event.target.value)}
              disabled={isSubmitting}
            />
          </div>

          <div className='grid gap-4 sm:grid-cols-2'>
            <div className='space-y-2'>
              <label className='text-sm font-medium' htmlFor='collective-leave-last-day'>
                Último dia trabalhado
              </label>
              <DatePicker
                id='collective-leave-last-day'
                date={lastWorkDay}
                onDateChange={setLastWorkDay}
                displayFormat='P'
                disabled={isSubmitting}
              />
            </div>
            <div className='space-y-2'>
              <label className='text-sm font-medium' htmlFor='collective-leave-return'>
                Retorno padrão
              </label>
              <DatePicker
                id='collective-leave-return'
                date={defaultReturnDay}
                onDateChange={setDefaultReturnDay}
                displayFormat='P'
                minDate={
                  lastWorkDay
                    ? new Date(
                        lastWorkDay.getFullYear(),
                        lastWorkDay.getMonth(),
                        lastWorkDay.getDate() + 1,
                      )
                    : undefined
                }
                disabled={isSubmitting}
              />
            </div>
          </div>
          {lastWorkDay && defaultReturnDay && !periodIsValid ? (
            <p className='text-sm text-destructive'>
              O retorno deve ser depois do último dia trabalhado.
            </p>
          ) : null}

          <div className='space-y-2'>
            <label className='text-sm font-medium' htmlFor='collective-leave-fallback'>
              Saída para quem não tem turno cadastrado
            </label>
            <Input
              id='collective-leave-fallback'
              type='time'
              value={fallbackTime}
              onChange={(event) => setFallbackTime(event.target.value)}
              disabled={isSubmitting}
              className='w-36'
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            type='button'
            variant='cancel'
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancelar
          </Button>
          <Button
            type='button'
            onClick={() => void handleSubmit()}
            disabled={!canSubmit}
          >
            {isSubmitting ? 'Salvando...' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
