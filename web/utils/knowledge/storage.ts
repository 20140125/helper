// ==============================
// 知识库工具函数兼容层
// @description 历史调用方从 ./storage 导入；实现已拆分为 files / state / mutations
// ==============================
export {
  normalizeDocName,
  getDocContentBytes,
  normalizeKnowledgeDocPath,
} from './files';
export {
  initKnowledgeDocs,
  refreshKnowledgeDocs,
  getKnowledgeDocEntries,
  listKnowledgeDocs,
  readDocRecord,
  isEditableDoc,
  readDocByPath,
} from './state';
export {
  writeKnowledgeDoc,
  deleteKnowledgeDoc,
  importSystemDoc,
} from './mutations';
