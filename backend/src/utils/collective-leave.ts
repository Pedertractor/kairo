import { shiftDateKey, zonedDateTimeToUtc } from './app-timezone.js';

export interface CollectiveLeaveShift {
  startMinutes: number;
  endMinutes: number;
}

function atMinutes(dateKey: string, minutes: number): Date {
  return zonedDateTimeToUtc(dateKey, Math.floor(minutes / 60), minutes % 60);
}

/**
 * When the user leaves for a collective leave: the end of their shift on the
 * last work day. An overnight shift (end before start) ends on the next
 * morning. Users without a shift leave at the campaign's fallback time.
 */
export function computeCollectiveLeaveDeparture(
  lastWorkDay: string,
  shift: CollectiveLeaveShift | null,
  fallbackDepartureMinutes: number,
): Date {
  if (!shift) {
    return atMinutes(lastWorkDay, fallbackDepartureMinutes);
  }

  const endDay =
    shift.endMinutes <= shift.startMinutes
      ? shiftDateKey(lastWorkDay, 1)
      : lastWorkDay;

  return atMinutes(endDay, shift.endMinutes);
}

/** The absence ends at 00:00 of the return day, in the app timezone. */
export function computeCollectiveLeaveReturn(returnDay: string): Date {
  return zonedDateTimeToUtc(returnDay);
}
