import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { Employee } from './employee.entity';

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

@Entity('attendances')
@Unique(['employeeId', 'attendanceDate'])
export class Attendance {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'employee_id', type: 'uuid' })
  employeeId: string;

  @ManyToOne(() => Employee, (employee) => employee.attendances, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'employee_id' })
  employee: Employee;

  @Column({ name: 'attendance_date', type: 'date' })
  attendanceDate: string;

  @Column({ name: 'check_in_at', type: 'timestamptz', nullable: true })
  checkInAt: Date | null;

  @Column({ name: 'check_in_photo_path', type: 'text', nullable: true })
  checkInPhotoPath: string | null;

  @Column({ name: 'check_in_note', type: 'text', nullable: true })
  checkInNote: string | null;

  @Column({ name: 'check_out_at', type: 'timestamptz', nullable: true })
  checkOutAt: Date | null;

  @Column({ name: 'check_out_photo_path', type: 'text', nullable: true })
  checkOutPhotoPath: string | null;

  @Column({ name: 'check_out_note', type: 'text', nullable: true })
  checkOutNote: string | null;

  @Column({ name: 'work_duration_minutes', type: 'int', nullable: true })
  workDurationMinutes: number | null;

  @Column({ name: 'is_late', default: false })
  isLate: boolean;

  @Column({ name: 'approval_status', type: 'varchar', length: 20, default: 'PENDING' })
  approvalStatus: ApprovalStatus;

  @Column({ name: 'reviewed_by', type: 'uuid', nullable: true })
  reviewedBy: string | null;

  @ManyToOne(() => Employee, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reviewed_by' })
  reviewer: Employee | null;

  @Column({ name: 'reviewed_at', type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @Column({ name: 'review_note', type: 'text', nullable: true })
  reviewNote: string | null;

  // Separate Check-In & Check-Out Approval
  @Column({ name: 'check_in_approval_status', type: 'varchar', length: 20, default: 'PENDING' })
  checkInApprovalStatus: ApprovalStatus;

  @Column({ name: 'check_in_reviewed_by', type: 'uuid', nullable: true })
  checkInReviewedBy: string | null;

  @Column({ name: 'check_in_reviewed_at', type: 'timestamptz', nullable: true })
  checkInReviewedAt: Date | null;

  @Column({ name: 'check_in_review_note', type: 'text', nullable: true })
  checkInReviewNote: string | null;

  @Column({ name: 'check_out_approval_status', type: 'varchar', length: 20, nullable: true })
  checkOutApprovalStatus: ApprovalStatus | null;

  @Column({ name: 'check_out_reviewed_by', type: 'uuid', nullable: true })
  checkOutReviewedBy: string | null;

  @Column({ name: 'check_out_reviewed_at', type: 'timestamptz', nullable: true })
  checkOutReviewedAt: Date | null;

  @Column({ name: 'check_out_review_note', type: 'text', nullable: true })
  checkOutReviewNote: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
