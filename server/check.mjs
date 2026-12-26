export function check(condition, message = 'Проверьте заполненные поля') {
  if (!condition) throw Object.assign(Error(message), { status: 400 })
}
