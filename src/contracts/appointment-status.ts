import { z } from 'zod';

export const APPOINTMENT_STATUSES = [
  'scheduled',
  'confirmed',
  'arrived',
  'in_progress',
  'completed',
  'cancelled',
  'no_show',
] as const;

export const appointmentStatusSchema = z.enum(APPOINTMENT_STATUSES);
export type AppointmentStatus = z.infer<typeof appointmentStatusSchema>;

// The server validates every status change against this table (CLAUDE.md R05); a target
// not listed for the current status is a 409. Read alongside PRD §6.2:
// - scheduled → arrived: a patient who never answered the WhatsApp confirm still walks
//   in, and the receptionist must not be forced through a fake "confirm" first.
// - confirmed → cancelled: the T-2h reminder carries a Cancel button after the T-24h confirm.
// - no_show → arrived | scheduled: no-show is reversible by staff because misclassification
//   corrupts the metric we sell on. `arrived` is for a patient who was there but never
//   checked in; `scheduled` undoes the mark for one who is running late. The table holds
//   no history, so a no-show that had been confirmed reverts to `scheduled`, not
//   `confirmed`. The 24-hour window is a time rule, so the appointments service enforces
//   it; this table only says the edges exist.
export const APPOINTMENT_STATUS_TRANSITIONS = {
  scheduled: ['confirmed', 'arrived', 'cancelled', 'no_show'],
  confirmed: ['arrived', 'cancelled', 'no_show'],
  arrived: ['in_progress'],
  in_progress: ['completed'],
  completed: [],
  cancelled: [],
  no_show: ['arrived', 'scheduled'],
} as const satisfies Record<AppointmentStatus, readonly AppointmentStatus[]>;

// Workers re-read the appointment and abort on these (CLAUDE.md R04). no_show is terminal
// for notifications even though staff can reverse it.
export const TERMINAL_APPOINTMENT_STATUSES = [
  'completed',
  'cancelled',
  'no_show',
] as const satisfies readonly AppointmentStatus[];
