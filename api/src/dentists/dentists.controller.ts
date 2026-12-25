import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Role } from '../generated/prisma/client.js';
import { DentistsService } from './dentists.service.js';
import { UpdateWorkingHourDto } from './dto/update-working-hours.dto.js';

@Controller('dentists')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DentistsController {
  constructor(private readonly dentistsService: DentistsService) {}

  @Get()
  findAll(@CurrentUser() user: AuthUser) {
    return this.dentistsService.findAllForUser(user);
  }

  @Get(':id/working-hours')
  getWorkingHours(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.dentistsService.getWorkingHours(id, user);
  }

  @Patch(':id/working-hours')
  @Roles(Role.RECEPTIONIST)
  updateWorkingHour(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateWorkingHourDto,
  ) {
    return this.dentistsService.updateWorkingHour(id, dto);
  }
}
