import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withTicketOwnership, AuthenticatedRequest } from '@/lib/auth/middleware';
import DOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';

// Initialize DOMPurify for server-side use
const window = new JSDOM('').window;
const purify = DOMPurify(window as unknown as Window & typeof globalThis);

// Helper function to get ticket customer ID for ownership checks
async function getTicketCustomerId(request: AuthenticatedRequest): Promise<string> {
  const pathParts = request.nextUrl.pathname.split('/');
  const ticketId = pathParts[pathParts.indexOf('tickets') + 1];
  
  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: { customerId: true }
  });
  
  if (!ticket) {
    throw new Error('Ticket not found');
  }
  
  return ticket.customerId;
}

// Sanitize rich text content
function sanitizeContent(content: string): string {
  return purify.sanitize(content, {
    ALLOWED_TAGS: ['b', 'i', 'u', 'strong', 'em', 'p', 'br', 'ul', 'ol', 'li', 'a'],
    ALLOWED_ATTR: ['href', 'target'],
    ALLOW_DATA_ATTR: false,
  });
}

// GET /api/tickets/[id]/comments - Get comments for a ticket with visibility filtering
export const GET = withTicketOwnership(getTicketCustomerId)(async (request: AuthenticatedRequest) => {
  try {
    const pathParts = request.nextUrl.pathname.split('/');
    const ticketId = pathParts[pathParts.indexOf('tickets') + 1];
    const user = request.user!;

    if (!ticketId) {
      return NextResponse.json(
        { error: 'Ticket ID is required' },
        { status: 400 }
      );
    }

    // Verify ticket exists
    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
    });

    if (!ticket) {
      return NextResponse.json(
        { error: 'Ticket not found' },
        { status: 404 }
      );
    }

    // Build query based on user role
    const whereClause: { ticketId: string; isInternal?: boolean } = { ticketId };
    
    // Customers can only see non-internal comments
    if (user.role === 'customer') {
      whereClause.isInternal = false;
    }
    // Agents, admins, and auditors can see all comments (no additional filter needed)

    const comments = await prisma.comment.findMany({
      where: whereClause,
      include: {
        author: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          }
        },
        attachments: {
          select: {
            id: true,
            filename: true,
            originalName: true,
            mimeType: true,
            size: true,
          }
        }
      },
      orderBy: {
        createdAt: 'asc'
      }
    });

    return NextResponse.json(comments);

  } catch (error) {
    console.error('Failed to fetch comments:', error);
    return NextResponse.json(
      { error: 'Failed to fetch comments' },
      { status: 500 }
    );
  }
});

// POST /api/tickets/[id]/comments - Add a comment to a ticket
export const POST = withTicketOwnership(getTicketCustomerId)(async (request: AuthenticatedRequest) => {
  try {
    const pathParts = request.nextUrl.pathname.split('/');
    const ticketId = pathParts[pathParts.indexOf('tickets') + 1];
    const user = request.user!;

    if (!ticketId) {
      return NextResponse.json(
        { error: 'Ticket ID is required' },
        { status: 400 }
      );
    }

    const body = await request.json();
    const { content, isInternal = false } = body;

    // Validate required fields
    if (!content || typeof content !== 'string' || content.trim().length === 0) {
      return NextResponse.json(
        { error: 'Comment content is required and must be non-empty' },
        { status: 400 }
      );
    }

    // Authorization check for internal comments
    if (isInternal && user.role === 'customer') {
      return NextResponse.json(
        { error: 'Customers cannot create internal comments' },
        { status: 403 }
      );
    }

    // Verify ticket exists
    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      select: { 
        id: true, 
        status: true, 
        firstResponseAt: true,
        customerId: true,
      }
    });

    if (!ticket) {
      return NextResponse.json(
        { error: 'Ticket not found' },
        { status: 404 }
      );
    }

    // Sanitize the content
    const sanitizedContent = sanitizeContent(content);

    // Create the comment
    const comment = await prisma.comment.create({
      data: {
        content: sanitizedContent,
        isInternal: Boolean(isInternal),
        ticketId,
        authorId: user.id,
      },
      include: {
        author: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          }
        },
        attachments: {
          select: {
            id: true,
            filename: true,
            originalName: true,
            mimeType: true,
            size: true,
          }
        }
      }
    });

    // Update ticket's firstResponseAt if this is the first agent response
    if (!ticket.firstResponseAt && ['agent', 'admin'].includes(user.role) && !isInternal) {
      await prisma.ticket.update({
        where: { id: ticketId },
        data: { firstResponseAt: new Date() }
      });
    }

    // Update ticket's updatedAt timestamp
    await prisma.ticket.update({
      where: { id: ticketId },
      data: { updatedAt: new Date() }
    });

    return NextResponse.json(comment, { status: 201 });

  } catch (error) {
    console.error('Failed to create comment:', error);
    return NextResponse.json(
      { error: 'Failed to create comment' },
      { status: 500 }
    );
  }
});