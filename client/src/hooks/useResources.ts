import { useEffect, useState } from 'react'
import {
  fetchResources,
  getApiErrorMessage,
  type Resource,
  type ResourceType,
} from '../api/campushubApi'

export interface UseResourcesResult {
  resources: Resource[]
  loading: boolean
  error: string | null
}

/**
 * Loads the resource catalog, filtered by type when one is given.
 * Reloads whenever the type changes; ignores responses from stale requests.
 */
export function useResources(type?: ResourceType): UseResourcesResult {
  const [resources, setResources] = useState<Resource[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let ignore = false

    async function load(): Promise<void> {
      setLoading(true)
      setError(null)
      try {
        const data = await fetchResources(type)
        if (!ignore) setResources(data)
      } catch (err: unknown) {
        if (!ignore) setError(getApiErrorMessage(err))
      } finally {
        if (!ignore) setLoading(false)
      }
    }

    void load()
    return (): void => {
      ignore = true
    }
  }, [type])

  return { resources, loading, error }
}
