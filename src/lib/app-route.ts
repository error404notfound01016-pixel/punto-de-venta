export type PublicRoute = 'landing' | 'app'

export function parsePublicRoute(pathname = window.location.pathname, search = window.location.search): PublicRoute {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/entrar' || path === '/app' || path.endsWith('/entrar')) return 'app'
  const params = new URLSearchParams(search)
  if (params.has('billing') || params.get('view') === 'login') return 'app'
  return 'landing'
}

export function goToPublicRoute(route: PublicRoute, options?: { create?: boolean }) {
  const url = new URL(window.location.href)
  if (route === 'app') {
    url.pathname = '/entrar'
    if (options?.create) url.searchParams.set('crear', '1')
    else url.searchParams.delete('crear')
  } else {
    url.pathname = '/'
    url.searchParams.delete('crear')
  }
  window.history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export function wantsCreateBusiness(search = window.location.search): boolean {
  return new URLSearchParams(search).get('crear') === '1'
}
