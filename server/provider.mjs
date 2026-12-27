import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { lookup } from 'node:dns/promises'
import https from 'node:https'
import http from 'node:http'
import ipaddr from 'ipaddr.js'
import { dir } from './auth.mjs'
import { check } from './check.mjs'
import { runChat, tool } from './context.mjs'

function key() {
  const path = dir + '/master.key'
  try {
    writeFileSync(path, randomBytes(32), { flag: 'wx', mode: 0o600 })
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
  }
  return readFileSync(path)
}
function endpoint(base, allowed) {
  const url = new URL(base)
  check(
    !url.username && !url.password && !url.search && !url.hash,
    'Укажите базовый URL без параметров и пароля',
  )
  url.pathname =
    url.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/, '') +
    '/chat/completions'
  const trusted =
    allowed &&
    url.href === new URL(allowed.replace(/\/+$/, '') + '/chat/completions').href
  check(
    url.protocol === 'https:' || (trusted && url.protocol === 'http:'),
    'Нужен HTTPS или разрешённый сервером LiteLLM',
  )
  return { url, trusted }
}
export function settings(db, user, body, allowed) {
  if (body.remove) return db.exec('DELETE FROM provider')
  const { url, model, token, capacity = 32768 } = body
  check(
    Number.isSafeInteger(capacity) && capacity >= 4096 && capacity <= 2000000,
    'Укажите окно от 4096 до 2 000 000 токенов',
  )
  check(typeof url === 'string' && typeof model === 'string' && model.trim())
  endpoint(url, allowed)
  const old = db.prepare('SELECT * FROM provider').get()
  let secret = old?.secret
  if (token) {
    check(typeof token === 'string' && token.trim() && token.length <= 4096)
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key(), iv)
    cipher.setAAD(Buffer.from(JSON.stringify([user.id, url])))
    const encrypted = Buffer.concat([
      cipher.update(token.trim(), 'utf8'),
      cipher.final(),
    ])
    secret = Buffer.concat([iv, cipher.getAuthTag(), encrypted])
  } else check(old?.url === url, 'Для нового адреса введите ключ заново')
  db.prepare('INSERT OR REPLACE INTO provider VALUES(1,?,?,?)').run(
    url,
    model.trim(),
    secret,
  )
  db.prepare('UPDATE assistant_state SET capacity=?').run(capacity)
}

async function send(base, allowed, secret, payload) {
  const { url, trusted } = endpoint(base, allowed)
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const { address, family } = await lookup(host)
  check(
    trusted || ipaddr.process(address).range() === 'unicast',
    'Закрытый адрес провайдера',
  )
  const transport = url.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const req = transport.request(
      url,
      {
        method: 'POST',
        agent: false,
        family,
        lookup: (_host, _opts, cb) => cb(null, address, family),
        signal: AbortSignal.timeout(90000),
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + secret,
        },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume()
          reject(Error(String(res.statusCode)))
          return
        }
        let data = ''
        res.setEncoding('utf8')
        res.on('error', reject)
        res.on('data', (part) => {
          data += part
          if (data.length > 1000000) res.destroy(Error('size'))
        })
        res.on('end', () => {
          try {
            resolve(JSON.parse(data).choices[0].message)
          } catch (e) {
            reject(e)
          }
        })
      },
    )
    req.on('error', reject)
    req.end(JSON.stringify(payload))
  })
}
export async function chat(db, user, body, allowed, progress) {
  const p = db.prepare('SELECT * FROM provider').get()
  check(p, 'Настройте подключение в разделе «Модель»')
  check(
    p.url === body.provider?.url && p.model === body.provider?.model,
    'Настройки изменились. Обновите страницу.',
  )
  check(
    body.refresh === true ||
      (typeof body.prompt === 'string' &&
        body.prompt.trim() &&
        body.prompt.length <= 5000),
  )
  const decipher = createDecipheriv('aes-256-gcm', key(), p.secret.slice(0, 12))
  decipher.setAuthTag(p.secret.slice(12, 28))
  decipher.setAAD(Buffer.from(JSON.stringify([user.id, p.url])))
  const token = Buffer.concat([
    decipher.update(p.secret.slice(28)),
    decipher.final(),
  ]).toString()
  let native = true
  await runChat(db, user, body, async (messages, tools, max_tokens) => {
    const payload = { model: p.model, messages, max_tokens }
    try {
      if (tools && native) {
        try {
          return await send(p.url, allowed, token, {
            ...payload,
            tools: [tool],
          })
        } catch (e) {
          if (!['400', '422'].includes(e.message)) throw e
          native = false
        }
      }
      return await send(p.url, allowed, token, payload)
    } catch {
      check(
        false,
        'Нет ответа. Проверьте URL, ключ, модель и размер контекста.',
      )
    }
  }, progress)
}
