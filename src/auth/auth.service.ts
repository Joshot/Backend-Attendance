import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { Employee } from '../entities/employee.entity';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(Employee)
    private readonly employeeRepo: Repository<Employee>,
    private readonly jwtService: JwtService,
  ) {}

  private decodePassword(input: string): string {
    if (!input.startsWith('enc:')) return input;
    const raw = Buffer.from(input.slice(4), 'base64').toString('utf8');
    const key = 'DexaGroup2026';
    return Array.from(raw)
      .map((ch, i) =>
        String.fromCharCode(ch.charCodeAt(0) ^ key.charCodeAt(i % key.length)),
      )
      .join('');
  }

  async login(email: string, password: string) {
    const plainPassword = this.decodePassword(password);
    const employee = await this.employeeRepo
      .createQueryBuilder('emp')
      .addSelect('emp.passwordHash')
      .where('LOWER(emp.email) = LOWER(:email)', { email: email.trim() })
      .getOne();

    if (!employee) {
      throw new UnauthorizedException('Email atau password salah.');
    }

    if (!employee.isActive) {
      throw new UnauthorizedException(
        'Akun Anda dinonaktifkan. Hubungi Admin HRD.',
      );
    }

    const isMatch = await bcrypt.compare(plainPassword, employee.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Email atau password salah.');
    }

    const payload = {
      sub: employee.id,
      email: employee.email,
      role: employee.role,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      accessToken,
      user: {
        id: employee.id,
        employeeCode: employee.employeeCode,
        fullName: employee.fullName,
        email: employee.email,
        role: employee.role,
        department: employee.department,
        position: employee.position,
        phone: employee.phone,
        joinDate: employee.joinDate,
        isActive: employee.isActive,
        mustChangePassword: employee.mustChangePassword,
      },
    };
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ) {
    const employee = await this.employeeRepo
      .createQueryBuilder('emp')
      .addSelect('emp.passwordHash')
      .where('emp.id = :id', { id: userId })
      .getOne();

    if (!employee) {
      throw new UnauthorizedException('Akun tidak ditemukan.');
    }

    const isMatch = await bcrypt.compare(currentPassword, employee.passwordHash);
    if (!isMatch) {
      throw new BadRequestException('Password saat ini tidak sesuai.');
    }

    employee.passwordHash = await bcrypt.hash(newPassword, 10);
    employee.mustChangePassword = false;
    await this.employeeRepo.save(employee);

    return { message: 'Password berhasil diperbarui.' };
  }
}
