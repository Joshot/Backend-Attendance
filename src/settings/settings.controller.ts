import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { SettingsService } from './settings.service';

class UpdateWorkSettingsDto {
  @IsOptional()
  @IsString()
  workStartTime?: string;

  @IsOptional()
  @IsString()
  workEndTime?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(120)
  lateToleranceMinutes?: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  workingDays?: number[];
}

class CreateHolidayDto {
  @IsString()
  @IsNotEmpty()
  holidayDate: string;

  @IsString()
  @IsNotEmpty()
  name: string;
}

@ApiTags('Settings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Roles('ADMIN_HRD')
  @Get('settings/work')
  getWorkSettings() {
    return this.settingsService.getWorkSettings();
  }

  @Roles('ADMIN_HRD')
  @Patch('settings/work')
  updateWorkSettings(@Body() dto: UpdateWorkSettingsDto) {
    return this.settingsService.updateWorkSettings(dto);
  }

  @Get('holidays')
  getHolidays() {
    return this.settingsService.getHolidays();
  }

  @Roles('ADMIN_HRD')
  @Post('holidays')
  createHoliday(@Body() dto: CreateHolidayDto, @Request() req: any) {
    return this.settingsService.createHoliday(
      dto.holidayDate,
      dto.name,
      req.user.id,
    );
  }

  @Roles('ADMIN_HRD')
  @Delete('holidays/:id')
  deleteHoliday(@Param('id') id: string) {
    return this.settingsService.deleteHoliday(id);
  }
}
