import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreatePatientDto } from './dto/create-patient.dto.js';
import { UpdatePatientDto } from './dto/update-patient.dto.js';

@Injectable()
export class PatientsService {
  constructor(private readonly prisma: PrismaService) {}

  async search(term: string) {
    const q = term.trim();
    const normalizedPhone = q.replace(/[\s-]/g, '');

    return this.prisma.patient.findMany({
      where: q
        ? {
            OR: [
              { fullName: { contains: q, mode: 'insensitive' } },
              { phone: { contains: normalizedPhone || q } },
            ],
          }
        : undefined,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async create(dto: CreatePatientDto) {
    return this.prisma.patient.create({
      data: {
        fullName: dto.fullName.trim(),
        phone: dto.phone.trim().replace(/[\s-]/g, ''),
        notes: dto.notes?.trim() || null,
      },
    });
  }

  async update(id: number, dto: UpdatePatientDto) {
    const existing = await this.prisma.patient.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Patient #${id} not found`);
    }

    return this.prisma.patient.update({
      where: { id },
      data: {
        fullName: dto.fullName !== undefined ? dto.fullName.trim() : undefined,
        phone:
          dto.phone !== undefined
            ? dto.phone.trim().replace(/[\s-]/g, '')
            : undefined,
        notes:
          dto.notes !== undefined ? dto.notes.trim() || null : undefined,
      },
    });
  }

  async getAppointmentsHistory(id: number) {
    const patient = await this.prisma.patient.findUnique({ where: { id } });
    if (!patient) {
      throw new NotFoundException(`Patient #${id} not found`);
    }

    const now = new Date();
    const all = await this.prisma.appointment.findMany({
      where: { patientId: id },
      include: {
        dentist: { select: { id: true, displayName: true } },
        treatment: { select: { id: true, name: true } },
      },
      orderBy: { startsAt: 'asc' },
    });

    const past = all.filter((a) => a.startsAt < now).reverse();
    const upcoming = all.filter((a) => a.startsAt >= now);

    return { patient, past, upcoming };
  }
}
