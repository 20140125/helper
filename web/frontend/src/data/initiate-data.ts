import { PermissionType, type IPermissionFormData, type IRoleFormData, type IUserRoleFormData } from "@/types/rbac";
import type { IApiItemFormData, IApiCategoryFormData } from "@/types/api-management";
import type { IWebhookInlineFormData } from "@/types/config";

/**
 * 权限表单数据
 * @type {IPermissionFormData}
 */
export const PermissionFormData: IPermissionFormData = {
  code: '',
  group_id: '',
  group_name: '',
  label: '',
  description: '',
  type: PermissionType.View,
  route: '',
  route_select: '',
  _isEditing: false,
};

/**
 * 角色表单数据
 * @type {IRoleFormData}
 */
export const RoleFormData: IRoleFormData = {
  name: '',
  description: '',
  permissions: [],
};

/**
 * 用户角色表单数据
 * @type {IUserRoleFormData}
 */
export const UserRoleFormData: IUserRoleFormData = {
  email: '',
  roleId: '',
};

/**
 * API 条目表单数据
 * @type {IApiItemFormData}
 * @description 用于 API 管理抽屉新增态的初始默认值；method 默认 GET、enabled 默认 true、其余字段为空
 */
export const ApiItemFormData: IApiItemFormData = {
  category_id: '',
  item_key: '',
  name: '',
  method: 'GET',
  path: '',
  description: '',
  doc_markdown: '',
  enabled: true,
};

/**
 * API 分类表单数据
 * @type {IApiCategoryFormData}
 */
export const ApiCategoryFormData: IApiCategoryFormData = {
  name: '',
  category_key: '',
  description: '',
};

/**
 * Webhook 行内表单数据
 * @type {IWebhookInlineFormData}
 */
export const WebhookInlineFormData: IWebhookInlineFormData = {
  name: '',
  url: '',
  style: '',
};