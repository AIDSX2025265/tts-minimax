import { headers } from 'next/headers'
import { createHmac, randomUUID } from 'node:crypto'

type Entry =
  | {action: 'begin', uid: string, email: string, requestId: string, chars: number}
  | {action: 'finish', uid: string, requestId: string, success: boolean, reason: string}
  | {action: 'topup', uid: string, requestId: string, amount: number}
  | {action: 'reports'}
  | {action: 'ranking', range: string}

type Result = {
  credits?: number
  ledgerUrl?: string
  dailyUrl?: string
  rows?: unknown[]
  since?: string
  until?: string
  pendingSync?: number
}
export class AccountingError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

export async function ledger(input: Entry): Promise<Result> {
  const body = JSON.stringify({...input, _nonce:randomUUID()})
  const stamp = String(Math.floor(Date.now() / 1000))
  const secret = process.env.TTS_LEDGER_SECRET
  const oidc = process.env.VERCEL_ENV === 'production'
    ? headers().get('x-vercel-oidc-token') || process.env.VERCEL_OIDC_TOKEN : undefined
  const auth = secret
    ? 'HMAC ' + stamp + '.' + createHmac('sha256', secret).update(stamp + '.' + body).digest('hex')
    : oidc ? 'Bearer ' + oidc : ''
  if (!auth) throw new AccountingError(503, '配音记账服务尚未连接')
  const res = await fetch('https://api.dsx365.win/tts-ledger/v1', {
    method: 'POST', cache: 'no-store', redirect: 'error',
    headers: {Authorization: auth, 'Content-Type': 'application/json'},
    body, signal: AbortSignal.timeout(input.action === 'finish' ? 12500 : 18000)
  })
  if (!res.ok) {
    const message = ({402: '积分不足，请联系管理员充值', 409: '请求已提交或有任务待结算，请先查看余额',
      422: '账号信息已变更，请重新登录'} as Record<number,string>)[res.status]
    throw new AccountingError(message ? res.status : 503, message || '记账暂未确认，请先核对余额')
  }
  return await res.json()
}
