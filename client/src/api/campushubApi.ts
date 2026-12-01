import axios, { type AxiosInstance } from 'axios'

// Single source of truth for these types lives in the backend's src/types/.
import type { ErrorResponse } from '../../../src/types/common'
import type {
  Reservation,
  ReservationInput,
  ReservationStatus,
} from '../../../src/types/reservation'
import type { Resource, ResourceType } from '../../../src/types/resource'

export type {
  ErrorResponse,
  Reservation,
  ReservationInput,
  ReservationStatus,
  Resource,
  ResourceType,
}

// Relative base URL: in dev the Vite proxy forwards /api to localhost:3000.
const api: AxiosInstance = axios.create({ baseURL: '/api/v1' })

// There's no login screen yet: a dev token from `npm run token` is read from
// client/.env.local and sent with every request. The backend decides who the
// user is from this token, never from the request body.
const accessToken: string | undefined = import.meta.env.VITE_API_TOKEN

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`
  }
  return config
})

/**
 * The signed-in user's id, read from the token's `sub` claim. This is only
 * for display and for building URLs: the server verifies the signature and
 * rejects anything that doesn't match, so decoding here is safe.
 */
export function getCurrentUserId(): string | null {
  if (!accessToken) return null
  try {
    const payload = accessToken.split('.')[1]
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    const sub: unknown = (JSON.parse(json) as { sub?: unknown }).sub
    return typeof sub === 'string' ? sub : null
  } catch {
    return null
  }
}

/** Pulls the API's ErrorResponse message out of a failed request, so components don't touch axios. */
export function getApiErrorMessage(error: unknown): string {
  if (axios.isAxiosError<ErrorResponse>(error)) {
    return error.response?.data?.message ?? error.message
  }
  return error instanceof Error ? error.message : 'Something went wrong'
}

export async function fetchResources(type?: ResourceType): Promise<Resource[]> {
  const response = await api.get<Resource[]>('/resources', {
    params: type ? { type } : undefined,
  })
  return response.data
}

export async function createReservation(
  payload: ReservationInput,
): Promise<Reservation> {
  const response = await api.post<Reservation>('/reservations', payload)
  return response.data
}

export async function fetchUserReservations(
  userId: string,
): Promise<Reservation[]> {
  const response = await api.get<Reservation[]>(
    `/reservations/user/${encodeURIComponent(userId)}`,
  )
  return response.data
}

export async function cancelReservation(
  reservationId: string,
): Promise<Reservation> {
  const response = await api.patch<Reservation>(
    `/reservations/${encodeURIComponent(reservationId)}/cancel`,
  )
  return response.data
}
