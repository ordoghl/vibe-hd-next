export interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface EmailService {
  sendEmail(options: EmailOptions): Promise<void>;
}

export class ConsoleEmailService implements EmailService {
  async sendEmail(options: EmailOptions): Promise<void> {
    console.log('');
    console.log('='.repeat(60));
    console.log('📧 EMAIL (Development Mode - Console Output)');
    console.log('='.repeat(60));
    console.log(`To: ${options.to}`);
    console.log(`Subject: ${options.subject}`);
    console.log('-'.repeat(60));
    console.log('HTML Content:');
    console.log(options.html);
    if (options.text) {
      console.log('-'.repeat(60));
      console.log('Text Content:');
      console.log(options.text);
    }
    console.log('='.repeat(60));
    console.log('');
  }
}

export class ProductionEmailService implements EmailService {
  async sendEmail(): Promise<void> {
    // TODO: Implement production email service (SendGrid, AWS SES, etc.)
    throw new Error('Production email service not implemented yet');
  }
}

export function createEmailService(): EmailService {
  const isDevelopment = process.env.NODE_ENV === 'development';
  
  if (isDevelopment) {
    return new ConsoleEmailService();
  }
  
  return new ProductionEmailService();
}