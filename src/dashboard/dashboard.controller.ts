import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AttendanceService } from '../attendance/attendance.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';

@ApiTags('Dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN_HRD')
@Controller('admin/dashboard')
export class DashboardController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Get('summary')
  getSummary() {
    return this.attendanceService.getTodaySummaryStats();
  }
}
