import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { Account, AuthForm } from '@/components/Account'
import { listSurprises, userBySession } from '@/lib/accounts.ts'
import { SESSION } from '@/lib/http.ts'

export const metadata: Metadata = { title: 'Аккаунт' }

export default async function Page() {
  const user = userBySession((await cookies()).get(SESSION)?.value ?? '')
  return (
    <div className="editor">
      <header className="bar"><a href="/" className="logo">Романтик</a></header>
      <main className="account">
        {user ? <Account email={user.email} keyHint={user.keyHint} assistant={user.assistant} surprises={listSurprises(user.id)} /> : <AuthForm />}
      </main>
    </div>
  )
}
