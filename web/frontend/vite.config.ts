import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 自定义插件：构建前仅清理 public/assets 目录和 public/index.html。
 * 保留 public/skill-images、public/uploads、public/favicon.svg 等由运行时生成或手工维护的资源。
 *
 * 注意：必须使用 apply: 'build' 限定仅在 vite build 时挂载，
 * 否则 vite dev 启动时 buildStart 钩子也会被触发，会误删上一次 build 的产物。
 */
const cleanAssetsOnly = () => ({
  name: 'clean-assets-only',
  apply: 'build' as const,
  buildStart() {
    const publicDir = path.resolve(__dirname, '../public');
    const assetsDir = path.join(publicDir, 'assets');
    const indexHtml = path.join(publicDir, 'index.html');
    if (fs.existsSync(assetsDir)) {
      fs.rmSync(assetsDir, { recursive: true, force: true });
    }
    if (fs.existsSync(indexHtml)) {
      fs.rmSync(indexHtml, { force: true });
    }
  },
});

export default defineConfig({
  plugins: [vue(), cleanAssetsOnly()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'Pragma': 'no-cache',
    },
    proxy: {
      '/api': {
        target: 'http://localhost:9527',
        changeOrigin: true,
        // SSE 关键配置：不缓冲响应、保持长连接
        // 这是修复 AI 智能助手 SSE 流被 proxy 缓冲导致前端断开 + 后端 abort 的关键
        ws: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq) => {
            // 透传 Accept 头（http-proxy 默认会保留，这里仅做防御）
            proxyReq.setHeader('X-Accel-Buffering', 'no');
          });
          proxy.on('proxyRes', (proxyRes) => {
            // 强制透传 SSE 头，禁止任何中间缓冲
            proxyRes.headers['cache-control'] = 'no-cache, no-transform';
            proxyRes.headers['x-accel-buffering'] = 'no';
          });
        },
      },
      // 技能卡片图片：图片本体入库，由后端 Express 动态输出（/card-images 为新地址）
      '/card-images': {
        target: 'http://localhost:9527',
        changeOrigin: true,
      },
      // 旧版 /skill-images 链接兼容（同样由后端动态输出）
      '/skill-images': {
        target: 'http://localhost:9527',
        changeOrigin: true,
      },
      // 上传附件目录同理（由后端 /uploads 托管）
      '/uploads': {
        target: 'http://localhost:9527',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: '../public',
    // 关闭全量清空：由上面的 cleanAssetsOnly 插件精准清理，避免误删 skill-images / uploads
    emptyOutDir: false,
    // 单 bundle 产物：TDesign + mermaid 全量打入一个 js，告警阈值随之上调
    chunkSizeWarningLimit: 7000,
    // CSS 合并为单一入口样式表
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        // 只用内容 hash，不加构建时间戳：配置文件在一次构建中可能被加载多次，
        // 顶层 Date.now() 会产出两批同名不同戳的产物，其中一批成为无人引用的孤儿文件
        entryFileNames: 'assets/index.[hash].js',
        assetFileNames: 'assets/[name].[hash].[ext]',
        // 内联所有动态 import（页面路由、mermaid 图表），只产出一份 js
        // 与 manualChunks 互斥，故不再手动分包
        inlineDynamicImports: true,
      },
    },
  },
});
