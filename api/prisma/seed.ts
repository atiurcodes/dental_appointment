import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcryptjs';
import {
  AppointmentStatus,
  PrismaClient,
  Role,
} from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL!,
  }),
});

function timeUtc(hhmm: string): Date {
  return new Date(`1970-01-01T${hhmm}:00.000Z`);
}

function dhakaToUtc(dateStr: string, hhmm: string): Date {
  return new Date(`${dateStr}T${hhmm}:00+06:00`);
}

async function main() {
  const recHash = await bcrypt.hash('ClinicDemo!2026', 10);
  const denHash = await bcrypt.hash('DentistDemo!2026', 10);

  // 1. Dentists (idempotent by displayName check)
  const dentistSpecs = [
    { displayName: 'Dr. Tariq Hasan', specialty: 'General Dentistry' },
    { displayName: 'Dr. Nadia Karim', specialty: 'Endodontics' },
    { displayName: 'Dr. Farhan Ahmed', specialty: 'Orthodontics' },
  ];

  const dentists = [];
  for (const spec of dentistSpecs) {
    let d = await prisma.dentist.findFirst({
      where: { displayName: spec.displayName },
    });
    if (!d) {
      d = await prisma.dentist.create({ data: spec });
    }
    dentists.push(d);
  }

  // 2. Users (Receptionist + 3 Dentists)
  await prisma.user.upsert({
    where: { email: 'reception@greenleaf.clinic' },
    update: { passwordHash: recHash, role: Role.RECEPTIONIST, dentistId: null },
    create: {
      email: 'reception@greenleaf.clinic',
      passwordHash: recHash,
      role: Role.RECEPTIONIST,
    },
  });

  const dentistEmails = [
    'tariq@greenleaf.clinic',
    'nadia@greenleaf.clinic',
    'farhan@greenleaf.clinic',
  ];
  for (let i = 0; i < dentists.length; i++) {
    await prisma.user.upsert({
      where: { email: dentistEmails[i] },
      update: {
        passwordHash: denHash,
        role: Role.DENTIST,
        dentistId: dentists[i].id,
      },
      create: {
        email: dentistEmails[i],
        passwordHash: denHash,
        role: Role.DENTIST,
        dentistId: dentists[i].id,
      },
    });
  }

  // 3. Working hours: Sunday (0) .. Friday (5) 09:00-17:00 with 12:00-13:00 break; Saturday (6) off
  for (const d of dentists) {
    for (let weekday = 0; weekday <= 5; weekday++) {
      await prisma.workingHour.upsert({
        where: { dentistId_weekday: { dentistId: d.id, weekday } },
        update: {
          startLocal: timeUtc('09:00'),
          endLocal: timeUtc('17:00'),
          breakStartLocal: timeUtc('12:00'),
          breakEndLocal: timeUtc('13:00'),
        },
        create: {
          dentistId: d.id,
          weekday,
          startLocal: timeUtc('09:00'),
          endLocal: timeUtc('17:00'),
          breakStartLocal: timeUtc('12:00'),
          breakEndLocal: timeUtc('13:00'),
        },
      });
    }
  }

  // 4. Treatments
  const treatmentSpecs = [
    { name: 'Dental Cleaning', durationMinutes: 30 },
    { name: 'Check-up & Consultation', durationMinutes: 30 },
    { name: 'Composite Filling', durationMinutes: 45 },
    { name: 'Crown Fitting', durationMinutes: 60 },
    { name: 'Root Canal', durationMinutes: 90 },
  ];

  const treatments = [];
  for (const t of treatmentSpecs) {
    const tr = await prisma.treatment.upsert({
      where: { name: t.name },
      update: { durationMinutes: t.durationMinutes },
      create: t,
    });
    treatments.push(tr);
  }

  // 5. Synthetic Patients
  const patientSpecs = [
    { fullName: 'Amina Rahman', phone: '01700000101', notes: 'Prefers morning slots' },
    { fullName: 'Rafiqul Islam', phone: '01700000102', notes: 'Sensitive gums' },
    { fullName: 'Tasnim Chowdhury', phone: '01700000103', notes: null },
    { fullName: 'Mahmudul Hasan', phone: '01700000104', notes: 'Follow-up patient' },
    { fullName: 'Sabina Yasmin', phone: '01700000105', notes: null },
    { fullName: 'Kamrul Haque', phone: '01700000106', notes: 'Weekend unavailable' },
  ];

  const patients = [];
  for (const p of patientSpecs) {
    let existing = await prisma.patient.findFirst({ where: { phone: p.phone } });
    if (!existing) {
      existing = await prisma.patient.create({ data: p });
    }
    patients.push(existing);
  }

  // 6. Sample appointments (only seed if appointments table is empty)
  const existingCount = await prisma.appointment.count();
  if (existingCount === 0) {
    const today = '2026-12-25';
    const yesterday = '2026-12-24';
    const tomorrow = '2026-12-27'; // Sunday (since Saturday is off)

    const cleaning = treatments[0];
    const checkup = treatments[1];
    const filling = treatments[2];
    const rootCanal = treatments[4];

    const seeds = [
      {
        patientId: patients[0].id,
        dentistId: dentists[0].id,
        treatmentId: checkup.id,
        startsAt: dhakaToUtc(yesterday, '10:00'),
        endsAt: dhakaToUtc(yesterday, '10:30'),
        durationMinutesSnapshot: checkup.durationMinutes,
        status: AppointmentStatus.COMPLETED,
      },
      {
        patientId: patients[0].id,
        dentistId: dentists[0].id,
        treatmentId: cleaning.id,
        startsAt: dhakaToUtc(today, '09:30'),
        endsAt: dhakaToUtc(today, '10:00'),
        durationMinutesSnapshot: cleaning.durationMinutes,
        status: AppointmentStatus.CHECKED_IN,
      },
      {
        patientId: patients[1].id,
        dentistId: dentists[0].id,
        treatmentId: filling.id,
        startsAt: dhakaToUtc(today, '10:30'),
        endsAt: dhakaToUtc(today, '11:15'),
        durationMinutesSnapshot: filling.durationMinutes,
        status: AppointmentStatus.BOOKED,
      },
      {
        patientId: patients[2].id,
        dentistId: dentists[1].id,
        treatmentId: rootCanal.id,
        startsAt: dhakaToUtc(today, '10:00'),
        endsAt: dhakaToUtc(today, '11:30'),
        durationMinutesSnapshot: rootCanal.durationMinutes,
        status: AppointmentStatus.BOOKED,
      },
      {
        patientId: patients[3].id,
        dentistId: dentists[2].id,
        treatmentId: cleaning.id,
        startsAt: dhakaToUtc(today, '13:30'),
        endsAt: dhakaToUtc(today, '14:00'),
        durationMinutesSnapshot: cleaning.durationMinutes,
        status: AppointmentStatus.BOOKED,
      },
      {
        patientId: patients[4].id,
        dentistId: dentists[1].id,
        treatmentId: checkup.id,
        startsAt: dhakaToUtc(tomorrow, '10:00'),
        endsAt: dhakaToUtc(tomorrow, '10:30'),
        durationMinutesSnapshot: checkup.durationMinutes,
        status: AppointmentStatus.BOOKED,
      },
    ];

    for (const s of seeds) {
      await prisma.appointment.create({ data: s });
    }
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
