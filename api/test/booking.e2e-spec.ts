import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { dhakaLocalToUtc } from '../src/common/time.util.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// Future Sunday (weekday 0: all 3 seeded dentists work 09:00-17:00, break 12:00-13:00)
const TEST_DATE = '2027-01-10';
// Future Saturday (weekday 6: off day)
const OFF_DATE = '2027-01-09';

describe('Booking & Business Rules (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let recToken: string;
  let dentistAToken: string;
  let dentistAId: number;
  let dentistBId: number;
  let patientId: number;
  let cleaningId: number; // 30 min
  let rootCanalId: number; // 90 min

  async function cleanTestDateAppointments() {
    const start = dhakaLocalToUtc(TEST_DATE, '00:00');
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    await prisma.appointment.deleteMany({
      where: { startsAt: { gte: start, lt: end } },
    });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);

    const recLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'reception@greenleaf.clinic', password: 'ClinicDemo!2026' })
      .expect(200);
    recToken = recLogin.body.accessToken;

    const denALogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'tariq@greenleaf.clinic', password: 'DentistDemo!2026' })
      .expect(200);
    dentistAToken = denALogin.body.accessToken;
    dentistAId = denALogin.body.user.dentistId;

    const dentists = await prisma.dentist.findMany({ orderBy: { id: 'asc' } });
    dentistBId = dentists.find((d) => d.id !== dentistAId)!.id;

    const patient = await prisma.patient.findFirstOrThrow();
    patientId = patient.id;

    const cleaning = await prisma.treatment.findFirstOrThrow({
      where: { durationMinutes: 30 },
    });
    cleaningId = cleaning.id;

    const rootCanal = await prisma.treatment.findFirstOrThrow({
      where: { durationMinutes: 90 },
    });
    rootCanalId = rootCanal.id;
  });

  beforeEach(async () => {
    await cleanTestDateAppointments();
  });

  afterAll(async () => {
    await cleanTestDateAppointments();
    await app.close();
  });

  it('1 & 2. rejects overlapping 10:15 with 409 and accepts adjacent 10:30', async () => {
    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '10:00',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '10:15',
      })
      .expect(409);

    const adj = await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '10:30',
      })
      .expect(201);

    expect(adj.body.endsAt).toBe(dhakaLocalToUtc(TEST_DATE, '11:00').toISOString());
  });

  it('3. two simultaneous requests for same slot create exactly one appointment (201 + 409)', async () => {
    const payload = {
      patientId,
      dentistId: dentistAId,
      treatmentId: cleaningId,
      date: TEST_DATE,
      startLocal: '14:00',
    };

    const responses = await Promise.all([
      request(app.getHttpServer())
        .post('/appointments')
        .set('Authorization', `Bearer ${recToken}`)
        .send(payload),
      request(app.getHttpServer())
        .post('/appointments')
        .set('Authorization', `Bearer ${recToken}`)
        .send(payload),
    ]);

    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);

    const count = await prisma.appointment.count({
      where: {
        dentistId: dentistAId,
        startsAt: dhakaLocalToUtc(TEST_DATE, '14:00'),
        status: { not: 'CANCELLED' },
      },
    });
    expect(count).toBe(1);
  });

  it('4. allows same time on different dentists', async () => {
    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '09:00',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistBId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '09:00',
      })
      .expect(201);
  });

  it('5. rejects past, off-day, out-of-shift, break-crossing, and allows exact break edges', async () => {
    // Past
    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: '2025-01-01',
        startLocal: '10:00',
      })
      .expect(400);

    // Off-day (Saturday)
    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: OFF_DATE,
        startLocal: '10:00',
      })
      .expect(400);

    // Before shift & beyond shift
    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '08:45',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '16:45',
      })
      .expect(400);

    // Crossing break 12:00-13:00
    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '11:45',
      })
      .expect(400);

    // Exact break edges 11:30-12:00 and 13:00-13:30 allowed
    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '11:30',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '13:00',
      })
      .expect(201);
  });

  it('6. 90-min availability excludes break-crossing slots and rejects unknown DTO fields', async () => {
    const avail = await request(app.getHttpServer())
      .get(`/availability?dentistId=${dentistAId}&date=${TEST_DATE}&treatmentId=${rootCanalId}`)
      .set('Authorization', `Bearer ${recToken}`)
      .expect(200);

    const starts = avail.body.slots.map((s: { startLocal: string }) => s.startLocal);
    // 10:45 + 90m = 12:15 (crosses break 12:00-13:00) -> must not be present
    expect(starts).not.toContain('10:45');
    expect(starts).toContain('10:30'); // 10:30-12:00 exact edge

    // Reject client-forced durationMinutes
    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '15:00',
        durationMinutes: 5,
      })
      .expect(400);
  });

  it('7 & 8. enforces status transitions, cancellation reason, slot release, and NO_SHOW terminal', async () => {
    const created = await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '15:00',
      })
      .expect(201);

    const id = created.body.id;

    // Cannot jump BOOKED -> COMPLETED
    await request(app.getHttpServer())
      .patch(`/appointments/${id}/status`)
      .set('Authorization', `Bearer ${recToken}`)
      .send({ status: 'COMPLETED' })
      .expect(400);

    // BOOKED -> CHECKED_IN -> COMPLETED
    await request(app.getHttpServer())
      .patch(`/appointments/${id}/status`)
      .set('Authorization', `Bearer ${dentistAToken}`)
      .send({ status: 'CHECKED_IN' })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/appointments/${id}/status`)
      .set('Authorization', `Bearer ${dentistAToken}`)
      .send({ status: 'COMPLETED' })
      .expect(200);

    // Cannot reopen COMPLETED -> BOOKED
    await request(app.getHttpServer())
      .patch(`/appointments/${id}/status`)
      .set('Authorization', `Bearer ${recToken}`)
      .send({ status: 'BOOKED' })
      .expect(400);

    // Cancel requires non-blank reason & frees slot
    const toCancel = await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '16:00',
      })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/appointments/${toCancel.body.id}/status`)
      .set('Authorization', `Bearer ${recToken}`)
      .send({ status: 'CANCELLED', cancellationReason: '   ' })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/appointments/${toCancel.body.id}/status`)
      .set('Authorization', `Bearer ${recToken}`)
      .send({ status: 'CANCELLED', cancellationReason: 'Patient called ahead' })
      .expect(200);

    // Slot 16:00 is now free again!
    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '16:00',
      })
      .expect(201);
  });

  it('9. reschedule conflict preserves original appointment; dentist cannot reschedule', async () => {
    const a1 = await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '09:00',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '10:00',
      })
      .expect(201);

    // Dentist cannot reschedule
    await request(app.getHttpServer())
      .patch(`/appointments/${a1.body.id}/reschedule`)
      .set('Authorization', `Bearer ${dentistAToken}`)
      .send({ date: TEST_DATE, startLocal: '11:00' })
      .expect(403);

    // Conflict reschedule to 10:00 -> 409, original stays at 09:00
    await request(app.getHttpServer())
      .patch(`/appointments/${a1.body.id}/reschedule`)
      .set('Authorization', `Bearer ${recToken}`)
      .send({ date: TEST_DATE, startLocal: '10:00' })
      .expect(409);

    const unchanged = await prisma.appointment.findUniqueOrThrow({
      where: { id: a1.body.id },
    });
    expect(unchanged.startsAt.toISOString()).toBe(
      dhakaLocalToUtc(TEST_DATE, '09:00').toISOString(),
    );
  });

  it('10 & 11 & 12. enforces dentist ownership, patient CRUD/search, and working-hour conflict', async () => {
    // Dentist A cannot view Dentist B schedule or list patients
    await request(app.getHttpServer())
      .get(`/appointments?date=${TEST_DATE}&dentistId=${dentistBId}`)
      .set('Authorization', `Bearer ${dentistAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/patients')
      .set('Authorization', `Bearer ${dentistAToken}`)
      .expect(403);

    // Patient search by normalized phone
    const search = await request(app.getHttpServer())
      .get('/patients?search=01700-000101')
      .set('Authorization', `Bearer ${recToken}`)
      .expect(200);
    expect(search.body.length).toBeGreaterThanOrEqual(1);

    // Working hours conflict check: book at 16:00-16:30, then try shrinking Sunday endLocal to 15:00 -> 409
    await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId,
        dentistId: dentistAId,
        treatmentId: cleaningId,
        date: TEST_DATE,
        startLocal: '16:00',
      })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/dentists/${dentistAId}/working-hours`)
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        weekday: 0,
        isWorking: true,
        startLocal: '09:00',
        endLocal: '15:00',
        breakStartLocal: '12:00',
        breakEndLocal: '13:00',
      })
      .expect(409);
  });
});
