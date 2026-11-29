/**
 * 系统权限码类型（数据库 hp_permissions 为唯一真源，与后端同源）
 * @description 页面与接口权限均用字符串字面量声明，运行时按查库得到的用户权限比对；
 *              新增权限只需在权限管理页登记，无需生成本地常量
 */
export type Permission = string;
