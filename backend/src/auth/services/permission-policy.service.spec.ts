import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';
import { PermissionPolicyService } from './permission-policy.service';

describe('PermissionPolicyService', () => {
  let service: PermissionPolicyService;

  const superAdmin: AuthenticatedUser = {
    id: 'sa-1',
    username: 'superadmin',
    fullName: 'Super Admin',
    role: UserRole.SUPER_ADMIN,
    mustChangePassword: false,
    modules: ['DASHBOARD', 'EMPLOYEES', 'PRODUCTION'],
    stages: ['CUTTING', 'STITCHING', 'PACKING'],
  };

  const adminA: AuthenticatedUser = {
    id: 'adm-1',
    username: 'admin_a',
    fullName: 'Admin A',
    role: UserRole.ADMIN,
    mustChangePassword: false,
    modules: ['INWARD', 'EMPLOYEES'],
    stages: ['CUTTING', 'STITCHING'],
  };

  const adminNoEmployees: AuthenticatedUser = {
    id: 'adm-2',
    username: 'admin_b',
    fullName: 'Admin B',
    role: UserRole.ADMIN,
    mustChangePassword: false,
    modules: ['INWARD'],
    stages: ['CUTTING'],
  };

  const cuttingEmployee: AuthenticatedUser = {
    id: 'emp-1',
    username: 'emp_cut',
    fullName: 'Cutting Emp',
    role: UserRole.EMPLOYEE,
    mustChangePassword: false,
    modules: [],
    stages: ['CUTTING'],
  };

  beforeEach(() => {
    service = new PermissionPolicyService();
  });

  it('allows SUPER_ADMIN to manage unassigned and multi-scope employees', () => {
    expect(() =>
      service.assertAdminCanManageEmployee(superAdmin, []),
    ).not.toThrow();
    expect(() =>
      service.assertAdminCanAssignStages(superAdmin, [], [], true),
    ).not.toThrow();
    expect(() =>
      service.assertAdminCanAssignStages(
        superAdmin,
        ['CUTTING'],
        ['PACKING'],
        false,
      ),
    ).not.toThrow();
  });

  it('blocks ADMIN from viewing/managing unassigned (0-stage) employees', () => {
    expect(() => service.assertAdminCanManageEmployee(adminA, [])).toThrow(
      ForbiddenException,
    );
    expect(() =>
      service.assertAdminCanAssignStages(adminA, [], [], true),
    ).toThrow(ForbiddenException);
    expect(() =>
      service.assertAdminCanAssignStages(adminA, ['CUTTING'], [], false),
    ).toThrow(ForbiddenException);
  });

  it('enforces Strict Subset for multi-scope employees', () => {
    expect(() =>
      service.assertAdminCanManageEmployee(adminA, ['CUTTING', 'STITCHING']),
    ).not.toThrow();

    expect(() =>
      service.assertAdminCanManageEmployee(adminA, ['CUTTING', 'PACKING']),
    ).toThrow(ForbiddenException);

    expect(() =>
      service.assertAdminCanAssignStages(
        adminA,
        ['CUTTING', 'PACKING'],
        ['CUTTING'],
        false,
      ),
    ).toThrow(ForbiddenException);

    expect(() =>
      service.assertAdminCanAssignStages(
        adminA,
        ['CUTTING'],
        ['CUTTING', 'PACKING'],
        false,
      ),
    ).toThrow(ForbiddenException);
  });

  it('blocks ADMIN without EMPLOYEES module even if stage is in scope', () => {
    expect(() =>
      service.assertAdminCanManageEmployee(adminNoEmployees, ['CUTTING']),
    ).toThrow(ForbiddenException);
  });

  it('enforces employee stage AND production-record relationship checks', () => {
    expect(() =>
      service.assertCanAccessProductionStep(
        cuttingEmployee,
        { productionId: 'prod-1', stageCode: 'CUTTING', status: 'sent' },
        'prod-1',
        true,
      ),
    ).not.toThrow();

    // Unassigned stage -> Forbidden
    expect(() =>
      service.assertCanAccessProductionStep(
        cuttingEmployee,
        { productionId: 'prod-1', stageCode: 'PACKING', status: 'sent' },
        'prod-1',
        true,
      ),
    ).toThrow(ForbiddenException);

    // Wrong production record -> Forbidden
    expect(() =>
      service.assertCanAccessProductionStep(
        cuttingEmployee,
        { productionId: 'prod-2', stageCode: 'CUTTING', status: 'sent' },
        'prod-1',
        true,
      ),
    ).toThrow(ForbiddenException);

    // Not sent to stage -> Forbidden
    expect(() =>
      service.assertCanAccessProductionStep(
        cuttingEmployee,
        {
          productionId: 'prod-1',
          stageCode: 'CUTTING',
          status: 'not_started',
        },
        'prod-1',
        true,
      ),
    ).toThrow(ForbiddenException);
  });
});
