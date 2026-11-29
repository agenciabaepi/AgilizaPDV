import { useEffect, useMemo, useState } from 'react'
import {
  fetchLojaOnlineCategorias,
  fetchLojaOnlineProdutoCategoriaIds,
} from '../lib/loja-online-api'
import {
  buildLojaOnlineMenuCategorias,
  type LojaOnlineMenuCategoria,
} from '../lib/loja-online-categorias'
import { aplicarLojaOnlineMenuConfig, parseLojaOnlineMenuConfig } from '../lib/loja-online-menu'
import { useLojaOnlineStore } from './useLojaOnlineStore'

export function useLojaOnlineMenuCategorias() {
  const { store, ocultarSemEstoque } = useLojaOnlineStore()
  const [menuCategorias, setMenuCategorias] = useState<LojaOnlineMenuCategoria[]>([])
  const [temSemCategoria, setTemSemCategoria] = useState(false)
  const [loading, setLoading] = useState(true)
  const menuJson = store?.loja_online_menu_json ?? null
  const menuConfig = useMemo(() => parseLojaOnlineMenuConfig(menuJson), [menuJson])

  useEffect(() => {
    if (!store?.empresa_id) return
    let cancelled = false
    setLoading(true)
    Promise.all([
      fetchLojaOnlineCategorias(store.empresa_id),
      fetchLojaOnlineProdutoCategoriaIds(store.empresa_id, ocultarSemEstoque),
    ])
      .then(([categorias, { categoriaIds, temSemCategoria: semCat }]) => {
        if (cancelled) return
        setMenuCategorias(
          aplicarLojaOnlineMenuConfig(
            menuConfig,
            categorias,
            buildLojaOnlineMenuCategorias(categorias, categoriaIds)
          )
        )
        setTemSemCategoria(semCat && menuConfig.mostrar_outros)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [store?.empresa_id, ocultarSemEstoque, menuConfig])

  const hasItems = menuCategorias.length > 0 || temSemCategoria
  const mostrarTodos = menuConfig.mostrar_todos

  return useMemo(
    () => ({ menuCategorias, temSemCategoria, loading, hasItems, mostrarTodos }),
    [menuCategorias, temSemCategoria, loading, hasItems, mostrarTodos]
  )
}
