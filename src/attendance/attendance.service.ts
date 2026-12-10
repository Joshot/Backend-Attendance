import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as ExcelJS from 'exceljs';
import { Between, Repository } from 'typeorm';
import {
  formatWibDate,
  getWibDayOfWeek,
  getWibNow,
  getWibTimeMinutes,
  parseTimeToMinutes,
} from '../common/utils/wib.util';
import { EmployeesService } from '../employees/employees.service';
import { ApprovalStatus, Attendance } from '../entities/attendance.entity';
import { SettingsService } from '../settings/settings.service';
import { StorageService } from '../storage/storage.service';

export type DayStatus =
  | 'APPROVED'
  | 'PENDING'
  | 'REJECTED'
  | 'INCOMPLETE'
  | 'ABSENT'
  | 'NOT_YET'
  | 'HOLIDAY'
  | 'FUTURE';

export type EventType = 'CHECK_IN' | 'CHECK_OUT';

@Injectable()
export class AttendanceService {
  constructor(
    @InjectRepository(Attendance)
    private readonly attendanceRepo: Repository<Attendance>,
    private readonly storageService: StorageService,
    private readonly settingsService: SettingsService,
    private readonly employeesService: EmployeesService,
  ) {}

  private async attachSignedUrls(att: Attendance) {
    const [checkInPhotoUrl, checkOutPhotoUrl] = await Promise.all([
      this.storageService.getSignedUrl(att.checkInPhotoPath),
      this.storageService.getSignedUrl(att.checkOutPhotoPath),
    ]);
    return {
      ...att,
      checkInPhotoUrl,
      checkOutPhotoUrl,
      checkInStatus: att.checkInApprovalStatus,
      checkOutStatus: att.checkOutApprovalStatus,
    };
  }

  private computeCombinedApprovalStatus(att: Attendance): ApprovalStatus {
    const inStatus = att.checkInApprovalStatus;
    const outStatus = att.checkOutAt ? att.checkOutApprovalStatus : null;

    if (inStatus === 'REJECTED' || outStatus === 'REJECTED') return 'REJECTED';
    if (inStatus === 'PENDING' || outStatus === 'PENDING') return 'PENDING';
    return 'APPROVED';
  }

  private computeDayStatus(
    att: Attendance | undefined,
    dateStr: string,
    todayStr: string,
    isWorkingDay: boolean,
    isHoliday: boolean,
  ): DayStatus {
    if (!att) {
      if (dateStr > todayStr) return 'FUTURE';
      if (isHoliday || !isWorkingDay) return 'HOLIDAY';
      if (dateStr === todayStr) return 'NOT_YET';
      return 'ABSENT';
    }

    const inStatus = att.checkInApprovalStatus;
    const outStatus = att.checkOutAt ? att.checkOutApprovalStatus : null;

    if (inStatus === 'REJECTED' || outStatus === 'REJECTED') return 'REJECTED';
    if (inStatus === 'PENDING' || outStatus === 'PENDING') return 'PENDING';
    if (inStatus === 'APPROVED' && !att.checkOutAt) return 'INCOMPLETE';
    return 'APPROVED';
  }

  async getToday(employeeId: string) {
    const todayStr = formatWibDate(getWibNow());
    const record = await this.attendanceRepo.findOne({
      where: { employeeId, attendanceDate: todayStr },
    });
    if (!record) return null;
    return this.attachSignedUrls(record);
  }

  async checkIn(
    employeeId: string,
    file: Express.Multer.File,
    note?: string,
  ) {
    const now = getWibNow();
    const todayStr = formatWibDate(now);

    const existing = await this.attendanceRepo.findOne({
      where: { employeeId, attendanceDate: todayStr },
    });
    if (existing && existing.checkInAt) {
      throw new ConflictException('Anda sudah melakukan check-in hari ini.');
    }

    const photoPath = await this.storageService.uploadAttendancePhoto(
      file,
      employeeId,
      todayStr,
      'check-in',
    );

    const settings = await this.settingsService.getWorkSettings();
    const nowMinutes = getWibTimeMinutes(now);
    const startMinutes = parseTimeToMinutes(settings.workStartTime);
    const isLate = nowMinutes > startMinutes + settings.lateToleranceMinutes;

    const record =
      existing ??
      this.attendanceRepo.create({
        employeeId,
        attendanceDate: todayStr,
        approvalStatus: 'PENDING',
        checkInApprovalStatus: 'PENDING',
      });

    record.checkInAt = now;
    record.checkInPhotoPath = photoPath;
    record.checkInNote = note?.trim() || null;
    record.isLate = isLate;
    record.checkInApprovalStatus = 'PENDING';
    record.approvalStatus = 'PENDING';

    const saved = await this.attendanceRepo.save(record);
    return this.attachSignedUrls(saved);
  }

