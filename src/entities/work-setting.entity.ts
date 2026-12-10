import { Entity, PrimaryColumn, Column, UpdateDateColumn } from 'typeorm';

@Entity('work_settings')
export class WorkSetting {
  @PrimaryColumn({ type: 'int', default: 1 })
  id: number;

  @Column({ name: 'work_start_time', type: 'time', default: '08:00:00' })
  workStartTime: string;

  @Column({ name: 'work_end_time', type: 'time', default: '17:00:00' })
  workEndTime: string;

  @Column({ name: 'late_tolerance_minutes', type: 'int', default: 15 })
  lateToleranceMinutes: number;

  @Column({ name: 'working_days', type: 'int', array: true, default: () => "'{1,2,3,4,5}'" })
  workingDays: number[];

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
