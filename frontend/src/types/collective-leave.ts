import type { UserRole } from '@/types/auth'

export interface CollectiveLeave {
  id: string
  title: string
  /** YYYY-MM-DD */
  lastWorkDay: string
  /** YYYY-MM-DD */
  defaultReturnDay: string
  /** HH:mm */
  fallbackDepartureTime: string
  active: boolean
  /** Users can still answer: active and the default return day has not come. */
  open: boolean
  responsesCount: number
  createdByName: string
  createdAt: string
}

export interface CollectiveLeaveListResponse {
  collectiveLeaves: CollectiveLeave[]
}

export interface CollectiveLeaveInput {
  title: string
  lastWorkDay: string
  defaultReturnDay: string
  fallbackDepartureTime: string
}

export interface PendingCollectiveLeave {
  id: string
  title: string
  lastWorkDay: string
  defaultReturnDay: string
  departureAt: string
  departureFromShift: boolean
}

export interface PendingCollectiveLeaveResponse {
  collectiveLeave: PendingCollectiveLeave | null
}

export type CollectiveLeaveReportStatus =
  | 'CONFIRMED'
  | 'DECLINED'
  | 'PENDING'
  | 'HAS_ABSENCE'

export interface CollectiveLeaveReportRow {
  userId: string
  name: string
  employeeId: string
  role: UserRole
  status: CollectiveLeaveReportStatus
  departureAt: string
  returnDay: string | null
  returnChanged: boolean
  respondedAt: string | null
  absence: { startedAt: string; endedAt: string | null } | null
  absenceRemoved: boolean
}

export interface CollectiveLeaveReport {
  collectiveLeave: CollectiveLeave
  summary: Record<CollectiveLeaveReportStatus, number> & { total: number }
  rows: CollectiveLeaveReportRow[]
}
