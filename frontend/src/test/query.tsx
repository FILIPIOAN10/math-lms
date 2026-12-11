import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, type RenderOptions } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'

/** A fresh cache for one test: nothing another test loaded, no retry before an error shows. */
export function testQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity }, mutations: { retry: 0 } },
  })
}

/** render() inside its own QueryClientProvider; `client` is returned to look at or seed the cache. */
export function renderWithQuery(ui: ReactElement, options: RenderOptions & { client?: QueryClient } = {}) {
  const client = options.client ?? testQueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => {
    const Outer = options.wrapper
    const inner = <QueryClientProvider client={client}>{children}</QueryClientProvider>
    return Outer ? <Outer>{inner}</Outer> : inner
  }
  return { client, ...render(ui, { ...options, wrapper }) }
}
