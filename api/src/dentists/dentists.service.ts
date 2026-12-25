import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/decorators/current-user.decorator.js';
import {
  hhmmToMinutes,
  hhmmToTimeDate,
  intervalsOverlap,
  timeDateToHhmm,
  utcToDhakaParts,
} from '../common/time.util.js';
import { AppointmentStatus, Role } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UpdateWorkingHourDto } from './dto/update-working-hours.dto.js';

@Injectable()
export class DentistsService {
  constructor(private readonly prisma: PrismaService) {}

  private formatWorkingHour(wh: {
    id: number;
    dentistId: number;
    weekday: number;
    startLocal: Date;
    endLocal: Date;
    breakStartLocal: Date | null;
    breakEndLocal: Date | null;
  }) {
    return {
      id: wh.id,
      dentistId: wh.dentistId,
      weekday: wh.weekday,
      startLocal: timeDateToHhmm(wh.startLocal)!,
      endLocal: timeDateToHhmm(wh.endLocal)!,
      breakStartLocal: timeDateToHhmm(wh.breakStartLocal),
      breakEndLocal: timeDateToHhmm(wh.breakEndLocal),
    };
  }

  async findAllForUser(user: AuthUser) {
    const where =
      user.role === Role.DENTIST
        ? { id: user.dentistId ?? -1, active: true }
        : { active: true };

    const dentists = await this.prisma.dentist.findMany({
      where,
      include: { workingHours: { orderBy: { weekday: 'asc' } } },
      orderBy: { id: 'asc' },
    });

    return dentists.map((d) => ({
      id: d.id,
      displayName: d.displayName,
      specialty: d.specialty,
      active: d.active,
      workingHours: d.workingHours.map((w) => this.formatWorkingHour(w)),
    }));
  }

  async getWorkingHours(dentistId: number, user: AuthUser) {
    if (user.role === Role.DENTIST && user.dentistId !== dentistId) {
      throw new ForbiddenException(
        'Dentists can only view their own working hours',
      );
    }

    const dentist = await this.prisma.dentist.findUnique({
      where: { id: dentistId },
      include: { workingHours: { orderBy: { weekday: 'asc' } } },
    });
    if (!dentist) {
      throw new NotFoundException(`Dentist #${dentistId} not found`);
    }

    return dentist.workingHours.map((w) => this.formatWorkingHour(w));
  }

  async updateWorkingHour(dentistId: number, dto: UpdateWorkingHourDto) {
    const isWorking = dto.isWorking ?? true;

    if (isWorking) {
      if (!dto.startLocal || !dto.endLocal) {
        throw new BadRequestException(
          'startLocal and endLocal are required when working',
        );
      }
      const startMin = hhmmToMinutes(dto.startLocal);
      const endMin = hhmmToMinutes(dto.endLocal);
      if (startMin >= endMin) {
        throw new BadRequestException('startLocal must be before endLocal');
      }
      const hasBreakStart = !!dto.breakStartLocal;
      const hasBreakEnd = !!dto.breakEndLocal;
      if (hasBreakStart !== hasBreakEnd) {
        throw new BadRequestException(
          'Provide both breakStartLocal and breakEndLocal, or neither',
        );
      }
      if (dto.breakStartLocal && dto.breakEndLocal) {
        const bStart = hhmmToMinutes(dto.breakStartLocal);
        const bEnd = hhmmToMinutes(dto.breakEndLocal);
        if (bStart >= bEnd || bStart < startMin || bEnd > endMin) {
          throw new BadRequestException(
            'Break must be inside working hours with breakStart < breakEnd',
          );
        }
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: number }[]>`
        SELECT id FROM dentists WHERE id = ${dentistId} FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException(`Dentist #${dentistId} not found`);
      }

      const now = new Date();
      const futureAppointments = await tx.appointment.findMany({
        where: {
          dentistId,
          endsAt: { gt: now },
          status: { not: AppointmentStatus.CANCELLED },
        },
        select: { id: true, startsAt: true, endsAt: true },
      });

      const onWeekday = futureAppointments.filter(
        (a) => utcToDhakaParts(a.startsAt).weekday === dto.weekday,
      );

      if (!isWorking) {
        if (onWeekday.length > 0) {
          throw new ConflictException({
            code: 'WORKING_HOURS_CONFLICT',
            message:
              'Cannot mark day off because future appointments exist on this weekday',
          });
        }
        await tx.workingHour.deleteMany({
          where: { dentistId, weekday: dto.weekday },
        });
        return { dentistId, weekday: dto.weekday, isWorking: false };
      }

      const startMin = hhmmToMinutes(dto.startLocal!);
      const endMin = hhmmToMinutes(dto.endLocal!);
      const bStart = dto.breakStartLocal
        ? hhmmToMinutes(dto.breakStartLocal)
        : null;
      const bEnd = dto.breakEndLocal ? hhmmToMinutes(dto.breakEndLocal) : null;

      for (const appt of onWeekday) {
        const s = utcToDhakaParts(appt.startsAt).minutes;
        const e = utcToDhakaParts(appt.endsAt).minutes;
        if (s < startMin || e > endMin) {
          throw new ConflictException({
            code: 'WORKING_HOURS_CONFLICT',
            message:
              'New working hours exclude an existing future appointment',
          });
        }
        if (
          bStart !== null &&
          bEnd !== null &&
          intervalsOverlap(s, e, bStart, bEnd)
        ) {
          throw new ConflictException({
            code: 'WORKING_HOURS_CONFLICT',
            message: 'New break overlaps an existing future appointment',
          });
        }
      }

      const saved = await tx.workingHour.upsert({
        where: { dentistId_weekday: { dentistId, weekday: dto.weekday } },
        update: {
          startLocal: hhmmToTimeDate(dto.startLocal!),
          endLocal: hhmmToTimeDate(dto.endLocal!),
          breakStartLocal: dto.breakStartLocal
            ? hhmmToTimeDate(dto.breakStartLocal)
            : null,
          breakEndLocal: dto.breakEndLocal
            ? hhmmToTimeDate(dto.breakEndLocal)
            : null,
        },
        create: {
          dentistId,
          weekday: dto.weekday,
          startLocal: hhmmToTimeDate(dto.startLocal!),
          endLocal: hhmmToTimeDate(dto.endLocal!),
          breakStartLocal: dto.breakStartLocal
            ? hhmmToTimeDate(dto.breakStartLocal)
            : null,
          breakEndLocal: dto.breakEndLocal
            ? hhmmToTimeDate(dto.breakEndLocal)
            : null,
        },
      });

      return this.formatWorkingHour(saved);
    });
  }
}
