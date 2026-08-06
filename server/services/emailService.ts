/**
 * Email delivery service.
 *
 * Uses nodemailer with SMTP credentials from environment variables.
 * In development with no SMTP config, emails are printed to stdout instead
 * so the dev flow still works without an email provider.
 *
 * Required env vars (production):
 *   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM
 *
 * Optional:
 *   APP_URL — base URL used in email links (default: http://localhost:5000)
 */

import nodemailer from 'nodemailer'

function getTransport() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env

  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    // Dev mode: log emails to console instead of sending
    return null
  }

  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: parseInt(SMTP_PORT || '587', 10),
    secure: (SMTP_PORT || '587') === '465',
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  })
}

const FROM  = process.env.SMTP_FROM  || 'FarmLens AI <noreply@farmlens.ai>'
const APP_URL = (process.env.APP_URL || 'http://localhost:5000').replace(/\/$/, '')

export async function sendVerificationEmail(
  toEmail: string,
  token: string
): Promise<void> {
  const link = `${APP_URL}/api/auth/verify-email?token=${encodeURIComponent(token)}`

  const html = `
    <p>Welcome to FarmLens AI!</p>
    <p>Click the link below to verify your email address. The link expires in 24 hours.</p>
    <p><a href="${link}">${link}</a></p>
    <p>If you did not create an account, you can ignore this email.</p>
  `
  const text = `Verify your FarmLens AI email: ${link}\nLink expires in 24 hours.`

  await deliver(toEmail, 'Verify your FarmLens AI email', html, text)
}

export async function sendPasswordResetEmail(
  toEmail: string,
  token: string
): Promise<void> {
  const link = `${APP_URL}/reset-password?token=${encodeURIComponent(token)}`

  const html = `
    <p>You requested a password reset for your FarmLens AI account.</p>
    <p>Click the link below to choose a new password. The link expires in 1 hour.</p>
    <p><a href="${link}">${link}</a></p>
    <p>If you did not request this, you can safely ignore this email.</p>
  `
  const text = `Reset your FarmLens AI password: ${link}\nLink expires in 1 hour.`

  await deliver(toEmail, 'Reset your FarmLens AI password', html, text)
}

async function deliver(
  to: string,
  subject: string,
  html: string,
  text: string
): Promise<void> {
  const transport = getTransport()

  if (!transport) {
    // Dev fallback — print to console so the flow is testable without SMTP
    console.log('\n📧 [EmailService DEV — no SMTP configured]')
    console.log(`   To:      ${to}`)
    console.log(`   Subject: ${subject}`)
    console.log(`   Body:    ${text}\n`)
    return
  }

  await transport.sendMail({ from: FROM, to, subject, html, text })
}
