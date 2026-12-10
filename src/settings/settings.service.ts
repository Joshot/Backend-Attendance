import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Holiday } from '../entities/holiday.entity';
import { WorkSetting } from '../entities/work-setting.entity';

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(WorkSetting)
    private readonly workSettingRepo: Repository<WorkSetting>,
    @InjectRepository(Holiday)
    private readonly holidayRepo: Repository<Holiday>,
  ) {}

  async getWorkSettings(): Promise<WorkSetting> {
    let settings = await this.workSettingRepo.findOne({ where: { id: 1 } });
    if (!settings) {
      settings = this.workSettingRepo.create({
        id: 1,
        workStartTime: '08:00:00',
        workEndTime: '17:00:00',
        lateToleranceMinutes: 15,
        workingDays: [1, 2, 3, 4, 5],
      });
      settings = await this.workSettingRepo.save(settings);
    }
    return settings;
  }

  async updateWorkSettings(data: Partial<WorkSetting>): Promise<WorkSetting> {
    const settings = await this.getWorkSettings();
    if (data.workStartTime !== undefined) settings.workStartTime = data.workStartTime;
    if (data.workEndTime !== undefined) settings.workEndTime = data.workEndTime;
    if (data.lateToleranceMinutes !== undefined)
      settings.lateToleranceMinutes = data.lateToleranceMinutes;
    if (data.workingDays !== undefined) settings.workingDays = data.workingDays;
    return this.workSettingRepo.save(settings);
  }

  async getHolidays(): Promise<Holiday[]> {
    return this.holidayRepo.find({ order: { holidayDate: 'ASC' } });
  }

  async createHoliday(holidayDate: string, name: string, createdBy: string) {
    const existing = await this.holidayRepo.findOne({ where: { holidayDate } });
    if (existing) {
      throw new ConflictException('Tanggal libur tersebut sudah terdaftar.');
    }
    const holiday = this.holidayRepo.create({
      holidayDate,
      name: name.trim(),
      createdBy,
    });
    return this.holidayRepo.save(holiday);
  }

  async deleteHoliday(id: string) {
    const holiday = await this.holidayRepo.findOne({ where: { id } });
    if (!holiday) {
      throw new NotFoundException('Hari libur tidak ditemukan.');
    }
    await this.holidayRepo.remove(holiday);
    return { message: 'Hari libur dihapus.' };
  }
}
