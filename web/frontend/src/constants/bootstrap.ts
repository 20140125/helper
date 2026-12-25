/**
 * 首屏聚合接口的数据块白名单
 * @description GET /api/bootstrap 的 only 参数取值按页面集中维护，后端按原接口权限码逐块裁剪
 */

/** 表单配置器页：RBAC 角色与权限元信息、接口分类（表单模板/模板字典已随全站首屏下发） */
export const BOOTSTRAP_AUTO_FORM_PAGE_ONLY = 'rbacRoles,apiCategories';

/** 接口管理页：接口分类与接口条目（表单模板已随全站首屏下发） */
export const BOOTSTRAP_API_MANAGEMENT_PAGE_ONLY = 'apiCategories,apiItems';
