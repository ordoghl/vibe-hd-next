import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withAuth, AuthenticatedRequest } from '@/lib/auth/middleware';
import DOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';

// Initialize DOMPurify for server-side use
const window = new JSDOM('').window;
const purify = DOMPurify(window as unknown as Window & typeof globalThis);

// Sanitize rich text content
function sanitizeContent(content: string): string {
  return purify.sanitize(content, {
    ALLOWED_TAGS: ['b', 'i', 'u', 'strong', 'em', 'p', 'br', 'ul', 'ol', 'li', 'a'],
    ALLOWED_ATTR: ['href', 'target'],
    ALLOW_DATA_ATTR: false,
  });
}

// Type for comment with relations
type CommentWithRelations = {
  id: string;
  ticketId: string;
  authorId: string;
  isInternal: boolean;
  author: {
    id: string;
    role: string;
  };
  ticket: {
    id: string;
    customerId: string;
  };
};

// Helper function to check if user can modify a comment
async function canModifyComment(commentId: string, user: { id: string; role: string }): Promise<{ canModify: boolean; comment?: CommentWithRelations; error?: string }> {
  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    include: {
      author: true,
      ticket: {
        select: {
          id: true,
          customerId: true,
        }
      }
    }
  });

  if (!comment) {
    return { canModify: false, error: 'Comment not found' };
  }

  // Admins can modify any comment
  if (user.role === 'admin') {
    return { canModify: true, comment };
  }

  // Agents can modify their own comments or any comment on tickets they can access
  if (user.role === 'agent') {
    // Can modify own comments
    if (comment.authorId === user.id) {
      return { canModify: true, comment };
    }
    // Can modify comments on any ticket (agents have access to all tickets)
    return { canModify: true, comment };
  }

  // Customers can only modify their own non-internal comments
  if (user.role === 'customer') {
    if (comment.authorId !== user.id) {
      return { canModify: false, error: 'You can only modify your own comments' };
    }
    if (comment.isInternal) {
      return { canModify: false, error: 'Cannot modify internal comments' };
    }
    // Check if customer owns the ticket
    if (comment.ticket.customerId !== user.id) {
      return { canModify: false, error: 'Access denied' };
    }
    return { canModify: true, comment };
  }

  return { canModify: false, error: 'Insufficient permissions' };
}

// PATCH /api/comments/[id] - Edit a comment (agents only, or users editing their own comments)
export const PATCH = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const commentId = request.nextUrl.pathname.split('/').pop();
    const user = request.user!;

    if (!commentId) {
      return NextResponse.json(
        { error: 'Comment ID is required' },
        { status: 400 }
      );
    }

    const body = await request.json();
    const { content } = body;

    // Validate required fields
    if (!content || typeof content !== 'string' || content.trim().length === 0) {
      return NextResponse.json(
        { error: 'Comment content is required and must be non-empty' },
        { status: 400 }
      );
    }

    // Check permissions
    const { canModify, comment, error } = await canModifyComment(commentId, user);
    
    if (!canModify) {
      return NextResponse.json(
        { error: error || 'Access denied' },
        { status: error === 'Comment not found' ? 404 : 403 }
      );
    }

    // Sanitize the content
    const sanitizedContent = sanitizeContent(content);

    // Update the comment
    const updatedComment = await prisma.comment.update({
      where: { id: commentId },
      data: {
        content: sanitizedContent,
        updatedAt: new Date(),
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

    // Update the ticket's updatedAt timestamp
    await prisma.ticket.update({
      where: { id: comment!.ticketId },
      data: { updatedAt: new Date() }
    });

    return NextResponse.json(updatedComment);

  } catch (error) {
    console.error('Failed to update comment:', error);
    return NextResponse.json(
      { error: 'Failed to update comment' },
      { status: 500 }
    );
  }
});

// DELETE /api/comments/[id] - Delete a comment (agents/admins only)
export const DELETE = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const commentId = request.nextUrl.pathname.split('/').pop();
    const user = request.user!;

    if (!commentId) {
      return NextResponse.json(
        { error: 'Comment ID is required' },
        { status: 400 }
      );
    }

    // Check permissions - only agents and admins can delete comments
    if (!['agent', 'admin'].includes(user.role)) {
      return NextResponse.json(
        { error: 'Only agents and admins can delete comments' },
        { status: 403 }
      );
    }

    const comment = await prisma.comment.findUnique({
      where: { id: commentId },
      select: {
        id: true,
        ticketId: true,
        authorId: true,
      }
    });

    if (!comment) {
      return NextResponse.json(
        { error: 'Comment not found' },
        { status: 404 }
      );
    }

    // Soft delete by updating the content and marking as deleted
    // We don't actually delete the comment to maintain audit trail
    await prisma.comment.update({
      where: { id: commentId },
      data: {
        content: '[This comment has been deleted]',
        updatedAt: new Date(),
      }
    });

    // Update the ticket's updatedAt timestamp
    await prisma.ticket.update({
      where: { id: comment.ticketId },
      data: { updatedAt: new Date() }
    });

    return NextResponse.json(
      { message: 'Comment deleted successfully' },
      { status: 200 }
    );

  } catch (error) {
    console.error('Failed to delete comment:', error);
    return NextResponse.json(
      { error: 'Failed to delete comment' },
      { status: 500 }
    );
  }
});