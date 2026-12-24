import { Resend } from 'resend';

const resend = process.env.RESEND_API_KEY
  ? new Resend(process.env.RESEND_API_KEY)
  : null;

const FROM_EMAIL = process.env.RESEND_FROM_EMAIL || 'AutoScout <onboarding@resend.dev>';
const TO_EMAIL = process.env.RESEND_TO_EMAIL || null;

if (!resend) {
  console.warn('⚠️  RESEND_API_KEY not set — feedback emails will be logged only.');
}

/**
 * Send a feedback or contact email to the site owner.
 * @param {{ type: string, name: string|null, email: string|null, message: string }} entry
 */
export async function sendFeedbackEmail(entry) {
  const { type, name, email, message } = entry;
  const label = type === 'contact' ? 'Contact' : 'Feedback';

  if (!resend || !TO_EMAIL) {
    console.log(`[emailService] ${label} (no Resend):`, entry);
    return;
  }

  const subject = `[AutoScout ${label}] from ${name || 'anonymous'}`;

  const html = `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 24px;">
      <h2 style="color: #1836b2; margin-top: 0;">New ${label} – AutoScout</h2>
      <table style="width: 100%; border-collapse: collapse;">
        <tr>
          <td style="padding: 8px 12px; background: #f5f7ff; font-weight: 600; width: 100px; border-radius: 4px 0 0 4px;">Type</td>
          <td style="padding: 8px 12px; background: #f5f7ff;">${label}</td>
        </tr>
        <tr>
          <td style="padding: 8px 12px; font-weight: 600;">Name</td>
          <td style="padding: 8px 12px;">${name || '<em>not provided</em>'}</td>
        </tr>
        <tr>
          <td style="padding: 8px 12px; background: #f5f7ff; font-weight: 600;">Email</td>
          <td style="padding: 8px 12px; background: #f5f7ff;">${email || '<em>not provided</em>'}</td>
        </tr>
      </table>
      <div style="margin-top: 16px; padding: 16px; background: #f9f9f9; border-left: 4px solid #1836b2; border-radius: 0 4px 4px 0;">
        <p style="margin: 0; white-space: pre-wrap; color: #111;">${message}</p>
      </div>
      <p style="margin-top: 24px; font-size: 12px; color: #888;">
        Sent via AutoScout feedback form · ${new Date().toUTCString()}
      </p>
    </div>
  `;

  const { error } = await resend.emails.send({
    from: FROM_EMAIL,
    to: [TO_EMAIL],
    reply_to: email || undefined,
    subject,
    html,
  });

  if (error) {
    throw new Error(`Resend error: ${error.message}`);
  }
}
