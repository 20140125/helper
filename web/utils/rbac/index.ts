// RBAC barrel — re-exports all public API
export {
  readPermissionMetas,
  readAllPermissionCodes,
  writePermissionMetas,
  createPermissionMeta,
  updatePermissionMeta,
} from './permission-meta';

export {
  readRbacConfig,
  writeRbacConfig,
} from './config';

export {
  getUserRoleConfig,
  getUserPermissionsByEmail,
  getUserRoleId,
  getUserAuthInfo,
} from './user-role';

export { validatePermissionFields } from './validation';

export { getRbacRolesView } from './roles-view';

export {
  loadApiPermissionRules,
  isApiPermissionRulesLoaded,
  resolveRequiredPermission,
  isSuperAdminOnlyPermission,
} from './api-permissions';