  async checkOut(
    employeeId: string,
    file: Express.Multer.File,
    note?: string,
  ) {
    const now = getWibNow();
    const todayStr = formatWibDate(now);

    const existing = await this.attendanceRepo.findOne({
      where: { employeeId, attendanceDate: todayStr },
    });
    if (!existing || !existing.checkInAt) {
      throw new BadRequestException(
        'Anda belum melakukan check-in hari ini.',
      );
    }
    if (existing.checkOutAt) {
      throw new ConflictException('Anda sudah melakukan check-out hari ini.');
    }

    const photoPath = await this.storageService.uploadAttendancePhoto(
      file,
      employeeId,
      todayStr,
      'check-out',
    );

    const durationMinutes = Math.max(
      0,
      Math.round((now.getTime() - existing.checkInAt.getTime()) / 60000),
    );

    existing.checkOutAt = now;
    existing.checkOutPhotoPath = photoPath;
    existing.checkOutNote = note?.trim() || null;
    existing.workDurationMinutes = durationMinutes;
    existing.checkOutApprovalStatus = 'PENDING';
    existing.approvalStatus = this.computeCombinedApprovalStatus(existing);

    const saved = await this.attendanceRepo.save(existing);
    return this.attachSignedUrls(saved);
  }

  async getMyMonth(employeeId: string, month?: string) {
    const todayStr = formatWibDate(getWibNow());
    const targetMonth = month || todayStr.slice(0, 7);
    const [year, mon] = targetMonth.split('-').map(Number);
    const daysInMonth = new Date(year, mon, 0).getDate();
    const startDate = `${targetMonth}-01`;
    const endDate = `${targetMonth}-${String(daysInMonth).padStart(2, '0')}`;

    const [records, settings, holidays] = await Promise.all([
      this.attendanceRepo.find({
        where: {
          employeeId,
          attendanceDate: Between(startDate, endDate),
        },
        order: { attendanceDate: 'DESC' },
        relations: ['reviewer'],
      }),
      this.settingsService.getWorkSettings(),
      this.settingsService.getHolidays(),
    ]);

    const holidayMap = new Map(holidays.map((h) => [h.holidayDate, h.name]));
    const recordMap = new Map(records.map((r) => [r.attendanceDate, r]));

    const items = await Promise.all(
      records.map((r) => this.attachSignedUrls(r)),
    );

    const calendarDays: Array<{
      date: string;
      dayStatus: DayStatus;
      checkInStatus: ApprovalStatus | null;
      checkOutStatus: ApprovalStatus | null;
      holidayName: string | null;
      isLate: boolean;
      attendanceId: string | null;
    }> = [];

    const summary = {
      present: 0,
      approved: 0,
      pending: 0,
      rejected: 0,
      absent: 0,
      late: 0,
    };

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${targetMonth}-${String(d).padStart(2, '0')}`;
      const dow = getWibDayOfWeek(dateStr);
      const isWorkingDay = settings.workingDays.includes(dow);
      const holidayName = holidayMap.get(dateStr) || null;
      const rec = recordMap.get(dateStr);

      const dayStatus = this.computeDayStatus(
        rec,
        dateStr,
        todayStr,
        isWorkingDay,
        Boolean(holidayName),
      );

      if (rec) {
        if (rec.checkInApprovalStatus !== 'REJECTED') summary.present++;
        if (dayStatus === 'APPROVED') summary.approved++;
        if (dayStatus === 'PENDING') summary.pending++;
        if (dayStatus === 'REJECTED') summary.rejected++;
        if (rec.isLate) summary.late++;
      } else if (dayStatus === 'ABSENT') {
        summary.absent++;
      }

      calendarDays.push({
        date: dateStr,
        dayStatus,
        checkInStatus: rec ? rec.checkInApprovalStatus : null,
        checkOutStatus: rec?.checkOutAt ? rec.checkOutApprovalStatus : null,
        holidayName,
        isLate: rec?.isLate ?? false,
        attendanceId: rec?.id ?? null,
      });
    }

    return {
      month: targetMonth,
      items,
      calendarDays,
      summary,
    };
  }

  async getApprovalsSummary() {
    const [checkIn, checkOut] = await Promise.all([
      this.attendanceRepo
        .createQueryBuilder('att')
        .innerJoin('att.employee', 'emp', "emp.role = 'EMPLOYEE' AND emp.is_active = true")
        .where("att.check_in_approval_status = 'PENDING'")
        .getCount(),
      this.attendanceRepo
        .createQueryBuilder('att')
        .innerJoin('att.employee', 'emp', "emp.role = 'EMPLOYEE' AND emp.is_active = true")
        .where('att.check_out_at IS NOT NULL')
        .andWhere("att.check_out_approval_status = 'PENDING'")
        .getCount(),
    ]);

    return {
      total: checkIn + checkOut,
      checkIn,
      checkOut,
    };
  }

  async getPendingApprovals(params: {
    type?: 'ALL' | EventType;
    dateFrom?: string;
    dateTo?: string;
    employeeId?: string;
    department?: string;
    page?: number;
    limit?: number;
  }) {
    const type = params.type || 'ALL';
    const qb = this.attendanceRepo
      .createQueryBuilder('att')
      .innerJoinAndSelect('att.employee', 'emp', "emp.role = 'EMPLOYEE' AND emp.is_active = true")
      .orderBy('att.attendanceDate', 'DESC')
      .addOrderBy('att.checkInAt', 'DESC');

    if (type === 'CHECK_IN') {
      qb.andWhere("att.check_in_approval_status = 'PENDING'");
    } else if (type === 'CHECK_OUT') {
      qb.andWhere("att.check_out_at IS NOT NULL AND att.check_out_approval_status = 'PENDING'");
    } else {
      qb.andWhere(
        "(att.check_in_approval_status = 'PENDING' OR (att.check_out_at IS NOT NULL AND att.check_out_approval_status = 'PENDING'))",
      );
    }

    if (params.dateFrom) {
      qb.andWhere('att.attendanceDate >= :dateFrom', { dateFrom: params.dateFrom });
    }
    if (params.dateTo) {
      qb.andWhere('att.attendanceDate <= :dateTo', { dateTo: params.dateTo });
    }
    if (params.employeeId) {
      qb.andWhere('att.employeeId = :employeeId', { employeeId: params.employeeId });
    }
    if (params.department) {
      qb.andWhere('emp.department = :department', { department: params.department });
    }

    const rows = await qb.getMany();
    const events: Array<{
      attendanceId: string;
      type: EventType;
      attendanceDate: string;
      eventAt: Date;
      photoUrl: string | null;
      note: string | null;
      isLate: boolean;
      employee: any;
    }> = [];

    for (const r of rows) {
      const withUrls = await this.attachSignedUrls(r);
      if (
        (type === 'ALL' || type === 'CHECK_IN') &&
        r.checkInApprovalStatus === 'PENDING' &&
        r.checkInAt
      ) {
        events.push({
          attendanceId: r.id,
          type: 'CHECK_IN',
          attendanceDate: r.attendanceDate,
          eventAt: r.checkInAt,
          photoUrl: withUrls.checkInPhotoUrl,
          note: r.checkInNote,
          isLate: r.isLate,
          employee: r.employee,
        });
      }
      if (
        (type === 'ALL' || type === 'CHECK_OUT') &&
        r.checkOutApprovalStatus === 'PENDING' &&
        r.checkOutAt
      ) {
        events.push({
          attendanceId: r.id,
          type: 'CHECK_OUT',
          attendanceDate: r.attendanceDate,
          eventAt: r.checkOutAt,
          photoUrl: withUrls.checkOutPhotoUrl,
          note: r.checkOutNote,
          isLate: false,
          employee: r.employee,
        });
      }
    }

    return events;
  }

  async findAllAdmin(params: {
    startDate?: string;
    endDate?: string;
    employeeId?: string;
    status?: ApprovalStatus;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 30));

    const qb = this.attendanceRepo
      .createQueryBuilder('att')
      .innerJoinAndSelect('att.employee', 'emp', "emp.role = 'EMPLOYEE'")
      .leftJoinAndSelect('att.reviewer', 'rev')
      .orderBy('att.attendanceDate', 'DESC')
      .addOrderBy('att.checkInAt', 'DESC');

    if (params.startDate) {
      qb.andWhere('att.attendanceDate >= :startDate', {
        startDate: params.startDate,
      });
    }
    if (params.endDate) {
      qb.andWhere('att.attendanceDate <= :endDate', {
        endDate: params.endDate,
      });
    }
    if (params.employeeId) {
      qb.andWhere('att.employeeId = :employeeId', {
        employeeId: params.employeeId,
      });
    }
    if (params.status) {
      qb.andWhere('att.approvalStatus = :status', { status: params.status });
    }

    const [rows, total] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    const items = await Promise.all(rows.map((r) => this.attachSignedUrls(r)));

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getAdminCalendar(month?: string) {
    const todayStr = formatWibDate(getWibNow());
    const targetMonth = month || todayStr.slice(0, 7);
    const [year, mon] = targetMonth.split('-').map(Number);
    const daysInMonth = new Date(year, mon, 0).getDate();
    const startDate = `${targetMonth}-01`;
    const endDate = `${targetMonth}-${String(daysInMonth).padStart(2, '0')}`;

    const [records, activeCount, settings, holidays] = await Promise.all([
      this.attendanceRepo
        .createQueryBuilder('att')
        .innerJoin('att.employee', 'emp', "emp.role = 'EMPLOYEE'")
        .where('att.attendanceDate BETWEEN :startDate AND :endDate', {
          startDate,
          endDate,
        })
        .getMany(),
      this.employeesService.countActive(),
      this.settingsService.getWorkSettings(),
      this.settingsService.getHolidays(),
    ]);

    const holidayMap = new Map(holidays.map((h) => [h.holidayDate, h.name]));
    const byDate = new Map<string, Attendance[]>();
    for (const r of records) {
      const list = byDate.get(r.attendanceDate) || [];
      list.push(r);
      byDate.set(r.attendanceDate, list);
    }

    const days = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${targetMonth}-${String(d).padStart(2, '0')}`;
      const list = byDate.get(dateStr) || [];
      const dow = getWibDayOfWeek(dateStr);
      const isWorkingDay = settings.workingDays.includes(dow);
      const holidayName = holidayMap.get(dateStr) || null;

      days.push({
        date: dateStr,
        totalActive: activeCount,
        presentCount: list.length,
        pendingCount: list.filter((x) => x.approvalStatus === 'PENDING').length,
        approvedCount: list.filter((x) => x.approvalStatus === 'APPROVED').length,
        rejectedCount: list.filter((x) => x.approvalStatus === 'REJECTED').length,
        isHoliday: Boolean(holidayName) || !isWorkingDay,
        holidayName,
        isFuture: dateStr > todayStr,
      });
    }

