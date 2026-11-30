import { ACCESS_PAGES, availablePermissions, type AccessPermission } from "./access-pages";

export type PackageScope = { page: string; permission: AccessPermission };
export type PermissionPackage = { id: string; name: string; scopes: PackageScope[]; published: boolean };

export function validPackageScopes(value: unknown): value is PackageScope[] {
  return Array.isArray(value) && value.length > 0 && value.length <= ACCESS_PAGES.length &&
    value.every(scope => scope && ACCESS_PAGES.some(page => page.id === scope.page) &&
      availablePermissions(scope.page).includes(scope.permission)) &&
    new Set(value.map(scope => scope.page)).size === value.length;
}

// A single application may share a request ID across several page rows.
export function approvalKey(item: { row: number; requestId: string; timestamp: string; email: string; page: string; permission: AccessPermission; role: string }) {
  return JSON.stringify([item.row, item.requestId, item.timestamp, item.email, item.page, item.permission, item.role]);
}
