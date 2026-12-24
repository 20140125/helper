
-- ============================================================
-- 21. 创建视图：便捷查询
-- ============================================================

-- 视图：用户完整信息（含角色）
CREATE OR REPLACE VIEW `hp_v_user_info` AS
SELECT
  u.id,
  u.email,
  u.is_admin,
  r.role_key,
  r.name AS role_name,
  u.first_login_at,
  u.last_login_at
FROM `hp_users` u
LEFT JOIN `hp_user_roles` ur ON u.id = ur.user_id
LEFT JOIN `hp_roles` r ON ur.role_id = r.id;

-- ============================================================
-- 完成
-- ============================================================
SELECT '✅ Helper 数据库初始化完成！' AS message;
SELECT CONCAT('📊 共创建 ', COUNT(*), ' 张表') AS summary
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE';
