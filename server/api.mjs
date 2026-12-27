import { usage } from './context.mjs'
import { manage } from './memory.mjs'
import { session, login, logout } from './auth.mjs'
import { open, update, history } from './diary.mjs'
import { chat, settings } from './provider.mjs'

export function api(env) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json')
    const reply = (status, data = {}) => {
      res.statusCode = status
      res.end(JSON.stringify(data))
    }
    let db
    try {
      const action = req.url.slice(1)
      if (req.headers['sec-fetch-site'] === 'cross-site') return reply(403)
      if (req.method === 'GET' && action === 'history') {
        const user = session(req)
        if (!user) return reply(401)
        db = open(user)
        return reply(200, {
          ...history(db),
          usage: usage(db, user),
          login: user.login,
          provider: db.prepare('SELECT url,model FROM provider').get(),
        })
      }
      if (
        req.method !== 'POST' ||
        req.headers['content-type'] !== 'application/json' ||
        !['http://' + req.headers.host, 'https://' + req.headers.host].includes(
          req.headers.origin,
        )
      )
        return reply(403)
      req.setEncoding('utf8')
      let raw = ''
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 500000) return reply(413)
      }
      const body = JSON.parse(raw)
      const secure = req.headers.origin.startsWith('https:') ? '; Secure' : ''
      const cookie = (val, age) =>
        res.setHeader(
          'Set-Cookie',
          'diary=' +
            val +
            '; HttpOnly; SameSite=Strict; Path=/api; Max-Age=' +
            age +
            secure,
        )
      if (action === 'login') {
        const secret = await login(body, req.socket.remoteAddress)
        if (!secret)
          return reply(401, {
            error: 'Проверьте логин и пароль или повторите через минуту',
          })
        cookie(secret, 604800)
        return reply(200)
      }
      const user = session(req)
      if (!user) return reply(401)
      if (body.account !== user.login) return reply(401)
      if (action === 'logout') {
        logout(user)
        cookie('', 0)
        return reply(200)
      }
      db = open(user)
      if (action === 'chat') {
        const progress = req.headers.accept === 'application/x-ndjson'
          ? (status) => {
              if (!res.headersSent) res.setHeader('Content-Type', 'application/x-ndjson')
              res.write(JSON.stringify({ status }) + '\n')
            }
          : undefined
        await chat(db, user, body, env.AI_LOCAL_BASE, progress)
        if (res.headersSent) return res.end('{"done":true}\n')
      }
      else if (
        [
          'remember',
          'reject',
          'newThread',
          'switchThread',
          'renameThread',
          'deleteThread',
        ].includes(action)
      )
        manage(db, action, body)
      else if (action === 'settings')
        settings(db, user, body, env.AI_LOCAL_BASE)
      else if (
        ['save', 'delete', 'exercise', 'removeExercise'].includes(action)
      )
        update(db, action, body)
      else return reply(404)
      reply(200)
    } catch (e) {
      if (res.headersSent) {
        const error = e.status ? e.message : 'Не удалось завершить запрос.'
        return res.end(JSON.stringify({ error }) + '\n')
      }
      reply(e.status || 400, {
        error: e.status
          ? e.message
          : 'Не удалось обработать запись. Проверьте данные.',
      })
    } finally {
      db?.close()
    }
  }
}
