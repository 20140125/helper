import { createApp } from 'vue';
import { createPinia } from 'pinia';
import TDesign from 'tdesign-vue-next';
import router from './router';
import App from './app.vue';
import 'tdesign-vue-next/es/style/index.css';
import 'tdesign-icons-vue-next/dist/index.css';
import './styles/style.css';
import './styles/patterns.css';
import './styles/shared.css';
import './styles/t-button-overrides.css';
import './styles/ai-chat-skin.css';
import './styles/chat-ui.css';
import './styles/app-background.css';
/* 全局移动端适配层：必须最后引入，统一覆盖外壳与 TDesign 浮层的响应式表现 */
import './styles/responsive.css';
import { useLocaleStore } from './stores/locale';
import { useAppBackgroundStore } from './stores/app-background';
import { useViewportStore } from './stores/viewport';

const app = createApp(App);

const pinia = createPinia();
app.use(pinia);
// 全站唯一的视口断点监听：Model / 抽屉 / 表单 / 锚点均读同一份状态
useViewportStore(pinia).start();
// 启动时拉取数据库语言包；失败或库不可用时降级到 localStorage 缓存
void useLocaleStore(pinia).loadFromDatabase();
// 提前实例化背景 Store 以注册登录态监听：背景按用户隔离，由 auth 校验完成后统一拉取，
// 避免启动时（未登录）与登录态置位后各发一次 /api/app-background
useAppBackgroundStore(pinia);
// 侧边栏菜单与路由访问控制规则由 router 守卫在首次导航前 await 加载，
// 避免守卫读到空规则时降级放行
app.use(router);
app.use(TDesign);
app.mount('#app');
