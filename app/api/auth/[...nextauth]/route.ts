import NextAuth from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import {
  ADMIN_ID, ADMIN_EMAIL, adminPasswordMatches, currentAdminTag, sessionSecret, validAdminSession
} from '@/lib/identity'
import { accountLogin } from '../accounts'

const handler = NextAuth({
  providers: [
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        username: { label: 'Username', type: 'text' },
        password: { label: 'Password', type: 'password' }
      },
      async authorize(credentials) {
        const input = credentials?.email || credentials?.username
        const password = credentials?.password
        if (!sessionSecret || typeof input !== 'string' || typeof password !== 'string' ||
            !password || password.length > 1024) return null
        const email = input.trim().toLowerCase()
        if (!email) return null
        if (email === ADMIN_EMAIL) {
          if (!adminPasswordMatches(password)) return null
          return { id: ADMIN_ID, email, name: '管理员', credits: -1 }
        }
        return accountLogin(email, password).catch(() => {
          throw new Error('账号服务暂不可用，请稍后重试')
        })
      }
    })
  ],
  pages: { signIn: '/auth/signin' },
  session: { strategy: 'jwt' },
  secret: sessionSecret,
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id
        token.email = user.email
        token.name = user.name
        token.credits = (user as { credits?: number }).credits
        if (user.id === ADMIN_ID) token.adminTag = currentAdminTag()
      }
      if (token.id === ADMIN_ID && !validAdminSession(token)) {
        throw new Error('管理员登录已失效')
      }
      return token
    },
    async session({ session, token }) {
      if (session.user) {
        Object.assign(session.user, {
          id: token.id,
          email: token.email,
          name: token.name,
          credits: token.credits
        })
      }
      return session
    }
  }
})

export { handler as GET, handler as POST }