    return { month: targetMonth, days };
  }

  async getAdminDayDetail(dateStr: string) {
    const todayStr = formatWibDate(getWibNow());
    const [employees, records, settings, holidays] = await Promise.all([
      this.employeesService.findAllActive(),
      this.attendanceRepo
        .createQueryBuilder('att')
        .innerJoin('att.employee', 'emp', "emp.role = 'EMPLOYEE'")
        .leftJoinAndSelect('att.reviewer', 'rev')
        .where('att.attendanceDate = :dateStr', { dateStr })
        .getMany(),
      this.settingsService.getWorkSettings(),
      this.settingsService.getHolidays(),
    ]);

    const recMap = new Map(records.map((r) => [r.employeeId, r]));
    const dow = getWibDayOfWeek(dateStr);
    const isWorkingDay = settings.workingDays.includes(dow);
    const isHoliday = holidays.some((h) => h.holidayDate === dateStr);

    const rows = await Promise.all(
      employees.map(async (emp) => {
        const rec = recMap.get(emp.id);
        const dayStatus = this.computeDayStatus(
          rec,
          dateStr,
          todayStr,
          isWorkingDay,
          isHoliday,
        );
        return {
          employee: emp,
          dayStatus,
          attendance: rec ? await this.attachSignedUrls(rec) : null,
        };
      }),
    );

    return { date: dateStr, rows };
  }

  async findOneAdmin(id: string) {
    const att = await this.attendanceRepo.findOne({
      where: { id },
      relations: ['employee', 'reviewer'],
    });
    if (!att) {
      throw new NotFoundException('Data absensi tidak ditemukan.');
    }
    return this.attachSignedUrls(att);
  }

  async review(
    id: string,
    reviewerId: string,
    type: EventType,
    decision: 'APPROVED' | 'REJECTED',
    note?: string,
  ) {
    if (decision === 'REJECTED' && (!note || !note.trim())) {
      throw new BadRequestException('Alasan penolakan wajib diisi.');
    }

    const att = await this.attendanceRepo.findOne({ where: { id } });
    if (!att) {
      throw new NotFoundException('Data absensi tidak ditemukan.');
    }

    const now = getWibNow();
    if (type === 'CHECK_IN') {
      att.checkInApprovalStatus = decision;
      att.checkInReviewedBy = reviewerId;
      att.checkInReviewedAt = now;
      att.checkInReviewNote = note?.trim() || null;
    } else {
      if (!att.checkOutAt) {
        throw new BadRequestException('Karyawan belum melakukan check-out.');
      }
      att.checkOutApprovalStatus = decision;
      att.checkOutReviewedBy = reviewerId;
      att.checkOutReviewedAt = now;
      att.checkOutReviewNote = note?.trim() || null;
    }

    att.approvalStatus = this.computeCombinedApprovalStatus(att);
    att.reviewedBy = reviewerId;
    att.reviewedAt = now;
    att.reviewNote = note?.trim() || null;

    const saved = await this.attendanceRepo.save(att);
    return this.attachSignedUrls(saved);
  }

  async bulkApproveEvents(
    items: Array<{ attendanceId: string; type: EventType }>,
    reviewerId: string,
  ) {
    if (!items || items.length === 0) {
      throw new BadRequestException('Pilih minimal satu item.');
    }

    const now = getWibNow();
    let count = 0;

    for (const item of items) {
      const att = await this.attendanceRepo.findOne({
        where: { id: item.attendanceId },
      });
      if (!att) continue;

      let changed = false;
      if (item.type === 'CHECK_IN' && att.checkInApprovalStatus === 'PENDING') {
        att.checkInApprovalStatus = 'APPROVED';
        att.checkInReviewedBy = reviewerId;
        att.checkInReviewedAt = now;
        changed = true;
      } else if (
        item.type === 'CHECK_OUT' &&
        att.checkOutAt &&
        att.checkOutApprovalStatus === 'PENDING'
      ) {
        att.checkOutApprovalStatus = 'APPROVED';
        att.checkOutReviewedBy = reviewerId;
        att.checkOutReviewedAt = now;
        changed = true;
      }

      if (changed) {
        att.approvalStatus = this.computeCombinedApprovalStatus(att);
        att.reviewedBy = reviewerId;
        att.reviewedAt = now;
        await this.attendanceRepo.save(att);
        count++;
      }
    }

    return { approvedCount: count };
  }

  async exportAttendances(
    format: 'xlsx' | 'csv',
    params: { startDate?: string; endDate?: string; status?: ApprovalStatus },
  ): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
    const qb = this.attendanceRepo
      .createQueryBuilder('att')
      .innerJoinAndSelect('att.employee', 'emp', "emp.role = 'EMPLOYEE'")
      .orderBy('att.attendanceDate', 'DESC')
      .addOrderBy('att.checkInAt', 'DESC');

    if (params.startDate) {
      qb.andWhere('att.attendanceDate >= :startDate', {
        startDate: params.startDate,
      });
    }
    if (params.endDate) {
      qb.andWhere('att.attendanceDate <= :endDate', {
        endDate: params.endDate,
      });
    }
    if (params.status) {
      qb.andWhere('att.approvalStatus = :status', { status: params.status });
    }

    const rows = await qb.getMany();

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Absensi WFH Dexa Group');

    sheet.columns = [
      { header: 'Tanggal', key: 'date', width: 14 },
      { header: 'Kode Karyawan', key: 'code', width: 16 },
      { header: 'Nama Karyawan', key: 'name', width: 26 },
      { header: 'Departemen', key: 'department', width: 22 },
      { header: 'Check-In (WIB)', key: 'checkIn', width: 16 },
      { header: 'Status Check-In', key: 'checkInStatus', width: 16 },
      { header: 'Check-Out (WIB)', key: 'checkOut', width: 16 },
      { header: 'Status Check-Out', key: 'checkOutStatus', width: 16 },
      { header: 'Durasi (Menit)', key: 'duration', width: 15 },
      { header: 'Terlambat', key: 'late', width: 12 },
    ];

    const fmtWib = (dt: Date | null) =>
      dt
        ? new Intl.DateTimeFormat('id-ID', {
            timeZone: 'Asia/Jakarta',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }).format(dt)
        : '-';

    for (const r of rows) {
      sheet.addRow({
        date: r.attendanceDate,
        code: r.employee?.employeeCode ?? '-',
        name: r.employee?.fullName ?? '-',
        department: r.employee?.department ?? '-',
        checkIn: fmtWib(r.checkInAt),
        checkInStatus: r.checkInApprovalStatus,
        checkOut: fmtWib(r.checkOutAt),
        checkOutStatus: r.checkOutApprovalStatus ?? '-',
        duration: r.workDurationMinutes ?? 0,
        late: r.isLate ? 'Ya' : 'Tidak',
      });
    }

    const todayStr = formatWibDate(getWibNow());
    if (format === 'csv') {
      const csvBuf = Buffer.from(await workbook.csv.writeBuffer());
      return {
        buffer: csvBuf,
        filename: `absensi-wfh-dexa-${todayStr}.csv`,
        contentType: 'text/csv; charset=utf-8',
      };
    }

    const xlsxBuf = Buffer.from(await workbook.xlsx.writeBuffer());
    return {
      buffer: xlsxBuf,
      filename: `absensi-wfh-dexa-${todayStr}.xlsx`,
      contentType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  async getTodaySummaryStats() {
    const todayStr = formatWibDate(getWibNow());
    const [activeEmployees, todayRecords, pendingSummary] = await Promise.all([
      this.employeesService.countActive(),
      this.attendanceRepo
        .createQueryBuilder('att')
        .innerJoinAndSelect('att.employee', 'emp', "emp.role = 'EMPLOYEE'")
        .where('att.attendanceDate = :todayStr', { todayStr })
        .orderBy('att.checkInAt', 'DESC')
        .getMany(),
      this.getApprovalsSummary(),
    ]);

    const checkedInToday = todayRecords.length;
    const lateToday = todayRecords.filter((r) => r.isLate).length;
    const absentToday = Math.max(0, activeEmployees - checkedInToday);

    const chart: Array<{ date: string; count: number }> = [];
    const now = getWibNow();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      const ds = formatWibDate(d);
      const count = await this.attendanceRepo
        .createQueryBuilder('att')
        .innerJoin('att.employee', 'emp', "emp.role = 'EMPLOYEE'")
        .where('att.attendanceDate = :ds', { ds })
        .getCount();
      chart.push({ date: ds, count });
    }

    return {
      today: todayStr,
      activeEmployees,
      checkedInToday,
      absentToday,
      pendingReviewCount: pendingSummary.total,
      pending: pendingSummary,
      pendingList: todayRecords.filter((r) => r.approvalStatus === 'PENDING').slice(0, 5),
      lateToday,
      chart,
    };
  }
}
