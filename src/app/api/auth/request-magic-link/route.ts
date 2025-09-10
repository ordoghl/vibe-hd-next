import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { generateMagicLinkToken } from '@/lib/auth/tokens';
import { createEmailService } from '@/lib/email/email-service';
import { getMagicLinkEmailTemplate } from '@/lib/email/templates';

const MAGIC_LINK_EXPIRY_MINUTES = 15;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email } = body;

    // Validate email
    if (!email || typeof email !== 'string') {
      return NextResponse.json(
        { error: 'Email is required' },
        { status: 400 }
      );
    }

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json(
        { error: 'Invalid email address' },
        { status: 400 }
      );
    }

    // Clean up any expired magic links for this email
    await prisma.magicLink.deleteMany({
      where: {
        email: email.toLowerCase(),
        OR: [
          { expiresAt: { lte: new Date() } },
          { used: true }
        ]
      }
    });

    // Generate magic link token
    const token = generateMagicLinkToken();
    const expiresAt = new Date(Date.now() + MAGIC_LINK_EXPIRY_MINUTES * 60 * 1000);

    // Save magic link to database
    await prisma.magicLink.create({
      data: {
        email: email.toLowerCase(),
        token,
        expiresAt,
        used: false
      }
    });

    // Construct magic link URL
    const host = request.headers.get('host') || 'localhost:3001';
    const protocol = process.env.NODE_ENV === 'production' ? 'https' : 'http';
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || `${protocol}://${host}`;
    
    const magicLink = `${baseUrl}/api/auth/verify/${token}`;

    // Send email
    const emailService = createEmailService();
    const { html, text } = getMagicLinkEmailTemplate(magicLink, MAGIC_LINK_EXPIRY_MINUTES);
    
    await emailService.sendEmail({
      to: email,
      subject: 'Sign in to Helpdesk',
      html,
      text
    });

    return NextResponse.json(
      { 
        message: 'Magic link sent to your email address',
        expiresInMinutes: MAGIC_LINK_EXPIRY_MINUTES
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Error sending magic link:', error);
    return NextResponse.json(
      { error: 'Failed to send magic link' },
      { status: 500 }
    );
  }
}