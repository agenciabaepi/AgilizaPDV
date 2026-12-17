import { useEffect, useRef, useState } from 'react'
import { miniaturaPronta, obterMiniatura } from '../lib/produto-thumb'

/** <img> da foto do produto em miniatura; só baixa quando o card está perto de aparecer na tela. */
export function ProdutoMiniatura({ src }: { src: string }) {
  const ref = useRef<HTMLImageElement>(null)
  const [local, setLocal] = useState(() => miniaturaPronta(src))

  useEffect(() => {
    const pronta = miniaturaPronta(src)
    setLocal(pronta)
    const el = ref.current
    if (pronta || !el) return
    let cancelado = false
    const carregar = () => {
      void obterMiniatura(src).then((url) => {
        if (!cancelado) setLocal(url)
      })
    }
    if (typeof IntersectionObserver === 'undefined') {
      carregar()
      return () => {
        cancelado = true
      }
    }
    const observador = new IntersectionObserver(
      (entradas) => {
        if (!entradas.some((e) => e.isIntersecting)) return
        observador.disconnect()
        carregar()
      },
      { rootMargin: '300px' }
    )
    observador.observe(el)
    return () => {
      cancelado = true
      observador.disconnect()
    }
  }, [src])

  return <img ref={ref} src={local} alt="" decoding="async" />
}
