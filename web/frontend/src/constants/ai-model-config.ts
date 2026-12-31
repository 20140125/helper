/** 新增模型时允许的模型 ID 字符集（与后端校验保持一致） */
export const MODEL_ID_PATTERN = /^[A-Za-z0-9._:-]+$/;

/** 模型选择键分隔符：配置组 ID :: 模型 ID（与后端 MODEL_KEY_SEPARATOR 保持一致） */
export const MODEL_KEY_SEPARATOR = '::';
