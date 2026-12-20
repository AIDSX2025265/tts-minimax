import { NextRequest, NextResponse } from 'next/server'
import { identity } from '@/lib/identity'
import { AccountingError, ledger } from '@/lib/ledger'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

const voices = new Set(['achuan_voice_003','yansangdage002','ywyj_001','dcnzy_003','ysqn_002',
  'keainvsheng001','nengliangnvzhu006','yqnzj_002','ysnlb_002'])
const respond = (data: object, status = 200) => NextResponse.json(data, {
  status, headers: {'Cache-Control': 'private, no-store'}
})

export async function POST(req: NextRequest) {
  const actor = await identity(req)
  if (!actor) return respond({error:'请先登录'},401)
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    return respond({error:'请刷新页面重试'},415)
  const {text,voice = 'achuan_voice_003',emotion = '',speed = 1,requestId} =
    (await req.json().catch(() => null)) || {}
  if (typeof text !== 'string' || !text.trim() || text.length > 1000)
    return respond({error:'请输入 1 到 1000 个字符'},400)
  if (!voices.has(voice) || !['','happy','sad','angry','neutral'].includes(emotion) ||
      ![0.8,1,1.2,1.5].includes(speed)) return respond({error:'配音参数不正确'},400)
  if (typeof requestId !== 'string' || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(requestId))
    return respond({error:'页面已更新，请刷新后再生成'},400)

  const apiKey = process.env.MINIMAX_API_KEY?.trim()
  if (!apiKey) return respond({error:'配音服务暂不可用，未扣费'},503)
  const uid = actor.id
  try {
    await ledger({action:'begin',requestId,uid,email:actor.email,chars:text.length})
  } catch (error) {
    return error instanceof AccountingError ? respond({error:error.message},error.status)
      : respond({error:'记账服务连接中断，请稍后核对余额'},503)
  }
  let audio_url: string | undefined
  let reason = 'network'
  try {
    const url = new URL('https://api.minimaxi.com/v1/t2a_v2')
    const group = process.env.MINIMAX_GROUP_ID?.trim()
    if (group) url.searchParams.set('GroupId',group)
    const response = await fetch(url, {
      method: 'POST', cache: 'no-store', redirect:'error', signal:AbortSignal.timeout(55000),
      headers: {Authorization:'Bearer ' + apiKey,'Content-Type':'application/json'},
      body:JSON.stringify({
        model:'speech-2.6-hd', text,
        voice_setting:{voice_id:voice,speed,pitch:0,vol:1,...(emotion ? {emotion} : {})},
        audio_setting:{sample_rate:44100,bitrate:128000,format:'mp3'}
      })
    })
    reason = 'http_' + response.status
    const data = await response.json()
    const code = data?.base_resp?.status_code
    const hex = data?.data?.audio
    if (typeof code === 'number' && code !== 0) reason = 'provider_' + code
    else if (response.ok) {
      reason = 'invalid_audio'
      if (typeof hex === 'string' && hex.length >= 64 && hex.length % 2 === 0 && /^[0-9a-f]+$/i.test(hex)) {
        const mp3 = Buffer.from(hex,'hex')
        if (mp3.toString('ascii',0,3) === 'ID3' || (mp3[0] === 255 && (mp3[1] & 224) === 224)) {
          const encoded = mp3.toString('base64')
          if (encoded.length < 4400000) {
            audio_url = 'data:audio/mp3;base64,' + encoded
            reason = ''
          } else reason = 'too_large'
        }
      }
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') reason = 'timeout'
  }
  // Only settlement can be replayed. Never repeat a billable synthesis.
  const settle = () => ledger({action:'finish',uid,requestId,success:!!audio_url,reason})
  try {
    const { credits } = await settle().catch(settle)
    if (audio_url) return respond({audio_url,credits})
    const error = reason === 'too_large' ? '音频过长，请拆分文字后重试。本次未扣分。' : '生成失败，本次未扣分。'
    return respond({error,credits},502)
  } catch {
    if (audio_url) return respond({audio_url,pending:true})
    return respond({error:'生成未完成，积分正在核对，请稍后查看余额'},503)
  }
}
