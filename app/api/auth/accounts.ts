// Server-only, read-only account access. Only tenant tokens are cached.
const APP_TOKEN = 'JhA1whlyBiVg7nkaJxzcqyk3nYf'
const TABLE_ID = 'tblUkpm8W8KFEZZc'
const API = 'https://open.feishu.cn/open-apis'
const recordsUrl = `${API}/bitable/v1/apps/${APP_TOKEN}/tables/${TABLE_ID}/records`

type AccountRecord = { record_id: string; fields: Record<string, unknown> }
let tenant: { token: string; until: number } | undefined

async function accessToken() {
  if (tenant && Date.now() < tenant.until) return tenant.token
  const res = await fetch(`${API}/auth/v3/tenant_access_token/internal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ app_id: process.env.FEISHU_APP_ID, app_secret: process.env.FEISHU_APP_SECRET }),
    cache: 'no-store',
    signal: AbortSignal.timeout(8000)
  })
  const data = await res.json()
  if (!res.ok || data.code || !data.tenant_access_token) throw new Error('账号服务暂不可用')
  tenant = { token: data.tenant_access_token, until: Date.now() + (Number(data.expire) - 300) * 1000 }
  return tenant.token
}

async function read(url: string) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${await accessToken()}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000)
  })
  const data = await res.json()
  if (!res.ok || data.code || !data.data) {
    tenant = undefined
    throw new Error('读取账号失败')
  }
  return data.data
}

function field(value: unknown): string {
  if (Array.isArray(value)) return value.map(part => part?.text ?? part ?? '').join('')
  return String(value ?? '')
}

function profile(row: AccountRecord) {
  return {
    id: row.record_id,
    email: field(row.fields['邮箱']),
    name: field(row.fields['账号名']),
    credits: Number(field(row.fields['积分'])) || 0
  }
}

async function* records(passwords = false): AsyncGenerator<AccountRecord> {
  const seen = new Set<string>()
  const params = new URLSearchParams({ page_size: '500' })
  if (!passwords) params.set('field_names', JSON.stringify(['邮箱', '账号名', '积分']))
  while (true) {
    const page = await read(`${recordsUrl}?${params}`)
    if (!Array.isArray(page.items)) throw new Error('账号列表异常')
    yield* page.items
    if (!page.has_more) return
    if (!page.page_token || seen.has(page.page_token)) throw new Error('账号列表分页异常')
    seen.add(page.page_token)
    params.set('page_token', page.page_token)
  }
}

export async function accountLogin(email: string, password: string) {
  if (!email || !password) return null
  for await (const row of records(true)) {
    if (field(row.fields['邮箱']).trim().toLowerCase() === email &&
        field(row.fields['密码']) === password) return profile(row)
  }
  return null
}

export async function listUsers() {
  const users = []
  for await (const row of records()) users.push(profile(row))
  return users
}

export async function accountBalance(id: string, email: string) {
  const data = await read(`${recordsUrl}/${encodeURIComponent(id)}`)
  const user = profile(data.record)
  if (user.id !== id || user.email.trim().toLowerCase() !== email.trim().toLowerCase()) return null
  return user.credits
}
