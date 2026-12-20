import { createHmac, timingSafeEqual } from 'node:crypto'
import { getToken } from 'next-auth/jwt'
import type { JWT } from 'next-auth/jwt'
import type { NextRequest } from 'next/server'

export const ADMIN_ID = 'test-admin'
export const ADMIN_EMAIL = 'test@example.com'
export const sessionSecret = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET

// Bind only operator tokens to the current admin password. Rotating it also
// invalidates previously issued admin sessions, without signing out customers.
function adminTag(value: string) {
  if (!sessionSecret || !value) return null
  return createHmac('sha256', sessionSecret).update('tts-admin-v1\0').update(value).digest()
}

export function adminPasswordMatches(input: string) {
  const current = adminTag(process.env.ADMIN_PASSWORD || '')
  const supplied = adminTag(input)
  return !!current && !!supplied && timingSafeEqual(current, supplied)
}

export function currentAdminTag() {
  return adminTag(process.env.ADMIN_PASSWORD || '')?.toString('hex')
}

export function validAdminSession(token: JWT) {
  const tag = currentAdminTag()
  return !!tag && token.adminTag === tag && token.id === ADMIN_ID &&
    token.sub === ADMIN_ID && token.email === ADMIN_EMAIL
}

type Identity = { id: string; name: string; email: string }

export async function identity(req: NextRequest): Promise<Identity | null> {
  if (!sessionSecret) return null
  const token = await getToken({ req, secret: sessionSecret }).catch(() => null)
  if (!token || typeof token.id !== 'string' || token.id !== token.sub ||
      typeof token.email !== 'string' || !token.email.trim()) return null
  if (token.id === ADMIN_ID ? !validAdminSession(token) : !/^rec[A-Za-z0-9]+$/.test(token.id)) return null
  return { id: token.id, name: token.name || '', email: token.email }
}
