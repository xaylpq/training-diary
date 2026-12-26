import { createAccount } from './auth.mjs'

const [name, flag, ...rest] = process.argv.slice(2)
if (!name || name.startsWith('-') || (flag && flag !== '--owner') || rest.length) {
  console.error('npm run user:add -- <логин> [--owner]')
  process.exitCode = 1
} else {
  try {
    const password = await createAccount(name, flag === '--owner')
    console.log('Пароль показывается только один раз. Передайте его лично.')
    console.log(password)
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
