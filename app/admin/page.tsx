'use client'

import { signIn, signOut, useSession } from 'next-auth/react'
import { useState, useEffect, useRef } from 'react'

interface User {
  id: string
  name: string
  email: string
  credits: number
}

interface Reports {
  ledgerUrl: string
  dailyUrl: string
}

type Usage = {
  uid: string
  name: string
  email: string
  chars: number
  credits: number
  equivalent: number
  success: number
  failed: number
  pending: number
}

interface Ranking {
  rows: Usage[]
  since: string
  until: string
  pendingSync: number
}

const ranges = [
  ['today', '今天'], ['yesterday', '昨天'], ['7', '近 7 天'], ['30', '近 30 天'], ['all', '累计']
] as const
const number = new Intl.NumberFormat('zh-CN')
const account = (row: Usage) => row.uid === 'test-admin' ? '管理员' : row.name || row.email || row.uid

function UsageRanking({ refresh }: { refresh: number }) {
  const [range, setRange] = useState<typeof ranges[number][0]>('today')
  const [sort, setSort] = useState<'equivalent' | 'credits'>('equivalent')
  const [data, setData] = useState<Ranking | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setData(null)
    setError(false)
    fetch(`/api/auth?action=ranking&range=${range}`, { cache: 'no-store', signal })
      .then(async res => {
        const result = await res.json()
        if (!res.ok || !result.success || !Array.isArray(result.rows)) throw new Error()
        if (!signal.aborted) setData(result)
      })
      .catch(() => {
        if (!signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [range, refresh])

  const rows = [...(data?.rows ?? [])].sort((a, b) => b[sort] - a[sort] || b.chars - a.chars || a.uid.localeCompare(b.uid))
  const total = (field: 'equivalent' | 'credits' | 'chars' | 'success' | 'failed' | 'pending') =>
    number.format(rows.reduce((sum, row) => sum + row[field], 0))
  const metric = sort === 'equivalent' ? '等值积分' : '实扣积分'
  const top = rows[0]
  const leaders = top && top[sort] > 0 ? rows.filter(row => row[sort] === top[sort]) : []

  return (
    <>
      <div className="flex flex-wrap justify-between items-center gap-3 mt-5">
        <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl" role="group" aria-label="统计周期">
          {ranges.map(([value, label]) => (
            <button key={value} aria-pressed={range === value} onClick={() => setRange(value)}
              className={`py-2 px-3 rounded-lg text-sm ${range === value ? 'bg-white text-blue-700 shadow-sm font-semibold' : 'text-slate-600 hover:text-blue-700'}`}>
              {label}
            </button>
          ))}
        </div>
        <select aria-label="用量排序" className="rounded-lg border border-slate-200 py-2 pl-3 pr-10 text-sm"
          value={sort} onChange={e => setSort(e.target.value === 'credits' ? 'credits' : 'equivalent')}>
          <option value="equivalent">按等值积分从高到低</option>
          <option value="credits">按实扣积分从高到低</option>
        </select>
      </div>
      {error ? (
        <p role="alert" className="mt-4 text-red-700">暂时无法读取配音用量，请刷新或重新登录。</p>
      ) : !data ? (
        <p role="status" className="mt-4 text-slate-600">正在统计站内配音用量…</p>
      ) : (
        <div className="mt-4 text-sm tabular-nums">
          <div className="flex flex-wrap gap-2 justify-between text-slate-600">
            <span>北京时间 · {data.since === data.until ? data.until : `${data.since || '上线'} 至 ${data.until}`}</span>
            <span className={data.pendingSync > 0 ? 'text-amber-800' : 'text-emerald-700'}>待同步到飞书 {number.format(data.pendingSync)} 条</span>
          </div>
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
            {[
              ['等值积分', total('equivalent')], ['实扣积分', total('credits')],
              ['配音字数', total('chars')], ['成功次数', total('success')]
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-slate-50 p-4">
                <dt className="text-slate-600">{label}</dt>
                <dd className="text-xl md:text-2xl font-semibold text-slate-900 mt-1 break-all">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2 justify-between mt-5 mb-3 text-slate-600">
            <p className="break-all">
              {leaders.length > 0 && <><strong className="text-blue-700">{account(top)}{leaders.length > 1 ? ` 等 ${leaders.length} 个账号并列` : ''}</strong> {metric}最高，{number.format(top[sort])} 分</>}
              {rows.length > 0 && !leaders.length && `这段时间没有产生${metric}。`}
            </p>
            <p>失败 {total('failed')} 次 · 待确认 {total('pending')} 次</p>
          </div>
          {rows.length === 0 ? (
            <p className="text-center py-6 text-slate-600 bg-slate-50 rounded-xl">这段时间暂无配音记录。</p>
          ) : (
            <div className="max-h-96 overflow-auto rounded-xl border border-slate-200">
              <table aria-label="账号配音用量排名" className="w-full text-right text-slate-700 whitespace-nowrap">
                <thead className="sticky top-0 bg-slate-50 text-slate-600 z-10">
                  <tr>
                    <th className="p-3 text-left">账号</th>
                    <th className="p-3" aria-sort={sort === 'equivalent' ? 'descending' : undefined}>等值积分{sort === 'equivalent' && ' ↓'}</th>
                    <th className="p-3" aria-sort={sort === 'credits' ? 'descending' : undefined}>实扣积分{sort === 'credits' && ' ↓'}</th>
                    <th className="p-3">配音字数</th><th className="p-3">成功</th><th className="p-3">失败</th><th className="p-3">待确认</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(row => (
                    <tr key={row.uid} className="border-t border-slate-100 hover:bg-slate-50">
                      <th className="p-3 text-left font-medium text-slate-900 min-w-[10rem] max-w-xs whitespace-normal break-all">
                        {account(row)}
                        {row.uid !== 'test-admin' && <small className="block text-xs font-normal text-slate-500">{row.name && row.email && row.email + ' · '}{row.uid}</small>}
                      </th>
                      <td className={`p-3 ${sort === 'equivalent' ? 'font-semibold text-blue-700' : ''}`}>{number.format(row.equivalent)}</td>
                      <td className={`p-3 ${sort === 'credits' ? 'font-semibold text-blue-700' : ''}`}>{number.format(row.credits)}</td>
                      <td className="p-3">{number.format(row.chars)}</td>
                      <td className="p-3">{number.format(row.success)}</td>
                      <td className="p-3">{number.format(row.failed)}</td>
                      <td className="p-3">{number.format(row.pending)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      <p className="mt-4 text-sm text-slate-600 leading-relaxed">
        等值积分按配音计费标准折算，包含管理员用量。管理员实扣 0 分。仅统计流水上线后的站内配音，不含直接使用 MiniMax API Key 的调用。
      </p>
    </>
  )
}

export default function Admin() {
  const { data: session, status } = useSession()
  const isAdmin = session?.user && 'id' in session.user && session.user.id === 'test-admin'
  const [users, setUsers] = useState<User[]>([])
  const [reports, setReports] = useState<Reports | null>(null)
  const [reportsError, setReportsError] = useState('')
  const [usersError, setUsersError] = useState('')
  const [tab, setTab] = useState<'users' | 'codes'>('users')
  const [query, setQuery] = useState('')
  const [targetId, setTargetId] = useState('')
  const [amount, setAmount] = useState('10000')
  const [showWechat, setShowWechat] = useState(false)
  const [loading, setLoading] = useState(false)
  const [recharging, setRecharging] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const submitting = useRef(false)
  const rechargeForm = useRef<HTMLFormElement>(null)
  const target = users.find(u => u.id === targetId)
  const filtered = users.filter(user =>
    [user.email, user.name, user.id].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  )

  useEffect(() => {
    if (!isAdmin) {
      setUsers([])
      setReports(null)
      setTargetId('')
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    setLoading(true)
    setUsersError('')
    setReportsError('')
    fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'listUsers' }),
      signal
    }).then(async res => {
      const data = await res.json()
      if (!res.ok || !Array.isArray(data.users)) throw new Error()
      if (!signal.aborted) setUsers(data.users)
    }).catch(() => {
      if (!signal.aborted) {
        setUsers([])
        setTargetId('')
        setUsersError('账号列表加载失败，请刷新或重新登录。')
      }
    }).finally(() => {
      if (!signal.aborted) setLoading(false)
    })

    fetch('/api/auth?action=reports', { cache: 'no-store', signal }).then(async res => {
      const data = await res.json()
      if (!res.ok || !data.dailyUrl?.startsWith('https://') || !data.ledgerUrl?.startsWith('https://')) {
        throw new Error()
      }
      if (!signal.aborted) setReports(data)
    }).catch(() => {
      if (!signal.aborted) {
        setReports(null)
        setReportsError('报表链接加载失败，请刷新。')
      }
    })
    return () => controller.abort()
  }, [isAdmin, refresh])

  const rechargeUser = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!target || !isAdmin || loading || submitting.current) return
    const value = Number(amount)
    if (!Number.isSafeInteger(value) || value <= 0) {
      alert('请填写正整数积分')
      return
    }
    if (!confirm(`确认给 ${target.name || target.email}（${target.id}）充值 ${value} 积分？`)) return
    submitting.current = true
    setRecharging(true)
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'addCredits', id: target.id, amount: value, requestId: crypto.randomUUID() })
      })
      const data = await res.json()
      if (res.ok && data.success) {
        alert(`已给 ${target.email} 充值 ${value} 积分。`)
      } else {
        alert(data.error || '充值未确认，请先核对流水和余额。')
      }
    } catch {
      alert('未收到充值结果，请先核对流水和余额，避免重复充值。')
    } finally {
      submitting.current = false
      setTargetId('')
      setRecharging(false)
      setRefresh(n => n + 1)
    }
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full text-center bg-white border border-gray-200 rounded-2xl p-8">
          <h1 className="text-2xl font-bold text-gray-900 mb-6">管理后台</h1>
          {status === 'loading' ? <p>正在确认登录状态…</p> : (
            <>
              <p className="text-gray-700 mb-4">{session ? '当前账号没有管理员权限。' : '请使用配音站管理员账号登录。'}</p>
              <button onClick={() => signIn(undefined, { callbackUrl: '/admin' })} className="w-full py-4 bg-gradient-to-r from-blue-500 to-sky-500 text-white rounded-xl font-medium">
                {session ? '切换账号' : '管理员登录'}
              </button>
              <a href="/" className="inline-block mt-5 text-sm text-gray-600">返回配音坊</a>
            </>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-slate-100 p-6">
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-wrap gap-4 justify-between items-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900">管理后台</h1>
          <div className="flex flex-wrap gap-4">
            <a href="/" className="px-4 py-2 bg-white text-gray-700 rounded-lg">返回配音坊</a>
            <button onClick={() => setShowWechat(!showWechat)} className="px-4 py-2 bg-blue-500 text-white rounded-lg">微信收款码</button>
            <button onClick={() => signOut({ callbackUrl: '/' })} className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg">退出</button>
          </div>
        </div>

        {showWechat && (
          <div className="mb-8 p-6 bg-white border border-gray-200 rounded-2xl">
            <h2 className="text-xl font-bold text-gray-900 mb-4">微信收款码</h2>
            <div className="p-4 bg-gray-100 rounded-lg inline-block"><p className="text-gray-700">请添加微信</p></div>
          </div>
        )}

        <section className="mb-6 bg-white border border-gray-200 rounded-2xl p-6">
          <div className="flex flex-wrap gap-3 items-center justify-between">
            <h2 className="text-xl font-bold text-gray-900">站内配音用量</h2>
            <button disabled={loading || recharging} onClick={() => setRefresh(n => n + 1)} className="text-blue-700 disabled:opacity-50">刷新</button>
          </div>
          <UsageRanking refresh={refresh} />
          {reports ? (
            <div className="flex flex-wrap gap-3 mt-4">
              <a href={reports.dailyUrl} target="_blank" rel="noopener noreferrer" className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg">查看飞书积分日报 ↗</a>
              <a href={reports.ledgerUrl} target="_blank" rel="noopener noreferrer" className="px-4 py-2 border border-blue-200 text-blue-700 rounded-lg hover:bg-blue-50">查看逐笔流水 ↗</a>
            </div>
          ) : <p className="mt-3 text-gray-600">{reportsError || '正在读取报表链接…'}</p>}
        </section>

        <div className="flex flex-wrap gap-4 mb-6">
          <button onClick={() => setTab('users')} className={`px-6 py-3 rounded-lg ${tab === 'users' ? 'bg-blue-500 text-white' : 'bg-white text-gray-600'}`}>用户管理 ({users.length})</button>
          <button onClick={() => setTab('codes')} className={`px-6 py-3 rounded-lg ${tab === 'codes' ? 'bg-blue-500 text-white' : 'bg-white text-gray-600'}`}>兑换码管理</button>
        </div>

        {tab === 'users' && (
          <div className="space-y-6">
            <form ref={rechargeForm} onSubmit={rechargeUser} className="p-6 bg-white border border-gray-200 rounded-2xl">
              <h2 className="text-xl font-bold text-gray-900 mb-4">手动充值</h2>
              <div className="flex flex-wrap gap-4 items-center">
                <select aria-label="充值账号" disabled={loading || recharging} required value={targetId} onChange={e => setTargetId(e.target.value)} className="w-full sm:flex-1 min-w-0 max-w-full p-3 bg-white border border-gray-300 rounded-xl text-gray-900">
                  <option value="">选择账号，邮箱相同时请核对记录 ID</option>
                  {users.map(u => <option key={u.id} value={u.id}>{u.name} · {u.email} · {u.id} · 余额 {u.credits}</option>)}
                </select>
                <input aria-label="充值积分" type="number" min="1" step="1" required disabled={recharging} value={amount} onChange={e => setAmount(e.target.value)} className="w-32 p-3 bg-white border border-gray-300 rounded-xl text-gray-900" />
                <button type="submit" disabled={loading || recharging || !target} className="px-6 py-3 bg-blue-500 text-white rounded-xl disabled:opacity-50">{recharging ? '充值中…' : '充值'}</button>
              </div>
            </form>
            <div className="bg-white border border-gray-200 rounded-2xl overflow-x-auto">
              <div className="p-4">
                <input aria-label="查找账号" type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="按账号名、邮箱或记录 ID 查找" className="p-3 w-full max-w-md bg-white border border-gray-300 rounded-xl text-gray-900" />
                {usersError && <p role="alert" className="mt-3 text-red-700">{usersError}</p>}
                {loading && <p className="mt-3 text-gray-600">正在读取余额…</p>}
              </div>
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr><th className="p-4 text-left text-gray-700">账号名</th><th className="p-4 text-left text-gray-700">邮箱</th><th className="p-4 text-left text-gray-700">记录 ID</th><th className="p-4 text-left text-gray-700">积分</th><th className="p-4 text-left text-gray-700">操作</th></tr>
                </thead>
                <tbody>
                  {filtered.map(user => (
                    <tr key={user.id} className="border-t border-gray-100">
                      <td className="p-4 text-gray-900">{user.name}</td>
                      <td className="p-4 text-gray-900">{user.email}</td>
                      <td className="p-4 text-gray-600">{user.id}</td>
                      <td className="p-4 text-blue-600">{user.credits}</td>
                      <td className="p-4"><button disabled={recharging || loading} onClick={() => {setTargetId(user.id); rechargeForm.current?.scrollIntoView({ block: 'center' })}} className="text-blue-700 whitespace-nowrap">选中充值</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'codes' && (
          <div className="p-6 bg-white border border-gray-200 rounded-2xl">
            <h2 className="text-xl font-bold text-gray-900 mb-4">兑换码功能开发中...</h2>
          </div>
        )}
      </div>
    </div>
  )
}
