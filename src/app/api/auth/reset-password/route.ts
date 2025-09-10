import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { generateToken } from '@/lib/auth/tokens';
import { createEmailService } from '@/lib/email/email-service';
import { passwordResetEmailTemplate } from '@/lib/email/templates';

export async function POST(request: NextRequest) {
  try {
    const { email } = await request.json();

    if (!email) {
      return NextResponse.json(
        { error: 'Email address is required' },
        { status: 400 }
      );
    }

    // Find user by email
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });

    // Always return success to prevent email enumeration attacks
    // But only send emails to valid agent accounts
    if (user && ['agent', 'admin'].includes(user.role) && user.isActive) {
      // Delete any existing password reset tokens for this user
      await prisma.passwordResetToken.deleteMany({
        where: { email: email.toLowerCase() }
      });

      // Generate new password reset token (valid for 1 hour)
      const resetToken = generateToken(32);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      // Save password reset token to database
      await prisma.passwordResetToken.create({
        data: {
          email: email.toLowerCase(),
          token: resetToken,
          expiresAt,
        }
      });

      // Send password reset email
      const resetUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/agent/reset-password/${resetToken}`;
      
      const emailContent = passwordResetEmailTemplate({
        name: user.name || 'Agent',
        resetUrl,
        expiryMinutes: 60
      });

      const emailService = createEmailService();
      await emailService.sendEmail({
        to: user.email,
        subject: 'Password Reset Request - Helpdesk',
        html: emailContent.html,
        text: emailContent.text,
      });
    }

    // Always return success message to prevent email enumeration
    return NextResponse.json({
      success: true,
      message: 'If your email address is registered as an agent account, you will receive password reset instructions.',
    });

  } catch (error) {
    console.error('Password reset request error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}