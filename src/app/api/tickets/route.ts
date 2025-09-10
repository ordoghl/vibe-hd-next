import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withAuth, AuthenticatedRequest } from '@/lib/auth/middleware';
import { calculateSLATimers, generateTicketNumber, isValidPriority, isValidCategory } from '@/lib/tickets/utils';

// GET /api/tickets - List tickets with role-based filtering, pagination, and sorting
export const GET = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const { searchParams } = new URL(request.url);
    const user = request.user!;

    // Pagination parameters
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = Math.min(parseInt(searchParams.get('limit') || '20', 10), 100); // Max 100 per page
    const skip = (page - 1) * limit;

    // Sorting parameters
    const sortBy = searchParams.get('sortBy') || 'createdAt';
    const sortOrder = searchParams.get('sortOrder') === 'asc' ? 'asc' : 'desc';

    // Filtering parameters
    const status = searchParams.get('status');
    const priority = searchParams.get('priority');
    const category = searchParams.get('category');
    const assignedAgentId = searchParams.get('assignedAgentId');
    const search = searchParams.get('search'); // Search in subject and description
    
    // Date range filters
    const createdAfter = searchParams.get('createdAfter');
    const createdBefore = searchParams.get('createdBefore');

    // Build where clause based on user role
    const whereClause: {
      customerId?: string;
      status?: string;
      priority?: string;
      category?: string;
      assignedAgentId?: string;
      OR?: Array<{ [key: string]: { contains: string; mode: string } }>;
      createdAt?: {
        gte?: Date;
        lte?: Date;
      };
    } = {};

    // Role-based filtering
    if (user.role === 'customer') {
      // Customers can only see their own tickets
      whereClause.customerId = user.id;
    }
    // Agents, admins, and auditors can see all tickets (no additional filtering)

    // Apply filters
    if (status) {
      // Support comma-separated status values for merge functionality
      const statusList = status.split(',').map(s => s.trim()).filter(Boolean);
      if (statusList.length === 1) {
        whereClause.status = statusList[0];
      } else if (statusList.length > 1) {
        whereClause.status = { in: statusList };
      }
    }

    if (priority) {
      whereClause.priority = priority;
    }

    if (category) {
      whereClause.category = category;
    }

    if (assignedAgentId) {
      whereClause.assignedAgentId = assignedAgentId;
    }

    // Search in subject, description, ticket number, and customer info
    if (search) {
      whereClause.OR = [
        { subject: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { ticketNumber: { contains: search, mode: 'insensitive' } },
        { 
          customer: {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } }
            ]
          }
        }
      ];
    }

    // Date range filters
    if (createdAfter || createdBefore) {
      whereClause.createdAt = {};
      if (createdAfter) {
        whereClause.createdAt.gte = new Date(createdAfter);
      }
      if (createdBefore) {
        whereClause.createdAt.lte = new Date(createdBefore);
      }
    }

    // Valid sort fields
    const validSortFields = ['createdAt', 'updatedAt', 'priority', 'status', 'ticketNumber', 'subject'];
    const orderBy = validSortFields.includes(sortBy) 
      ? { [sortBy]: sortOrder as 'asc' | 'desc' } 
      : { createdAt: 'desc' as const };

    // Execute query with pagination
    const [tickets, totalCount] = await Promise.all([
      prisma.ticket.findMany({
        where: whereClause,
        orderBy,
        skip,
        take: limit,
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
            select: {
              id: true,
              createdAt: true,
              isInternal: true
            },
            orderBy: {
              createdAt: 'desc'
            },
            take: 1 // Get the latest comment for each ticket
          },
          _count: {
            select: {
              comments: user.role === 'customer' 
                ? { where: { isInternal: false } } // Customers don't see internal comments count
                : true,
              attachments: true
            }
          }
        }
      }),
      prisma.ticket.count({ where: whereClause })
    ]);

    // Calculate pagination metadata
    const totalPages = Math.ceil(totalCount / limit);
    const hasNextPage = page < totalPages;
    const hasPreviousPage = page > 1;

    // Add SLA timers to each ticket
    const ticketsWithSLA = tickets.map(ticket => {
      const slaTimers = calculateSLATimers(ticket);
      
      return {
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
        latestComment: ticket.comments[0] || null,
        commentCount: ticket._count.comments,
        attachmentCount: ticket._count.attachments,
        sla: slaTimers
      };
    });

    return NextResponse.json({
      tickets: ticketsWithSLA,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages,
        hasNextPage,
        hasPreviousPage
      },
      filters: {
        status,
        priority,
        category,
        assignedAgentId,
        search,
        createdAfter,
        createdBefore
      }
    });

  } catch (error) {
    console.error('Error fetching tickets:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
});

// POST /api/tickets - Create new ticket
export const POST = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const user = request.user!;
    const body = await request.json();

    const { subject, description, priority = 'medium', category, tags = [] } = body;

    // Validation
    if (!subject || !description || !category) {
      return NextResponse.json(
        { error: 'Subject, description, and category are required' },
        { status: 400 }
      );
    }

    if (subject.length > 255) {
      return NextResponse.json(
        { error: 'Subject must be less than 255 characters' },
        { status: 400 }
      );
    }

    if (!isValidPriority(priority)) {
      return NextResponse.json(
        { error: 'Invalid priority. Must be: low, medium, high, or urgent' },
        { status: 400 }
      );
    }

    if (!isValidCategory(category)) {
      return NextResponse.json(
        { error: 'Invalid category. Must be: technical, billing, general, or feature_request' },
        { status: 400 }
      );
    }

    if (!Array.isArray(tags)) {
      return NextResponse.json(
        { error: 'Tags must be an array' },
        { status: 400 }
      );
    }

    // Generate unique ticket number
    const ticketNumber = await generateTicketNumber();

    // Create ticket
    const ticket = await prisma.ticket.create({
      data: {
        ticketNumber,
        subject: subject.trim(),
        description: description.trim(),
        priority,
        category,
        tags: tags.length > 0 ? JSON.stringify(tags) : null,
        customerId: user.id,
        status: 'open'
      },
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
      sla: slaTimers
    };

    return NextResponse.json(response, { status: 201 });

  } catch (error) {
    console.error('Error creating ticket:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
});