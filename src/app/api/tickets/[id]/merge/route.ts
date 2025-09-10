import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withAuth, AuthenticatedRequest } from '@/lib/auth/middleware';

// POST /api/tickets/[id]/merge - Merge duplicate tickets (agents/admins only)
export const POST = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const sourceTicketId = request.nextUrl.pathname.split('/').slice(-2, -1)[0];
    const user = request.user!;

    if (!sourceTicketId) {
      return NextResponse.json(
        { error: 'Source ticket ID is required' },
        { status: 400 }
      );
    }

    // Only agents and admins can merge tickets
    if (!['agent', 'admin'].includes(user.role)) {
      return NextResponse.json(
        { error: 'Only agents and admins can merge tickets' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { targetTicketId, reason } = body;

    if (!targetTicketId) {
      return NextResponse.json(
        { error: 'Target ticket ID is required' },
        { status: 400 }
      );
    }

    if (sourceTicketId === targetTicketId) {
      return NextResponse.json(
        { error: 'Cannot merge a ticket with itself' },
        { status: 400 }
      );
    }

    // Fetch both tickets to ensure they exist and get their data
    const [sourceTicket, targetTicket] = await Promise.all([
      prisma.ticket.findUnique({
        where: { id: sourceTicketId },
        include: {
          comments: {
            include: {
              author: {
                select: { id: true, email: true, name: true, role: true }
              },
              attachments: true
            }
          },
          attachments: true,
          customer: {
            select: { id: true, email: true, name: true }
          }
        }
      }),
      prisma.ticket.findUnique({
        where: { id: targetTicketId },
        include: {
          customer: {
            select: { id: true, email: true, name: true }
          }
        }
      })
    ]);

    if (!sourceTicket) {
      return NextResponse.json(
        { error: 'Source ticket not found' },
        { status: 404 }
      );
    }

    if (!targetTicket) {
      return NextResponse.json(
        { error: 'Target ticket not found' },
        { status: 404 }
      );
    }

    // Prevent merging already closed tickets
    if (sourceTicket.status === 'closed') {
      return NextResponse.json(
        { error: 'Cannot merge closed tickets' },
        { status: 400 }
      );
    }

    if (targetTicket.status === 'closed') {
      return NextResponse.json(
        { error: 'Cannot merge into a closed ticket' },
        { status: 400 }
      );
    }

    // Use a transaction to ensure data consistency
    const result = await prisma.$transaction(async (tx) => {
      // 1. Move all comments from source to target ticket
      if (sourceTicket.comments.length > 0) {
        await tx.comment.updateMany({
          where: { ticketId: sourceTicketId },
          data: { ticketId: targetTicketId }
        });
      }

      // 2. Move all direct ticket attachments from source to target
      if (sourceTicket.attachments.length > 0) {
        await tx.attachment.updateMany({
          where: { 
            ticketId: sourceTicketId,
            commentId: null // Only direct ticket attachments
          },
          data: { ticketId: targetTicketId }
        });
      }

      // 3. Add a merge notification comment to the target ticket
      const mergeComment = await tx.comment.create({
        data: {
          ticketId: targetTicketId,
          authorId: user.id,
          content: `<p><strong>Ticket Merged</strong></p>
<p>This ticket has been merged with ticket <strong>${sourceTicket.ticketNumber}</strong> by ${user.name || user.email}.</p>
<p><strong>Original ticket details:</strong></p>
<ul>
<li><strong>Subject:</strong> ${sourceTicket.subject}</li>
<li><strong>Customer:</strong> ${sourceTicket.customer.name || sourceTicket.customer.email}</li>
<li><strong>Status:</strong> ${sourceTicket.status}</li>
<li><strong>Priority:</strong> ${sourceTicket.priority}</li>
</ul>
${reason ? `<p><strong>Merge reason:</strong> ${reason}</p>` : ''}`,
          isInternal: true
        }
      });

      // 4. Add a merge reference comment to the source ticket before closing
      await tx.comment.create({
        data: {
          ticketId: sourceTicketId,
          authorId: user.id,
          content: `<p><strong>Ticket Merged</strong></p>
<p>This ticket has been merged into ticket <strong>${targetTicket.ticketNumber}</strong> by ${user.name || user.email}.</p>
<p>All comments and attachments have been moved to the target ticket.</p>
${reason ? `<p><strong>Merge reason:</strong> ${reason}</p>` : ''}`,
          isInternal: true
        }
      });

      // 5. Close the source ticket and mark it as merged
      await tx.ticket.update({
        where: { id: sourceTicketId },
        data: {
          status: 'closed',
          resolvedAt: new Date(),
          // Add merge information to description
          description: sourceTicket.description + 
            `\n\n<hr><p><em><strong>Note:</strong> This ticket was merged into ${targetTicket.ticketNumber} on ${new Date().toISOString().split('T')[0]}.</em></p>`
        }
      });

      // 6. Update target ticket's priority if source had higher priority
      const priorityOrder = { low: 1, medium: 2, high: 3, urgent: 4 };
      const shouldUpdatePriority = priorityOrder[sourceTicket.priority as keyof typeof priorityOrder] > 
                                 priorityOrder[targetTicket.priority as keyof typeof priorityOrder];

      if (shouldUpdatePriority) {
        await tx.ticket.update({
          where: { id: targetTicketId },
          data: { priority: sourceTicket.priority }
        });
      }

      // 7. Ensure target ticket is not closed
      if (targetTicket.status === 'resolved') {
        await tx.ticket.update({
          where: { id: targetTicketId },
          data: { 
            status: 'in_progress',
            resolvedAt: null
          }
        });
      }

      return { mergeCommentId: mergeComment.id };
    });

    // Return success response
    return NextResponse.json({
      success: true,
      message: `Ticket ${sourceTicket.ticketNumber} has been successfully merged into ${targetTicket.ticketNumber}`,
      sourceTicket: {
        id: sourceTicket.id,
        ticketNumber: sourceTicket.ticketNumber,
        subject: sourceTicket.subject
      },
      targetTicket: {
        id: targetTicket.id,
        ticketNumber: targetTicket.ticketNumber,
        subject: targetTicket.subject
      },
      mergeCommentId: result.mergeCommentId
    });

  } catch (error) {
    console.error('Error merging tickets:', error);
    return NextResponse.json(
      { error: 'Internal server error while merging tickets' },
      { status: 500 }
    );
  }
});