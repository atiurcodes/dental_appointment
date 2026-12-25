import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';

describe('Auth (e2e)', () => {
  let app: INestApplication;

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
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects unauthenticated GET /auth/me with 401', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);
  });

  it('rejects invalid password with 401', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'reception@greenleaf.clinic', password: 'wrong-password' })
      .expect(401);
  });

  it('logs in receptionist and returns profile on /auth/me without passwordHash', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'reception@greenleaf.clinic', password: 'ClinicDemo!2026' })
      .expect(200);

    expect(res.body.accessToken).toBeTypeOf('string');
    expect(res.body.user.role).toBe('RECEPTIONIST');
    expect(res.body.user.passwordHash).toBeUndefined();

    const meRes = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(200);

    expect(meRes.body.user.email).toBe('reception@greenleaf.clinic');
    expect(meRes.body.user.role).toBe('RECEPTIONIST');
  });

  it('logs in dentist with dentistId attached', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'tariq@greenleaf.clinic', password: 'DentistDemo!2026' })
      .expect(200);

    expect(res.body.user.role).toBe('DENTIST');
    expect(res.body.user.dentistId).toBeTypeOf('number');
  });
});
