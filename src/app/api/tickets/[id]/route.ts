import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withTicketOwnership, AuthenticatedRequest, withAuth } from '@/lib/auth/middleware';
import { calculateSLATimers, isValidStatusTransition, isValidPriority, isValidStatus } from '@/lib/tickets/utils';

// Helper function to get ticket customer ID
async function getTicketCustomerId(request: AuthenticatedRequest): Promise<string> {
  const ticketId = request.nextUrl.pathname.split('/').pop();
  
  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: { customerId: true }
  });
  
  if (!ticket) {
    throw new Error('Ticket not found');
  }
  
  return ticket.customerId;
}

// GET /api/tickets/[id] - Get ticket details with authorization
export const GET = withTicketOwnership(getTicketCustomerId)(async (request: AuthenticatedRequest) => {
  try {
    const ticketId = request.nextUrl.pathname.split('/').pop();
    const user = request.user!;

    if (!ticketId) {
      return NextResponse.json(
        { error: 'Ticket ID is required' },
        { status: 400 }
      );
    }

    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        customer: {
          select: {
            id: true,
            email: true,
            name: true
          }
        },
        assignedAgent: {
          select: {
            id: true,
            email: true,
            name: true
          }
        },
        comments: {
          where: user.role === 'customer' 
            ? { isInternal: false } // Customers can't see internal comments
            : {}, // Agents/admins/auditors see all comments
          include: {
            author: {
              select: {
                id: true,
                email: true,
                name: true,
                role: true
              }
            },
            attachments: {
              select: {
                id: true,
                filename: true,
                originalName: true,
                mimeType: true,
                size: true,
                createdAt: true
              }
            }
          },
          orderBy: {
            createdAt: 'asc'
          }
        },
        attachments: {
          where: {
            commentId: null // Direct ticket attachments (not comment attachments)
          },
          select: {
            id: true,
            filename: true,
            originalName: true,
            mimeType: true,
            size: true,
            createdAt: true,
            uploadedBy: {
              select: {
                id: true,
                email: true,
                name: true
              }
            }
          }
        }
      }
    });

    if (!ticket) {
      return NextResponse.json(
        { error: 'Ticket not found' },
        { status: 404 }
      );
    }

    // Calculate SLA timers
    const slaTimers = calculateSLATimers(ticket);

    const response = {
      id: ticket.id,
      ticketNumber: ticket.ticketNumber,
      subject: ticket.subject,
      description: ticket.description,
      status: ticket.status,
      priority: ticket.priority,
      category: ticket.category,
      tags: ticket.tags ? JSON.parse(ticket.tags) : [],
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
      resolvedAt: ticket.resolvedAt,
      firstResponseAt: ticket.firstResponseAt,
      customer: ticket.customer,
      assignedAgent: ticket.assignedAgent,
      comments: ticket.comments,
      attachments: ticket.attachments,
      sla: slaTimers
    };

    return NextResponse.json(response);

  } catch (error) {
    console.error('Error fetching ticket:', error);
    if (error instanceof Error && error.message === 'Ticket not found') {
      return NextResponse.json(
        { error: 'Ticket not found' },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
});

// PATCH /api/tickets/[id] - Update ticket properties (agents/admins only)
export const PATCH = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const ticketId = request.nextUrl.pathname.split('/').pop();
    const user = request.user!;

    if (!ticketId) {
      return NextResponse.json(
        { error: 'Ticket ID is required' },
        { status: 400 }
      );
    }

    // Only agents, admins can update tickets (customers cannot)
    if (user.role === 'customer') {
      return NextResponse.json(
        { error: 'Customers cannot update ticket properties' },
        { status: 403 }
      );
    }

    // Auditors can only read, not modify
    if (user.role === 'auditor') {
      return NextResponse.json(
        { error: 'Auditors cannot modify tickets' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { status, priority, assignedAgentId, tags } = body;

    // Fetch current ticket
    const currentTicket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      select: {
        id: true,
        status: true,
        priority: true,
        assignedAgentId: true,
        tags: true,
        firstResponseAt: true
      }
    });

    if (!currentTicket) {
      return NextResponse.json(
        { error: 'Ticket not found' },
        { status: 404 }
      );
    }

    // Build update data
    const updateData: {
      status?: string;
      priority?: string;
      assignedAgentId?: string | null;
      tags?: string | null;
      resolvedAt?: Date | null;
      firstResponseAt?: Date;
    } = {};
    let hasChanges = false;

    // Validate and update status
    if (status !== undefined) {
      if (!isValidStatus(status)) {
        return NextResponse.json(
          { error: 'Invalid status. Must be: open, in_progress, waiting_for_customer, resolved, or closed' },
          { status: 400 }
        );
      }

      if (!isValidStatusTransition(currentTicket.status, status)) {
        return NextResponse.json(
          { error: `Invalid status transition from ${currentTicket.status} to ${status}` },
          { status: 400 }
        );
      }

      updateData.status = status;
      hasChanges = true;

      // Set resolvedAt timestamp when resolving
      if (status === 'resolved' && currentTicket.status !== 'resolved') {
        updateData.resolvedAt = new Date();
      }
      // Clear resolvedAt when reopening
      if (['open', 'in_progress', 'waiting_for_customer'].includes(status) && currentTicket.status === 'resolved') {
        updateData.resolvedAt = null;
      }
    }

    // Validate and update priority
    if (priority !== undefined) {
      if (!isValidPriority(priority)) {
        return NextResponse.json(
          { error: 'Invalid priority. Must be: low, medium, high, or urgent' },
          { status: 400 }
        );
      }
      updateData.priority = priority;
      hasChanges = true;
    }

    // Validate and update assigned agent
    if (assignedAgentId !== undefined) {
      if (assignedAgentId === null) {
        updateData.assignedAgentId = null;
        hasChanges = true;
      } else {
        // Verify the agent exists and has proper role
        const agent = await prisma.user.findUnique({
          where: { id: assignedAgentId },
          select: { id: true, role: true, isActive: true }
        });

        if (!agent) {
          return NextResponse.json(
            { error: 'Agent not found' },
            { status: 400 }
          );
        }

        if (!['agent', 'admin'].includes(agent.role)) {
          return NextResponse.json(
            { error: 'User is not an agent or admin' },
            { status: 400 }
          );
        }

        if (!agent.isActive) {
          return NextResponse.json(
            { error: 'Agent is not active' },
            { status: 400 }
          );
        }

        updateData.assignedAgentId = assignedAgentId;
        hasChanges = true;
      }
    }

    // Validate and update tags
    if (tags !== undefined) {
      if (!Array.isArray(tags)) {
        return NextResponse.json(
          { error: 'Tags must be an array' },
          { status: 400 }
        );
      }
      updateData.tags = tags.length > 0 ? JSON.stringify(tags) : null;
      hasChanges = true;
    }

    if (!hasChanges) {
      return NextResponse.json(
        { error: 'No changes provided' },
        { status: 400 }
      );
    }

    // Set firstResponseAt if this is the first agent response and it's not set
    if (!currentTicket.firstResponseAt && (status === 'in_progress' || assignedAgentId)) {
      updateData.firstResponseAt = new Date();
    }

    // Update ticket
    const updatedTicket = await prisma.ticket.update({
      where: { id: ticketId },
      data: updateData,
      include: {
        customer: {
          select: {
            id: true,
            email: true,
            name: true
          }
        },
        assignedAgent: {
          select: {
            id: true,
            email: true,
            name: true
          }
        }
      }
    });

    // Calculate SLA timers
    const slaTimers = calculateSLATimers(updatedTicket);

    const response = {
      id: updatedTicket.id,
      ticketNumber: updatedTicket.ticketNumber,
      subject: updatedTicket.subject,
      description: updatedTicket.description,
      status: updatedTicket.status,
      priority: updatedTicket.priority,
      category: updatedTicket.category,
      tags: updatedTicket.tags ? JSON.parse(updatedTicket.tags) : [],
      createdAt: updatedTicket.createdAt,
      updatedAt: updatedTicket.updatedAt,
      resolvedAt: updatedTicket.resolvedAt,
      firstResponseAt: updatedTicket.firstResponseAt,
      customer: updatedTicket.customer,
      assignedAgent: updatedTicket.assignedAgent,
      sla: slaTimers
    };

    return NextResponse.json(response);

  } catch (error) {
    console.error('Error updating ticket:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
});