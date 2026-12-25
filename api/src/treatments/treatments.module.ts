import { Controller, Get, Module, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('treatments')
@UseGuards(JwtAuthGuard)
class TreatmentsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  findAll() {
    return this.prisma.treatment.findMany({
      orderBy: { durationMinutes: 'asc' },
    });
  }
}

@Module({
  controllers: [TreatmentsController],
})
export class TreatmentsModule {}
