import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ID, identity } from '@/lib/identity'
import { ledger } from '@/lib/ledger'
import { accountBalance, listUsers } from './accounts'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }
const error = (message: string, status: number) =>
  NextResponse.json({ success: false, error: message }, { status, headers })

export async function GET(req: NextRequest) {
  const actor = await identity(req)
  if (!actor) return error('请先登录', 401)
  if (actor.id !== ADMIN_ID) return error('仅管理员可查看', 403)
  const action = req.nextUrl.searchParams.get('action')
  if (action !== 'reports' && action !== 'ranking') return error('未知操作', 400)

  try {
    if (action === 'ranking') {
      const range = req.nextUrl.searchParams.get('range')
      if (range !== 'today' && range !== 'yesterday' && range !== '7' && range !== '30' && range !== 'all') {
        return error('请选择有效的统计时段', 400)
      }
      const { rows, since, until, pendingSync } = await ledger({ action: 'ranking', range })
      return NextResponse.json({ success: true, rows, since, until, pendingSync }, { headers })
    }
    const { ledgerUrl, dailyUrl } = await ledger({ action: 'reports' })
    return NextResponse.json({ success: true, ledgerUrl, dailyUrl }, { headers })
  } catch {
    return error('积分报表暂不可用，请稍后重试', 503)
  }
}

export async function POST(req: NextRequest) {
  const actor = await identity(req)
  if (!actor) return error('请先登录', 401)
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return error('请使用 JSON 请求', 415)
  }
  const body = await req.json().catch(() => null)
  if (!body || typeof body.action !== 'string') return error('请求参数有误', 400)
  const { action, id, amount, requestId } = body
  const admin = actor.id === ADMIN_ID

  try {
    if (action === 'getCredits') {
      const credits = admin ? -1 : await accountBalance(actor.id, actor.email)
      if (credits === null) return error('账号已变更，请重新登录', 401)
      return NextResponse.json({ success: true, credits }, { headers })
    }

    // Old clients used to issue debit and refund requests from the browser.
    if (action === 'deductCredits' || (action === 'addCredits' && !id)) {
      return error('页面已更新，请刷新后重新操作', 410)
    }
    if (!admin) return error('仅管理员可操作', 403)

    if (action === 'listUsers') {
      return NextResponse.json({ success: true, users: await listUsers() }, { headers })
    }

    if (action === 'addCredits') {
      if (typeof id !== 'string' || !/^rec[A-Za-z0-9]+$/.test(id) ||
          !Number.isSafeInteger(amount) || amount <= 0 ||
          typeof requestId !== 'string' ||
          !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(requestId)) {
        return error('请选择有效账号并输入正整数积分', 400)
      }
      const { credits } = await ledger({ action: 'topup', uid: id, amount, requestId })
      if (typeof credits !== 'number') throw new Error('充值状态待确认')
      return NextResponse.json({ success: true, credits }, { headers })
    }

    return error('未知操作', 400)
  } catch {
    return error(action === 'addCredits'
      ? '充值未确认，请先刷新余额和流水，避免重复充值'
      : '账号服务暂不可用，请稍后重试', 503)
  }
}
