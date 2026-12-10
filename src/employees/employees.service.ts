import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { Employee, UserRole } from '../entities/employee.entity';

export interface CreateEmployeeInput {
  employeeCode?: string;
  fullName: string;
  email: string;
  password?: string;
  birthDate?: string;
  role?: UserRole;
  department?: string;
  position?: string;
  phone?: string;
  joinDate?: string;
  isActive?: boolean;
}

export interface UpdateEmployeeInput {
  fullName?: string;
  email?: string;
  role?: UserRole;
  department?: string;
  position?: string;
  phone?: string;
  joinDate?: string;
  isActive?: boolean;
}

@Injectable()
export class EmployeesService {
  constructor(
    @InjectRepository(Employee)
    private readonly employeeRepo: Repository<Employee>,
  ) {}

  private async generateNextCode(): Promise<string> {
    const count = await this.employeeRepo.count();
    let num = count + 1;
    while (true) {
      const code = `DXG-${String(num).padStart(4, '0')}`;
      const exists = await this.employeeRepo.findOne({
        where: { employeeCode: code },
      });
      if (!exists) return code;
      num++;
    }
  }

  async findAll(params: {
    search?: string;
    department?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));

    const qb = this.employeeRepo
      .createQueryBuilder('emp')
      .orderBy('emp.createdAt', 'DESC');

    if (params.search && params.search.trim()) {
      const q = `%${params.search.trim().toLowerCase()}%`;
      qb.andWhere(
        '(LOWER(emp.fullName) LIKE :q OR LOWER(emp.employeeCode) LIKE :q OR LOWER(emp.email) LIKE :q)',
        { q },
      );
    }

    if (params.department && params.department.trim()) {
      qb.andWhere('emp.department = :department', {
        department: params.department.trim(),
      });
    }

    if (params.status === 'active') {
      qb.andWhere('emp.isActive = true');
    } else if (params.status === 'inactive') {
      qb.andWhere('emp.isActive = false');
    }

    const [items, total] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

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

  async findAllActive(): Promise<Employee[]> {
    return this.employeeRepo.find({
      where: { isActive: true, role: 'EMPLOYEE' },
      order: { fullName: 'ASC' },
    });
  }

  async countActive(): Promise<number> {
    return this.employeeRepo.count({ where: { isActive: true, role: 'EMPLOYEE' } });
  }

  async findOne(id: string): Promise<Employee> {
    const emp = await this.employeeRepo.findOne({ where: { id } });
    if (!emp) {
      throw new NotFoundException('Data karyawan tidak ditemukan.');
    }
    return emp;
  }

  async create(data: CreateEmployeeInput): Promise<Employee> {
    const email = data.email.trim().toLowerCase();
    const existingEmail = await this.employeeRepo.findOne({ where: { email } });
    if (existingEmail) {
      throw new ConflictException('Email sudah terdaftar.');
    }

    const employeeCode = data.employeeCode?.trim()
      ? data.employeeCode.trim()
      : await this.generateNextCode();

    const existingCode = await this.employeeRepo.findOne({
      where: { employeeCode },
    });
    if (existingCode) {
      throw new ConflictException('Kode karyawan sudah terdaftar.');
    }

    const formatBirthDatePassword = (bd?: string) => {
      if (!bd) return 'Dexa123!';
      const parts = bd.split('-'); // YYYY-MM-DD
      if (parts.length === 3) {
        return `${parts[2]}${parts[1]}${parts[0]}`; // DDMMYYYY
      }
      return 'Dexa123!';
    };

    const rawPassword =
      data.password?.trim() || formatBirthDatePassword(data.birthDate);
    const passwordHash = await bcrypt.hash(rawPassword, 10);

    const employee = this.employeeRepo.create({
      employeeCode,
      fullName: data.fullName.trim(),
      email,
      passwordHash,
      role: data.role ?? 'EMPLOYEE',
      department: data.department?.trim() || 'General',
      position: data.position?.trim() || 'Staff',
      phone: data.phone?.trim() || null,
      joinDate: data.joinDate || undefined,
      isActive: data.isActive ?? true,
      mustChangePassword: true,
    });

    const saved = await this.employeeRepo.save(employee);
    return this.findOne(saved.id);
  }

  async update(id: string, data: UpdateEmployeeInput): Promise<Employee> {
    const employee = await this.findOne(id);

    if (data.email && data.email.trim().toLowerCase() !== employee.email) {
      const email = data.email.trim().toLowerCase();
      const existingEmail = await this.employeeRepo.findOne({
        where: { email },
      });
      if (existingEmail) {
        throw new ConflictException('Email sudah digunakan karyawan lain.');
      }
      employee.email = email;
    }

    if (data.fullName !== undefined) employee.fullName = data.fullName.trim();
    if (data.role !== undefined) employee.role = data.role;
    if (data.department !== undefined)
      employee.department = data.department.trim();
    if (data.position !== undefined) employee.position = data.position.trim();
    if (data.phone !== undefined) employee.phone = data.phone?.trim() || null;
    if (data.joinDate !== undefined) employee.joinDate = data.joinDate;
    if (data.isActive !== undefined) employee.isActive = data.isActive;

    await this.employeeRepo.save(employee);
    return this.findOne(id);
  }

  async updateStatus(id: string, isActive: boolean): Promise<Employee> {
    const employee = await this.findOne(id);
    employee.isActive = isActive;
    await this.employeeRepo.save(employee);
    return employee;
  }

  async resetPassword(id: string, newPassword: string) {
    const employee = await this.findOne(id);
    employee.passwordHash = await bcrypt.hash(newPassword, 10);
    employee.mustChangePassword = true;
    await this.employeeRepo.save(employee);
    return { message: 'Password karyawan berhasil direset.' };
  }
}
