// Почты на сайте нет, поэтому забытый пароль меняет администратор:
// npm run reset-password -- user@example.com
import { randomBytes } from 'node:crypto'
import { resetPassword } from '../src/lib/accounts.ts'

const email = process.argv[2]
if (!email) {
  console.error('Укажите почту пользователя')
  process.exit(1)
}
const password = randomBytes(9).toString('base64url')
resetPassword(email, password)
console.log(`Новый пароль для ${email}: ${password}`)
