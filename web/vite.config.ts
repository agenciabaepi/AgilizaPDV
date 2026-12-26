import { readFileSync, realpathSync } from 'node:fs'
import { resolve } from 'path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { assinaturasDevApiPlugin } from './vite-plugin-assinaturas-dev'
import { bannerStudioAliasPlugin } from './vite-plugin-banner-studio'
import { HERO } from './src/config/landing'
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

/**
 * Põe o topo da landing dentro do index.html (com os textos de src/config/landing.ts e o CSS de landing-topo.css):
 * a página abre desenhada, e o React assume o lugar sem piscar. Só aparece no endereço da landing.
 */
const landingInstantaneaPlugin = {
  name: 'agiliza-landing-instantanea',
  transformIndexHtml: {
    order: 'pre' as const,
    handler: (html: string) =>
      html
        .replace('/*__LANDING_CSS__*/', () => readFileSync(resolve(__dirname, 'src/styles/landing-topo.css'), 'utf8'))
        .replace(
          '__LANDING_TOPO__',
          () => `<div class="lp-abertura-barra"><img src="/landing/logo.svg" alt="Agiliza" /></div>
<section class="lp-topo"><div class="lp-topo__grade"><div>
<h1>${HERO.titulo}</h1><p class="lp-topo__sub">${HERO.subtitulo}</p>
<div class="lp-acoes"><a class="lp-btn" data-lead href="#/cadastro">${HERO.cta}</a><span class="lp-btn lp-btn--claro">${HERO.ctaSecundario}</span></div>
<p class="lp-nota">${HERO.nota}</p></div>
<div class="lp-topo__visual"><div class="lp-janela"><img src="/landing/painel-1200.webp" srcset="/landing/painel-720.webp 720w, /landing/painel-1200.webp 1200w" sizes="(max-width: 960px) 100vw, 620px" width="1200" height="751" alt="" fetchpriority="high" /></div>
<img class="lp-topo__pdv" src="/landing/pdv-total.webp" width="440" height="420" alt="" /></div>
</div></section><div class="lp-abertura-fundo"></div>`,
        ),
  },
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    // Sem VITE_, só vão para o navegador o ID do pixel e os dados públicos da empresa (rodapé).
    envPrefix: ['VITE_', 'NEXT_PUBLIC_META_PIXEL_ID', 'AGILIZA_CNPJ', 'AGILIZA_RAZAO_SOCIAL'],
    plugins: [
      dominiosNoHtmlPlugin,
      landingInstantaneaPlugin,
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
