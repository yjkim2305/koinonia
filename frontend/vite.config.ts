import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// 서버 없이 정적 파일로 배포한다(GitHub Pages). 데이터·로그인은 Supabase.
// VITE_BASE: GitHub Pages 기본 주소(https://<계정>.github.io/<저장소>/)면 '/koinonia/',
//            자체 도메인(CNAME)이면 '/'. 배포 워크플로가 넣는다.
const base = process.env.VITE_BASE || '/'

export default defineConfig({
  base,
  plugins: [
    react(),
    // PWA: 폰 홈 화면에 앱처럼 설치(standalone)되고, 한 번 연 화면·본문은 오프라인에서도 뜬다.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: {
        name: '코이노니아',
        short_name: '코이노니아',
        description: '우리 공동체 공지·성경',
        lang: 'ko',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#ffffff',
        theme_color: '#7D2A35',
        icons: [
          { src: 'icons/icon-192.png?v=2', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png?v=2', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // 앱 껍데기(JS·CSS·HTML·아이콘)만 미리 받는다. 성경 본문(약 5MB)은 연 권부터 캐시한다.
        globPatterns: ['**/*.{js,css,html,png,svg,ico,webmanifest}'],
        globIgnores: ['bible/**'],
        // SPA: 오프라인에서 /bible/창/1 같은 경로로 열어도 index.html 이 뜨도록
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            // 본문 JSON 은 바뀌지 않으니 캐시 우선
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/bible\/[^/]+\.json$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'koinonia-bible-text',
              expiration: { maxEntries: 80 },
            },
          },
          {
            // 글꼴은 주소가 바뀌면 내용도 바뀐다 → 캐시 우선. 한글 글꼴은 조각이 수백 개라 넉넉히 둔다.
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com' || url.origin === 'https://cdn.jsdelivr.net',
            handler: 'CacheFirst',
            options: {
              cacheName: 'koinonia-google-fonts',
              expiration: { maxEntries: 600 },
            },
          },
          // Supabase(로그인·DB) 요청은 캐시하지 않는다 — 항상 네트워크.
        ],
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        // 라이브러리를 따로 묶는다 — 화면만 고쳐 배포하면 이 파일은 다시 받지 않는다.
        codeSplitting: { groups: [{ name: 'vendor', test: /node_modules/ }] },
      },
    },
  },
  server: {
    port: 5173,
  },
})
