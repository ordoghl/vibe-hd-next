import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withAuth, AuthenticatedRequest } from '@/lib/auth/middleware';

// GET /api/canned-responses - List canned responses for agents
export const GET = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const user = request.user!;

    // Only agents, admins, and auditors can access canned responses
    if (!['agent', 'admin', 'auditor'].includes(user.role)) {
      return NextResponse.json(
        { error: 'Unauthorized. Only agents can access canned responses.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    
    // Pagination parameters
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = Math.min(parseInt(searchParams.get('limit') || '50', 10), 100);
    const skip = (page - 1) * limit;

    // Filtering parameters
    const category = searchParams.get('category');
    const search = searchParams.get('search');
    const createdById = searchParams.get('createdById');

    // Build where clause
    const whereClause: {
      isActive?: boolean;
      category?: string;
      createdById?: string;
      OR?: Array<{ [key: string]: { contains: string; mode: string } }>;
    } = {
      isActive: true
    };

    if (category) {
      whereClause.category = category;
    }

    if (createdById) {
      whereClause.createdById = createdById;
    }

    // Search in title and content
    if (search) {
      whereClause.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { content: { contains: search, mode: 'insensitive' } }
      ];
    }

    // Execute query with pagination
    const [cannedResponses, totalCount] = await Promise.all([
      prisma.cannedResponse.findMany({
        where: whereClause,
        orderBy: [
          { category: 'asc' },
          { title: 'asc' }
        ],
        skip,
        take: limit,
        include: {
          createdBy: {
            select: {
              id: true,
              email: true,
              name: true
            }
          }
        }
      }),
      prisma.cannedResponse.count({ where: whereClause })
    ]);

    // Calculate pagination metadata
    const totalPages = Math.ceil(totalCount / limit);
    const hasNextPage = page < totalPages;
    const hasPreviousPage = page > 1;

    return NextResponse.json({
      cannedResponses,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages,
        hasNextPage,
        hasPreviousPage
      }
    });

  } catch (error) {
    console.error('Error fetching canned responses:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
});

// POST /api/canned-responses - Create new canned response
export const POST = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const user = request.user!;

    // Only agents and admins can create canned responses
    if (!['agent', 'admin'].includes(user.role)) {
      return NextResponse.json(
        { error: 'Unauthorized. Only agents and admins can create canned responses.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { title, content, category } = body;

    // Validation
    if (!title || !content) {
      return NextResponse.json(
        { error: 'Title and content are required' },
        { status: 400 }
      );
    }

    if (title.length > 255) {
      return NextResponse.json(
        { error: 'Title must be less than 255 characters' },
        { status: 400 }
      );
    }

    if (content.length > 10000) {
      return NextResponse.json(
        { error: 'Content must be less than 10,000 characters' },
        { status: 400 }
      );
    }

    // Create canned response
    const cannedResponse = await prisma.cannedResponse.create({
      data: {
        title: title.trim(),
        content: content.trim(),
        category: category?.trim() || null,
        createdById: user.id
      },
      include: {
        createdBy: {
          select: {
            id: true,
            email: true,
            name: true
          }
        }
      }
    });

    return NextResponse.json(cannedResponse, { status: 201 });

  } catch (error) {
    console.error('Error creating canned response:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
});