import { useEffect, useState, type FormEvent } from 'react'
import { Alert, Button, Field, Input, Label, Stack, Text } from '@hyperview/ui'
import type { SupabaseClient } from '@supabase/supabase-js'

type Factor = {
  id: string
  setup?: { qr_code: string; secret: string }
}

export function Authenticator({ client }: { client: SupabaseClient }) {
  const [factor, setFactor] = useState<Factor | null>()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)

  useEffect(() => {
    let cancelled = false
    void client.auth.mfa.listFactors().then(({ data, error }) => {
      if (cancelled) return
      if (error) {
        setError(error.message)
      } else if (data.totp.length) {
        setFactor({ id: data.totp[0].id })
      } else if (data.all.some((item) => item.status === 'verified')) {
        setError('This account requires a different verification method. Contact your administrator.')
      } else {
        setFactor(null)
      }
    }).catch(() => {
      if (!cancelled) setError('Unable to check your authenticator. Sign in again.')
    })
    return () => { cancelled = true }
  }, [client])

  async function enroll() {
    setWorking(true)
    setError('')
    try {
      const { data, error } = await client.auth.mfa.listFactors()
      if (error) throw error
      // An interrupted setup leaves an unverified factor without a recoverable QR code.
      for (const item of data.all) {
        if (item.factor_type !== 'totp' || item.status !== 'unverified') continue
        const result = await client.auth.mfa.unenroll({ factorId: item.id })
        if (result.error) throw result.error
      }
      const result = await client.auth.mfa.enroll({ factorType: 'totp', issuer: 'Buy Some Coffee' })
      if (result.error) throw result.error
      setFactor({ id: result.data.id, setup: result.data.totp })
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to set up your authenticator.')
    } finally {
      setWorking(false)
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!factor || working) return
    setWorking(true)
    setError('')
    try {
      const { error } = await client.auth.mfa.challengeAndVerify({ factorId: factor.id, code })
      if (error) throw error
      // MFA_CHALLENGE_VERIFIED supplies the upgraded session to the auth listener.
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to verify the code. Try again.')
      setCode('')
      setWorking(false)
    }
  }

  return (
    <Stack gap="md">
      {error && <Alert tone="danger">{error}</Alert>}
      {factor === undefined && !error && <Text>Checking your authenticator…</Text>}
      {factor === null && (
        <>
          <Text>Set up an authenticator app to protect your finance records and Plaid connections.</Text>
          <Button disabled={working} onClick={enroll}>Set up authenticator</Button>
        </>
      )}
      {factor && (
        <form onSubmit={verify}>
          <Stack gap="md">
            {factor.setup && (
              <>
                <Text>Scan this QR code in your authenticator app, then enter the six-digit code.</Text>
                <img alt="Authenticator setup QR code" src={factor.setup.qr_code} width={200} height={200} />
                <details>
                  <summary>Enter a setup key manually</summary>
                  <code>{factor.setup.secret}</code>
                </details>
              </>
            )}
            <Field>
              <Label htmlFor="auth-code">Authenticator code</Label>
              <Input
                id="auth-code"
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                required
              />
            </Field>
            <Button disabled={working || code.length !== 6} type="submit">
              {working ? 'Verifying…' : 'Verify code'}
            </Button>
          </Stack>
        </form>
      )}
    </Stack>
  )
}
