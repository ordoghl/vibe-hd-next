import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withAuth, AuthenticatedRequest } from '@/lib/auth/middleware';

// GET /api/canned-responses/[id] - Get specific canned response
export const GET = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const user = request.user!;
    const id = request.nextUrl.pathname.split('/').pop();

    // Only agents, admins, and auditors can access canned responses
    if (!['agent', 'admin', 'auditor'].includes(user.role)) {
      return NextResponse.json(
        { error: 'Unauthorized. Only agents can access canned responses.' },
        { status: 403 }
      );
    }

    const cannedResponse = await prisma.cannedResponse.findUnique({
      where: {
        id,
        isActive: true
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

    if (!cannedResponse) {
      return NextResponse.json(
        { error: 'Canned response not found' },
        { status: 404 }
      );
    }

    return NextResponse.json(cannedResponse);

  } catch (error) {
    console.error('Error fetching canned response:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
});

// PATCH /api/canned-responses/[id] - Update canned response
export const PATCH = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const user = request.user!;
    const id = request.nextUrl.pathname.split('/').pop();

    // Only agents and admins can update canned responses
    if (!['agent', 'admin'].includes(user.role)) {
      return NextResponse.json(
        { error: 'Unauthorized. Only agents and admins can update canned responses.' },
        { status: 403 }
      );
    }

    // Check if canned response exists and user has permission
    const existingResponse = await prisma.cannedResponse.findUnique({
      where: { id, isActive: true }
    });

    if (!existingResponse) {
      return NextResponse.json(
        { error: 'Canned response not found' },
        { status: 404 }
      );
    }

    // Users can only edit their own responses unless they're admin
    if (user.role !== 'admin' && existingResponse.createdById !== user.id) {
      return NextResponse.json(
        { error: 'Unauthorized. You can only edit your own canned responses.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { title, content, category, isActive } = body;

    // Validation
    if (title !== undefined) {
      if (!title) {
        return NextResponse.json(
          { error: 'Title cannot be empty' },
          { status: 400 }
        );
      }
      if (title.length > 255) {
        return NextResponse.json(
          { error: 'Title must be less than 255 characters' },
          { status: 400 }
        );
      }
    }

    if (content !== undefined) {
      if (!content) {
        return NextResponse.json(
          { error: 'Content cannot be empty' },
          { status: 400 }
        );
      }
      if (content.length > 10000) {
        return NextResponse.json(
          { error: 'Content must be less than 10,000 characters' },
          { status: 400 }
        );
      }
    }

    // Build update data
    const updateData: {
      title?: string;
      content?: string;
      category?: string | null;
      isActive?: boolean;
    } = {};

    if (title !== undefined) updateData.title = title.trim();
    if (content !== undefined) updateData.content = content.trim();
    if (category !== undefined) updateData.category = category?.trim() || null;
    if (isActive !== undefined) updateData.isActive = isActive;

    // Update canned response
    const cannedResponse = await prisma.cannedResponse.update({
      where: { id },
      data: updateData,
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

    return NextResponse.json(cannedResponse);

  } catch (error) {
    console.error('Error updating canned response:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
});

// DELETE /api/canned-responses/[id] - Soft delete canned response
export const DELETE = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const user = request.user!;
    const id = request.nextUrl.pathname.split('/').pop();

    // Only agents and admins can delete canned responses
    if (!['agent', 'admin'].includes(user.role)) {
      return NextResponse.json(
        { error: 'Unauthorized. Only agents and admins can delete canned responses.' },
        { status: 403 }
      );
    }

    // Check if canned response exists and user has permission
    const existingResponse = await prisma.cannedResponse.findUnique({
      where: { id, isActive: true }
    });

    if (!existingResponse) {
      return NextResponse.json(
        { error: 'Canned response not found' },
        { status: 404 }
      );
    }

    // Users can only delete their own responses unless they're admin
    if (user.role !== 'admin' && existingResponse.createdById !== user.id) {
      return NextResponse.json(
        { error: 'Unauthorized. You can only delete your own canned responses.' },
        { status: 403 }
      );
    }

    // Soft delete by setting isActive to false
    await prisma.cannedResponse.update({
      where: { id },
      data: { isActive: false }
    });

    return NextResponse.json({ message: 'Canned response deleted successfully' });

  } catch (error) {
    console.error('Error deleting canned response:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
});