import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Role } from '../generated/prisma/client.js';
import { AppointmentsService } from './appointments.service.js';
import { CreateAppointmentDto } from './dto/create-appointment.dto.js';
import { RescheduleAppointmentDto } from './dto/reschedule-appointment.dto.js';
import { UpdateStatusDto } from './dto/update-status.dto.js';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Get('availability')
  getAvailability(
    @Query('dentistId', ParseIntPipe) dentistId: number,
    @Query('date') date: string,
    @Query('treatmentId', ParseIntPipe) treatmentId: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.appointmentsService.getAvailability(
      dentistId,
      date,
      treatmentId,
      user,
    );
  }

  @Get('appointments')
  findForDay(
    @Query('date') date: string,
    @Query('dentistId') dentistIdRaw: string | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    const dentistId =
      dentistIdRaw !== undefined && dentistIdRaw !== ''
        ? Number(dentistIdRaw)
        : undefined;
    return this.appointmentsService.findForDay(date, dentistId, user);
  }

  @Post('appointments')
  @Roles(Role.RECEPTIONIST)
  create(@Body() dto: CreateAppointmentDto) {
    return this.appointmentsService.create(dto);
  }

  @Patch('appointments/:id/reschedule')
  @Roles(Role.RECEPTIONIST)
  reschedule(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RescheduleAppointmentDto,
  ) {
    return this.appointmentsService.reschedule(id, dto);
  }

  @Patch('appointments/:id/status')
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.appointmentsService.updateStatus(id, dto, user);
  }
}
