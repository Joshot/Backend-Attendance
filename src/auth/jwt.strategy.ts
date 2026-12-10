import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { InjectRepository } from '@nestjs/typeorm';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Repository } from 'typeorm';
import { Employee, UserRole } from '../entities/employee.entity';

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    @InjectRepository(Employee)
    private readonly employeeRepo: Repository<Employee>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>(
        'JWT_SECRET',
        'dexa-group-wfh-super-secret-key-2026',
      ),
    });
  }

  async validate(payload: JwtPayload) {
    const employee = await this.employeeRepo.findOne({
      where: { id: payload.sub, isActive: true },
    });
    if (!employee) {
      throw new UnauthorizedException('Akun tidak ditemukan atau tidak aktif.');
    }
    return employee;
  }
}
