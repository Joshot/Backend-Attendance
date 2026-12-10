-- ============================================================
-- Dexa Group - WFH Attendance & Employee Monitoring
-- Schema SQL (Supabase / PostgreSQL)
-- ============================================================

CREATE TABLE IF NOT EXISTS employees (
  id SERIAL PRIMARY KEY,
  employee_code VARCHAR(30) UNIQUE NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(120) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'employee' CHECK (role IN ('admin_hrd', 'employee')),
  department VARCHAR(80) NOT NULL,
  position VARCHAR(80) NOT NULL,
  phone VARCHAR(30),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS attendances (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  check_in_time TIMESTAMP WITH TIME ZONE,
  check_in_photo TEXT,
  check_in_note TEXT,
  check_out_time TIMESTAMP WITH TIME ZONE,
  check_out_photo TEXT,
  check_out_note TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'cancelled')),
  hrd_note TEXT,
  reviewed_by INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (employee_id, attendance_date)
);

-- Akun Default (Password: "Dexa123!")
INSERT INTO employees (employee_code, full_name, email, password_hash, role, department, position, phone, is_active)
VALUES
  ('HRD-001', 'Admin HRD Dexa', 'hrd@dexagroup.com', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'admin_hrd', 'Human Resources', 'HRD Manager', '081234567890', TRUE),
  ('EMP-001', 'Budi Santoso', 'budi@dexagroup.com', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy', 'employee', 'Information Technology', 'Fullstack Developer', '081298765432', TRUE)
ON CONFLICT (email) DO NOTHING;
