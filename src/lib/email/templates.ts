export function getMagicLinkEmailTemplate(magicLink: string, expiresInMinutes: number = 15): { html: string; text: string } {
  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Sign in to Helpdesk</title>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333;
            max-width: 600px;
            margin: 0 auto;
            padding: 20px;
            background-color: #f4f4f4;
          }
          .container {
            background-color: white;
            border-radius: 8px;
            padding: 30px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
          }
          .header {
            text-align: center;
            margin-bottom: 30px;
          }
          .header h1 {
            color: #2563eb;
            margin: 0;
            font-size: 24px;
          }
          .content {
            margin-bottom: 30px;
          }
          .button {
            display: inline-block;
            padding: 12px 24px;
            background-color: #2563eb;
            color: white !important;
            text-decoration: none;
            border-radius: 6px;
            font-weight: 600;
            text-align: center;
          }
          .button-container {
            text-align: center;
            margin: 30px 0;
          }
          .link-text {
            color: #666;
            font-size: 12px;
            word-break: break-all;
            margin-top: 20px;
          }
          .footer {
            text-align: center;
            color: #666;
            font-size: 14px;
            margin-top: 30px;
            padding-top: 20px;
            border-top: 1px solid #e5e5e5;
          }
          .warning {
            background-color: #fef3c7;
            border: 1px solid #f59e0b;
            border-radius: 6px;
            padding: 10px;
            margin-top: 20px;
            font-size: 14px;
            color: #92400e;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>Helpdesk</h1>
          </div>
          
          <div class="content">
            <p>Hello,</p>
            
            <p>You requested a sign-in link for Helpdesk. Click the button below to sign in:</p>
            
            <div class="button-container">
              <a href="${magicLink}" class="button">Sign In to Helpdesk</a>
            </div>
            
            <p class="link-text">
              Or copy and paste this link in your browser:<br>
              ${magicLink}
            </p>
            
            <div class="warning">
              ⚠️ This link will expire in ${expiresInMinutes} minutes and can only be used once.
            </div>
            
            <p>If you didn't request this email, you can safely ignore it.</p>
          </div>
          
          <div class="footer">
            <p>This is an automated message from Helpdesk.</p>
            <p>Please do not reply to this email.</p>
          </div>
        </div>
      </body>
    </html>
  `;

  const text = `
Sign in to Helpdesk

Hello,

You requested a sign-in link for Helpdesk. Click the link below to sign in:

${magicLink}

This link will expire in ${expiresInMinutes} minutes and can only be used once.

If you didn't request this email, you can safely ignore it.

---
This is an automated message from Helpdesk.
Please do not reply to this email.
  `.trim();

  return { html, text };
}