import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

export const dir = process.env.DIARY_DIR || '.private'
mkdirSync(dir, { recursive: true, mode: 0o700 })
const db = new DatabaseSync(dir + '/accounts.sqlite')
export function closeAccounts() {
  db.close()
}
db.exec(`
 CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, login TEXT UNIQUE, salt TEXT, hash BLOB);
 CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, account TEXT, expires INTEGER);
`)
const token = () => randomBytes(32).toString('hex')
const digest = (value) => createHash('sha256').update(value).digest('hex')
const derive = promisify(scrypt)
const day = 86400000

export async function createAccount(login, owner = false) {
  const name = login.trim().toLowerCase()
  if (!name || name.length > 64) throw Error('Введите логин до 64 символов')
  const id = owner ? 'diary' : token()
  const salt = token()
  const password = randomBytes(18).toString('base64url')
  const hash = await derive(password, salt, 64)
  const result = db
    .prepare('INSERT INTO accounts VALUES(?,?,?,?) ON CONFLICT DO NOTHING')
    .run(id, name, salt, hash)
  if (!result.changes) throw Error('Логин занят или владелец уже назначен')
  return password
}

export function session(req) {
  const hash = digest(
    req.headers.cookie?.match(/(?:^|; *)diary=([a-f0-9]{64})/)?.[1] || '',
  )
  return db
    .prepare(
      'SELECT id,login,hash_key FROM accounts JOIN (SELECT account,hash AS hash_key FROM sessions WHERE hash=? AND expires>?) ON account=id',
    )
    .get(hash, Date.now())
}
export function logout(user) {
  db.prepare('DELETE FROM sessions WHERE hash=?').run(user.hash_key)
}

const attempts = new Map()
setInterval(() => attempts.clear(), 60000).unref()
export async function login(body, ip) {
  const { password } = body
  const name = String(body.login || '')
    .trim()
    .toLowerCase()
  if (
    !name ||
    name.length > 64 ||
    typeof password !== 'string' ||
    password.length < 10 ||
    password.length > 256
  )
    return
  const key = ip + ':' + Math.floor(Date.now() / 60000)
  attempts.set(key, (attempts.get(key) || 0) + 1)
  if (attempts.get(key) > 20) return
  const account = db.prepare('SELECT * FROM accounts WHERE login=?').get(name)
  const hash = await derive(password, account?.salt || token(), 64)
  if (!account || !timingSafeEqual(hash, account.hash)) return
  const secret = token()
  db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(
    digest(secret),
    account.id,
    Date.now() + 7 * day,
  )
  return secret
}
