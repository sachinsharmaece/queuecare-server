import { z } from 'zod';

// The role-to-permission matrix and can() arrive with identity in M02. These lists are
// the vocabulary both sides of the wire share; see docs/clinic-saas-identity-rbac-edge-cases.md §B.4.
export const ROLES = ['OWNER', 'MANAGER', 'PRACTITIONER', 'RECEPTIONIST'] as const;

export const PERMISSIONS = [
  'appointment:read',
  'appointment:create',
  'appointment:update',
  'appointment:cancel',
  'appointment:status',
  'appointment:backdate',
  'patient:read',
  'patient:create',
  'patient:update',
  'patient:merge',
  'patient:delete',
  'patient:export',
  'queue:manage',
  'payment:record',
  'payment:refund',
  'analytics:view',
  'analytics:revenue',
  'practitioner:manage',
  'schedule:manage',
  'staff:invite',
  'staff:role_change',
  'clinic:settings',
  'clinic:branding',
  'billing:manage',
  'audit:read',
  'clinic:delete',
] as const;

export const roleSchema = z.enum(ROLES);
export const permissionSchema = z.enum(PERMISSIONS);

export type Role = z.infer<typeof roleSchema>;
export type Permission = z.infer<typeof permissionSchema>;
