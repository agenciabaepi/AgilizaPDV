import { realpathSync } from 'node:fs'
import { resolve } from 'path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { assinaturasDevApiPlugin } from './vite-plugin-assinaturas-dev'
import { bannerStudioAliasPlugin } from './vite-plugin-banner-studio'
import {
  PLATFORM_PRIMARY_DOMAIN,
  PLATFORM_RESERVED_SUBDOMAINS,
  PLATFORM_ROOT_DOMAINS,
} from '../api/_lib/plataforma-dominios'

const bannerRoot = realpathSync(resolve(__dirname, 'banner-src'))

const API_PRODUCAO = process.env.VITE_FISCAL_API_BASE || `https://${PLATFORM_PRIMARY_DOMAIN}`

/** Leva a lista de domínios da plataforma para o script de abertura do index.html, que roda antes dos módulos. */
const dominiosNoHtmlPlugin = {
  name: 'agiliza-dominios-plataforma',
  transformIndexHtml: {
    order: 'pre' as const,
    handler: (html: string) =>
      html
        .replace('__PLATFORM_ROOT_DOMAINS__', JSON.stringify(PLATFORM_ROOT_DOMAINS))
        .replace('__PLATFORM_RESERVED_SUBDOMAINS__', JSON.stringify(PLATFORM_RESERVED_SUBDOMAINS)),
  },
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    // NEXT_PUBLIC_META_PIXEL_ID é a única variável sem VITE_ que vai para o navegador.
    envPrefix: ['VITE_', 'NEXT_PUBLIC_META_PIXEL_ID'],
    plugins: [
      dominiosNoHtmlPlugin,
      react(),
      vue({
        include: [/\.vue$/],
      }),
      tailwindcss(),
      bannerStudioAliasPlugin(bannerRoot, resolve(__dirname, 'src')),
      assinaturasDevApiPlugin(env),
    ],
    resolve: {
      dedupe: ['vue', 'fabric', 'pinia'],
      alias: {
        '@banner-root': resolve(bannerRoot, 'src'),
        fabric: resolve(__dirname, 'node_modules/fabric'),
        'fabric/extensions/aligning_guidelines': resolve(
          __dirname,
          'node_modules/fabric/dist-extensions/aligning_guidelines/index.mjs',
        ),
      },
    },
    server: {
      fs: {
        allow: [resolve(__dirname), bannerRoot, resolve(__dirname, '../api/_lib')],
      },
      proxy: {
        '/api/fiscal': {
          target: API_PRODUCAO,
          changeOrigin: true,
          secure: true,
        },
        // Login do painel no servidor (token por empresa) e tokens da loja: no localhost não há as rotas /api,
        // então usa as da produção (mesmo banco). Sem isso o painel local entra sem token e telas protegidas
        // por empresa (ex.: lista de compras) pedem para entrar de novo.
        '/api/auth': {
          target: API_PRODUCAO,
          changeOrigin: true,
          secure: true,
        },
        '/api/loja-online/segredos': {
          target: API_PRODUCAO,
          changeOrigin: true,
          secure: true,
        },
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: {
          main: resolve(__dirname, 'index.html'),
          bannerStudio: resolve(__dirname, 'banner-studio/index.html'),
          bannerPlayer: resolve(__dirname, 'banner-player/index.html'),
        },
      },
    },
    ssr: {
      external: [],
    },
    optimizeDeps: {
      include: ['fabric', 'vue', 'pinia', '@vueuse/core'],
      exclude: ['heic-to'],
    },
  }
})
