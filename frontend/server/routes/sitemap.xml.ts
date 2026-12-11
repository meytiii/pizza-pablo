interface ProductPage {
  results: { slug: string }[]
  next: string | null
}

const STATIC_ROUTES: { path: string; priority: string }[] = [
  { path: '/', priority: '1.0' },
  { path: '/menu', priority: '0.9' },
  { path: '/products', priority: '0.8' },
  { path: '/about', priority: '0.6' },
  { path: '/lucky-wheel', priority: '0.5' },
]

const escapeXml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const siteUrl = String(config.public.siteUrl).replace(/\/+$/, '')
  const apiBase = String(config.public.apiBase).replace(/\/+$/, '')

  const productSlugs: string[] = []
  let offset = 0
  try {
    for (;;) {
      const page = await $fetch<ProductPage>(`${apiBase}/api/v1/storefront/catalog/products/`, {
        query: { limit: 100, offset, available: true },
      })
      for (const product of page.results) productSlugs.push(product.slug)
      if (!page.next || page.results.length === 0) break
      offset += page.results.length
    }
  } catch {
    productSlugs.length = 0
  }

  const entries = [
    ...STATIC_ROUTES.map(route => ({ loc: `${siteUrl}${route.path}`, priority: route.priority })),
    ...productSlugs.map(slug => ({
      loc: `${siteUrl}/products/${encodeURIComponent(slug)}`,
      priority: '0.7',
    })),
  ]

  setHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  setHeader(event, 'Cache-Control', 'public, max-age=3600')

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map(entry =>
      `  <url><loc>${escapeXml(entry.loc)}</loc><priority>${entry.priority}</priority></url>`
    ),
    '</urlset>',
  ].join('\n')
})
