import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/decorators/current-user.decorator.js';
import {
  dhakaLocalToUtc,
  getDhakaWeekday,
  hhmmToMinutes,
  intervalsOverlap,
  timeDateToHhmm,
  utcToDhakaParts,
} from '../common/time.util.js';
import {
  AppointmentStatus,
  Prisma,
  Role,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateAppointmentDto } from './dto/create-appointment.dto.js';
import { RescheduleAppointmentDto } from './dto/reschedule-appointment.dto.js';
import { UpdateStatusDto } from './dto/update-status.dto.js';

const SLOT_STEP_MINUTES = 15;

const ALLOWED_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  BOOKED: [
    AppointmentStatus.CHECKED_IN,
    AppointmentStatus.CANCELLED,
    AppointmentStatus.NO_SHOW,
  ],
  CHECKED_IN: [AppointmentStatus.COMPLETED],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

function isPgExclusionViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; cause?: { code?: string } };
  return (
    e.code === '23P01' ||
    e.cause?.code === '23P01' ||
    (typeof e.message === 'string' &&
      (e.message.includes('23P01') ||
        e.message.includes('appointments_no_overlap')))
  );
}

@Injectable()
export class AppointmentsService {
  constructor(private readonly prisma: PrismaService) {}

  private validateDateStr(dateStr: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      throw new BadRequestException('date must be YYYY-MM-DD');
    }
    const d = dhakaLocalToUtc(dateStr, '00:00');
    if (Number.isNaN(d.getTime())) {
      throw new BadRequestException('Invalid date');
    }
  }

  private assertFitsWorkingHour(
    wh: {
      startLocal: Date;
      endLocal: Date;
      breakStartLocal: Date | null;
      breakEndLocal: Date | null;
    } | null,
    startsAt: Date,
    endsAt: Date,
  ) {
    if (!wh) {
      throw new BadRequestException('Dentist does not work on this day');
    }
    const startParts = utcToDhakaParts(startsAt);
    const endParts = utcToDhakaParts(endsAt);
    if (startParts.dateStr !== endParts.dateStr && endParts.minutes > 0) {
      throw new BadRequestException('Appointment cannot cross midnight');
    }

    const sMin = startParts.minutes;
    const eMin =
      endParts.dateStr !== startParts.dateStr ? 24 * 60 : endParts.minutes;
    const whStart = hhmmToMinutes(timeDateToHhmm(wh.startLocal)!);
    const whEnd = hhmmToMinutes(timeDateToHhmm(wh.endLocal)!);

    if (sMin < whStart || eMin > whEnd) {
      throw new BadRequestException(
        `Appointment must fit inside working hours (${timeDateToHhmm(wh.startLocal)}–${timeDateToHhmm(wh.endLocal)})`,
      );
    }

    if (wh.breakStartLocal && wh.breakEndLocal) {
      const bStart = hhmmToMinutes(timeDateToHhmm(wh.breakStartLocal)!);
      const bEnd = hhmmToMinutes(timeDateToHhmm(wh.breakEndLocal)!);
      if (intervalsOverlap(sMin, eMin, bStart, bEnd)) {
        throw new BadRequestException(
          `Appointment cannot cross break (${timeDateToHhmm(wh.breakStartLocal)}–${timeDateToHhmm(wh.breakEndLocal)})`,
        );
      }
    }
  }

  async getAvailability(
    dentistId: number,
    date: string,
    treatmentId: number,
    user: AuthUser,
  ) {
    if (user.role === Role.DENTIST && user.dentistId !== dentistId) {
      throw new ForbiddenException(
        'Dentists can only view their own availability',
      );
    }
    this.validateDateStr(date);

    const [dentist, treatment] = await Promise.all([
      this.prisma.dentist.findUnique({ where: { id: dentistId } }),
      this.prisma.treatment.findUnique({ where: { id: treatmentId } }),
    ]);
    if (!dentist) throw new NotFoundException(`Dentist #${dentistId} not found`);
    if (!treatment) {
      throw new NotFoundException(`Treatment #${treatmentId} not found`);
    }

    const weekday = getDhakaWeekday(date);
    const wh = await this.prisma.workingHour.findUnique({
      where: { dentistId_weekday: { dentistId, weekday } },
    });

    if (!wh) {
      return {
        date,
        dentistId,
        treatmentId,
        durationMinutes: treatment.durationMinutes,
        timezone: 'Asia/Dhaka',
        slots: [],
      };
    }

    const dayStart = dhakaLocalToUtc(date, '00:00');
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    const existing = await this.prisma.appointment.findMany({
      where: {
        dentistId,
        status: { not: AppointmentStatus.CANCELLED },
        startsAt: { lt: dayEnd },
        endsAt: { gt: dayStart },
      },
      select: { startsAt: true, endsAt: true },
    });

    const whStart = hhmmToMinutes(timeDateToHhmm(wh.startLocal)!);
    const whEnd = hhmmToMinutes(timeDateToHhmm(wh.endLocal)!);
    const bStart = wh.breakStartLocal
      ? hhmmToMinutes(timeDateToHhmm(wh.breakStartLocal)!)
      : null;
    const bEnd = wh.breakEndLocal
      ? hhmmToMinutes(timeDateToHhmm(wh.breakEndLocal)!)
      : null;

    const now = new Date();
    const duration = treatment.durationMinutes;
    const slots: {
      startLocal: string;
      endLocal: string;
      startsAt: string;
      endsAt: string;
    }[] = [];

    for (let m = whStart; m + duration <= whEnd; m += SLOT_STEP_MINUTES) {
      const endM = m + duration;
      if (
        bStart !== null &&
        bEnd !== null &&
        intervalsOverlap(m, endM, bStart, bEnd)
      ) {
        continue;
      }

      const startLocal = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      const endLocal = `${String(Math.floor(endM / 60)).padStart(2, '0')}:${String(endM % 60).padStart(2, '0')}`;
      const startsAt = dhakaLocalToUtc(date, startLocal);
      const endsAt = new Date(startsAt.getTime() + duration * 60_000);

      if (startsAt <= now) continue;

      const conflicts = existing.some(
        (a) => startsAt < a.endsAt && endsAt > a.startsAt,
      );
      if (conflicts) continue;

      slots.push({
        startLocal,
        endLocal,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
      });
    }

    return {
      date,
      dentistId,
      treatmentId,
      durationMinutes: duration,
      timezone: 'Asia/Dhaka',
      slots,
    };
  }

  async findForDay(date: string, dentistId: number | undefined, user: AuthUser) {
    this.validateDateStr(date);

    let scopedDentistId = dentistId;
    if (user.role === Role.DENTIST) {
      if (dentistId !== undefined && dentistId !== user.dentistId) {
        throw new ForbiddenException(
          'Dentists can only view their own schedule',
        );
      }
      scopedDentistId = user.dentistId ?? -1;
    }

    const dayStart = dhakaLocalToUtc(date, '00:00');
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

    return this.prisma.appointment.findMany({
      where: {
        ...(scopedDentistId !== undefined ? { dentistId: scopedDentistId } : {}),
        startsAt: { gte: dayStart, lt: dayEnd },
      },
      include: {
        patient: {
          select: {
            id: true,
            fullName: true,
            ...(user.role === Role.RECEPTIONIST ? { phone: true } : {}),
          },
        },
        dentist: { select: { id: true, displayName: true } },
        treatment: { select: { id: true, name: true } },
      },
      orderBy: { startsAt: 'asc' },
    });
  }

  async create(dto: CreateAppointmentDto) {
    const [patient, treatment] = await Promise.all([
      this.prisma.patient.findUnique({ where: { id: dto.patientId } }),
      this.prisma.treatment.findUnique({ where: { id: dto.treatmentId } }),
    ]);
    if (!patient) throw new NotFoundException(`Patient #${dto.patientId} not found`);
    if (!treatment) {
      throw new NotFoundException(`Treatment #${dto.treatmentId} not found`);
    }

    const duration = treatment.durationMinutes;
    const startsAt = dhakaLocalToUtc(dto.date, dto.startLocal);
    if (Number.isNaN(startsAt.getTime())) {
      throw new BadRequestException('Invalid date or startLocal');
    }
    const endsAt = new Date(startsAt.getTime() + duration * 60_000);

    if (startsAt <= new Date()) {
      throw new BadRequestException('Cannot book an appointment in the past');
    }

    const weekday = getDhakaWeekday(dto.date);

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const locked = await tx.$queryRaw<{ id: number; active: boolean }[]>`
            SELECT id, active FROM dentists WHERE id = ${dto.dentistId} FOR UPDATE
          `;
          if (locked.length === 0 || !locked[0].active) {
            throw new NotFoundException(`Dentist #${dto.dentistId} not found`);
          }

          const wh = await tx.workingHour.findUnique({
            where: {
              dentistId_weekday: { dentistId: dto.dentistId, weekday },
            },
          });
          this.assertFitsWorkingHour(wh, startsAt, endsAt);

          const overlap = await tx.appointment.findFirst({
            where: {
              dentistId: dto.dentistId,
              status: { not: AppointmentStatus.CANCELLED },
              startsAt: { lt: endsAt },
              endsAt: { gt: startsAt },
            },
            select: { id: true },
          });
          if (overlap) {
            throw new ConflictException({
              code: 'SLOT_CONFLICT',
              message:
                'That time was just booked. Choose another free slot.',
            });
          }

          return tx.appointment.create({
            data: {
              patientId: dto.patientId,
              dentistId: dto.dentistId,
              treatmentId: dto.treatmentId,
              startsAt,
              endsAt,
              durationMinutesSnapshot: duration,
              status: AppointmentStatus.BOOKED,
            },
            include: {
              patient: { select: { id: true, fullName: true, phone: true } },
              dentist: { select: { id: true, displayName: true } },
              treatment: { select: { id: true, name: true } },
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (err) {
      if (isPgExclusionViolation(err)) {
        throw new ConflictException({
          code: 'SLOT_CONFLICT',
          message: 'That time was just booked. Choose another free slot.',
        });
      }
      throw err;
    }
  }

  async reschedule(id: number, dto: RescheduleAppointmentDto) {
    const existing = await this.prisma.appointment.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Appointment #${id} not found`);
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`
          SELECT id FROM dentists WHERE id = ${existing.dentistId} FOR UPDATE
        `;

        const appt = await tx.appointment.findUnique({ where: { id } });
        if (!appt) throw new NotFoundException(`Appointment #${id} not found`);
        if (appt.status !== AppointmentStatus.BOOKED) {
          throw new BadRequestException(
            'Only booked appointments can be rescheduled',
          );
        }

        let duration = appt.durationMinutesSnapshot;
        let treatmentId = appt.treatmentId;
        if (dto.treatmentId !== undefined) {
          const treatment = await tx.treatment.findUnique({
            where: { id: dto.treatmentId },
          });
          if (!treatment) {
            throw new NotFoundException(
              `Treatment #${dto.treatmentId} not found`,
            );
          }
          duration = treatment.durationMinutes;
          treatmentId = treatment.id;
        }

        const startsAt = dhakaLocalToUtc(dto.date, dto.startLocal);
        if (Number.isNaN(startsAt.getTime())) {
          throw new BadRequestException('Invalid date or startLocal');
        }
        const endsAt = new Date(startsAt.getTime() + duration * 60_000);

        if (startsAt <= new Date()) {
          throw new BadRequestException(
            'Cannot reschedule an appointment to the past',
          );
        }

        const weekday = getDhakaWeekday(dto.date);
        const wh = await tx.workingHour.findUnique({
          where: {
            dentistId_weekday: { dentistId: appt.dentistId, weekday },
          },
        });
        this.assertFitsWorkingHour(wh, startsAt, endsAt);

        const overlap = await tx.appointment.findFirst({
          where: {
            id: { not: appt.id },
            dentistId: appt.dentistId,
            status: { not: AppointmentStatus.CANCELLED },
            startsAt: { lt: endsAt },
            endsAt: { gt: startsAt },
          },
          select: { id: true },
        });
        if (overlap) {
          throw new ConflictException({
            code: 'SLOT_CONFLICT',
            message: 'That time is already occupied. Choose another free slot.',
          });
        }

        return tx.appointment.update({
          where: { id: appt.id },
          data: {
            startsAt,
            endsAt,
            treatmentId,
            durationMinutesSnapshot: duration,
          },
          include: {
            patient: { select: { id: true, fullName: true, phone: true } },
            dentist: { select: { id: true, displayName: true } },
            treatment: { select: { id: true, name: true } },
          },
        });
      });
    } catch (err) {
      if (isPgExclusionViolation(err)) {
        throw new ConflictException({
          code: 'SLOT_CONFLICT',
          message: 'That time is already occupied. Choose another free slot.',
        });
      }
      throw err;
    }
  }

  async updateStatus(id: number, dto: UpdateStatusDto, user: AuthUser) {
    const existing = await this.prisma.appointment.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Appointment #${id} not found`);
    }

    if (user.role === Role.DENTIST && existing.dentistId !== user.dentistId) {
      throw new ForbiddenException(
        'Dentists can only update their own appointments',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM dentists WHERE id = ${existing.dentistId} FOR UPDATE
      `;

      const appt = await tx.appointment.findUnique({ where: { id } });
      if (!appt) throw new NotFoundException(`Appointment #${id} not found`);

      const allowed = ALLOWED_TRANSITIONS[appt.status];
      if (!allowed.includes(dto.status)) {
        throw new BadRequestException(
          `Invalid status transition from ${appt.status} to ${dto.status}`,
        );
      }

      let reason: string | null = appt.cancellationReason;
      if (dto.status === AppointmentStatus.CANCELLED) {
        const trimmed = dto.cancellationReason?.trim();
        if (!trimmed) {
          throw new BadRequestException(
            'Cancellation reason is required and cannot be blank',
          );
        }
        reason = trimmed;
      }

      return tx.appointment.update({
        where: { id: appt.id },
        data: {
          status: dto.status,
          cancellationReason: reason,
        },
        include: {
          patient: {
            select: {
              id: true,
              fullName: true,
              ...(user.role === Role.RECEPTIONIST ? { phone: true } : {}),
            },
          },
          dentist: { select: { id: true, displayName: true } },
          treatment: { select: { id: true, name: true } },
        },
      });
    });
  }
}
