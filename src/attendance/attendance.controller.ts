import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { Response } from 'express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ApprovalStatus } from '../entities/attendance.entity';
import { AttendanceService, EventType } from './attendance.service';

class ReviewDto {
  @IsIn(['CHECK_IN', 'CHECK_OUT'])
  type: EventType;

  @IsIn(['APPROVED', 'REJECTED'])
  decision: 'APPROVED' | 'REJECTED';

  @IsOptional()
  @IsString()
  note?: string;
}

class BulkApproveItemDto {
  @IsString()
  attendanceId: string;

  @IsIn(['CHECK_IN', 'CHECK_OUT'])
  type: EventType;
}

class BulkApproveDto {
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => BulkApproveItemDto)
  items: BulkApproveItemDto[];
}

class AdminAttendanceQueryDto {
  @IsOptional()
  @IsString()
  startDate?: string;

  @IsOptional()
  @IsString()
  endDate?: string;

  @IsOptional()
  @IsString()
  employeeId?: string;

  @IsOptional()
  @IsIn(['PENDING', 'APPROVED', 'REJECTED'])
  status?: ApprovalStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;
}

@ApiTags('Attendance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Roles('EMPLOYEE')
  @Get('attendance/today')
  getToday(@Request() req: any) {
    return this.attendanceService.getToday(req.user.id);
  }

  @Roles('EMPLOYEE')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('photo', {
      storage: memoryStorage(),
      limits: { fileSize: 4 * 1024 * 1024 },
    }),
  )
  @Post('attendance/check-in')
  checkIn(
    @Request() req: any,
    @UploadedFile() file: Express.Multer.File,
    @Body('note') note?: string,
  ) {
    return this.attendanceService.checkIn(req.user.id, file, note);
  }

  @Roles('EMPLOYEE')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('photo', {
      storage: memoryStorage(),
      limits: { fileSize: 4 * 1024 * 1024 },
    }),
  )
  @Post('attendance/check-out')
  checkOut(
    @Request() req: any,
    @UploadedFile() file: Express.Multer.File,
    @Body('note') note?: string,
  ) {
    return this.attendanceService.checkOut(req.user.id, file, note);
  }

  @Roles('EMPLOYEE')
  @Get('attendance/me')
  getMyMonth(@Request() req: any, @Query('month') month?: string) {
    return this.attendanceService.getMyMonth(req.user.id, month);
  }

  // ================= ADMIN HRD =================

  @Roles('ADMIN_HRD')
  @Get('admin/approvals/summary')
  getApprovalsSummary() {
    return this.attendanceService.getApprovalsSummary();
  }

  @Roles('ADMIN_HRD')
  @Get('admin/approvals')
  getPendingApprovals(
    @Query('type') type?: 'ALL' | EventType,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('employeeId') employeeId?: string,
    @Query('department') department?: string,
  ) {
    return this.attendanceService.getPendingApprovals({
      type,
      dateFrom,
      dateTo,
      employeeId,
      department,
    });
  }

  @Roles('ADMIN_HRD')
  @Post('admin/approvals/bulk-approve')
  bulkApprove(@Request() req: any, @Body() dto: BulkApproveDto) {
    return this.attendanceService.bulkApproveEvents(dto.items, req.user.id);
  }

  @Roles('ADMIN_HRD')
  @Get('admin/attendance')
  findAllAdmin(@Query() query: AdminAttendanceQueryDto) {
    return this.attendanceService.findAllAdmin(query);
  }

  @Roles('ADMIN_HRD')
  @Get('admin/attendance/calendar')
  getAdminCalendar(@Query('month') month?: string) {
    return this.attendanceService.getAdminCalendar(month);
  }

  @Roles('ADMIN_HRD')
  @Get('admin/attendance/day/:date')
  getAdminDayDetail(@Param('date') date: string) {
    return this.attendanceService.getAdminDayDetail(date);
  }

  @Roles('ADMIN_HRD')
  @Get('admin/attendance/export')
  async exportAttendances(
    @Res() res: Response,
    @Query('format') format: 'xlsx' | 'csv' = 'xlsx',
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('status') status?: ApprovalStatus,
  ) {
    const result = await this.attendanceService.exportAttendances(format, {
      startDate,
      endDate,
      status,
    });
    res.setHeader('Content-Type', result.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`,
    );
    res.send(result.buffer);
  }

  @Roles('ADMIN_HRD')
  @Get('admin/attendance/:id')
  findOneAdmin(@Param('id') id: string) {
    return this.attendanceService.findOneAdmin(id);
  }

  @Roles('ADMIN_HRD')
  @Patch('admin/attendance/:id/review')
  review(
    @Param('id') id: string,
    @Request() req: any,
    @Body() dto: ReviewDto,
  ) {
    return this.attendanceService.review(
      id,
      req.user.id,
      dto.type,
      dto.decision,
      dto.note,
    );
  }
}
