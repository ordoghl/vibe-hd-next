import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withAuth, AuthenticatedRequest } from '@/lib/auth/middleware';
import fs from 'fs/promises';
import path from 'path';

// GET /api/attachments/[id] - Download attachment with authorization
export const GET = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const attachmentId = request.nextUrl.pathname.split('/').pop();
    const user = request.user!;

    if (!attachmentId) {
      return NextResponse.json(
        { error: 'Attachment ID is required' },
        { status: 400 }
      );
    }

    // Get attachment with related ticket and comment info
    const attachment = await prisma.attachment.findUnique({
      where: { id: attachmentId },
      include: {
        ticket: {
          select: {
            id: true,
            customerId: true
          }
        },
        comment: {
          select: {
            id: true,
            isInternal: true
          }
        }
      }
    });

    if (!attachment) {
      return NextResponse.json(
        { error: 'Attachment not found' },
        { status: 404 }
      );
    }

    // Authorization checks
    if (user.role === 'customer') {
      // Customers can only access attachments from their own tickets
      if (attachment.ticket?.customerId !== user.id) {
        return NextResponse.json(
          { error: 'Access denied' },
          { status: 403 }
        );
      }
      
      // Customers cannot access attachments from internal comments
      if (attachment.comment?.isInternal) {
        return NextResponse.json(
          { error: 'Access denied' },
          { status: 403 }
        );
      }
    }
    // Agents, admins, and auditors can access all attachments
    // (This is already handled by withAuth middleware)

    // Check if file exists on disk
    const filePath = path.resolve(process.cwd(), attachment.path);
    
    try {
      await fs.access(filePath);
    } catch (error) {
      console.error('File not found on disk:', filePath, error);
      return NextResponse.json(
        { error: 'File not found on disk' },
        { status: 404 }
      );
    }

    // Read file content
    let fileBuffer: Buffer;
    try {
      fileBuffer = await fs.readFile(filePath);
    } catch (error) {
      console.error('Error reading file:', filePath, error);
      return NextResponse.json(
        { error: 'Error reading file' },
        { status: 500 }
      );
    }

    // Determine if this is a thumbnail request
    const url = new URL(request.url);
    const thumbnail = url.searchParams.get('thumbnail') === 'true';

    if (thumbnail) {
      // Try to serve thumbnail
      const thumbnailPath = path.join(
        path.dirname(filePath),
        'thumbnails',
        attachment.filename
      );
      
      try {
        await fs.access(thumbnailPath);
        const thumbnailBuffer = await fs.readFile(thumbnailPath);
        
        return new NextResponse(thumbnailBuffer, {
          status: 200,
          headers: {
            'Content-Type': 'image/jpeg',
            'Content-Length': thumbnailBuffer.length.toString(),
            'Content-Disposition': `inline; filename="thumb_${attachment.originalName}"`,
            'Cache-Control': 'public, max-age=86400', // Cache for 24 hours
            'X-Attachment-Type': 'thumbnail'
          }
        });
      } catch {
        // Thumbnail not found, fall back to original file for images
        if (!attachment.mimeType.startsWith('image/')) {
          return NextResponse.json(
            { error: 'Thumbnail not available for non-image files' },
            { status: 404 }
          );
        }
      }
    }

    // Determine content disposition based on file type
    const isInlineViewable = attachment.mimeType.startsWith('image/') || 
                           attachment.mimeType === 'application/pdf' ||
                           attachment.mimeType.startsWith('text/');
    
    const disposition = isInlineViewable && !thumbnail ? 'inline' : 'attachment';
    
    // Set appropriate headers
    const headers = new Headers({
      'Content-Type': attachment.mimeType,
      'Content-Length': fileBuffer.length.toString(),
      'Content-Disposition': `${disposition}; filename="${attachment.originalName}"`,
      'X-Attachment-Id': attachment.id,
      'X-Attachment-Size': attachment.size.toString(),
      'X-Upload-Date': attachment.createdAt.toISOString()
    });

    // Add caching headers for better performance
    if (isInlineViewable) {
      headers.set('Cache-Control', 'public, max-age=3600'); // Cache for 1 hour
    } else {
      headers.set('Cache-Control', 'private, max-age=300'); // Cache for 5 minutes
    }

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: headers
    });

  } catch (error) {
    console.error('Error serving attachment:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
});

// DELETE /api/attachments/[id] - Delete attachment (agents/admins only)
export const DELETE = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const attachmentId = request.nextUrl.pathname.split('/').pop();
    const user = request.user!;

    if (!attachmentId) {
      return NextResponse.json(
        { error: 'Attachment ID is required' },
        { status: 400 }
      );
    }

    // Only agents and admins can delete attachments
    if (!['agent', 'admin'].includes(user.role)) {
      return NextResponse.json(
        { error: 'Only agents and admins can delete attachments' },
        { status: 403 }
      );
    }

    // Get attachment info
    const attachment = await prisma.attachment.findUnique({
      where: { id: attachmentId },
      select: {
        id: true,
        path: true,
        filename: true,
        originalName: true
      }
    });

    if (!attachment) {
      return NextResponse.json(
        { error: 'Attachment not found' },
        { status: 404 }
      );
    }

    // Delete from database first
    await prisma.attachment.delete({
      where: { id: attachmentId }
    });

    // Try to delete file from disk
    const filePath = path.resolve(process.cwd(), attachment.path);
    try {
      await fs.unlink(filePath);
    } catch (deleteError) {
      console.warn('Could not delete file from disk:', filePath, deleteError);
      // Continue - database record is already deleted
    }

    // Try to delete thumbnail if it exists
    const thumbnailPath = path.join(
      path.dirname(filePath),
      'thumbnails',
      attachment.filename
    );
    try {
      await fs.unlink(thumbnailPath);
    } catch {
      // Thumbnail might not exist, ignore error
    }

    return NextResponse.json({
      success: true,
      message: `Attachment "${attachment.originalName}" deleted successfully`
    });

  } catch (error) {
    console.error('Error deleting attachment:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
});

// GET /api/attachments/[id]/info - Get attachment metadata
export const HEAD = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const attachmentId = request.nextUrl.pathname.split('/').pop();
    const user = request.user!;

    if (!attachmentId) {
      return new NextResponse(null, { status: 400 });
    }

    // Get attachment with authorization checks (reuse same logic as GET)
    const attachment = await prisma.attachment.findUnique({
      where: { id: attachmentId },
      include: {
        ticket: {
          select: {
            id: true,
            customerId: true
          }
        },
        comment: {
          select: {
            id: true,
            isInternal: true
          }
        }
      }
    });

    if (!attachment) {
      return new NextResponse(null, { status: 404 });
    }

    // Same authorization checks as GET
    if (user.role === 'customer') {
      if (attachment.ticket?.customerId !== user.id) {
        return new NextResponse(null, { status: 403 });
      }
      
      if (attachment.comment?.isInternal) {
        return new NextResponse(null, { status: 403 });
      }
    }

    // Return headers without body
    return new NextResponse(null, {
      status: 200,
      headers: {
        'Content-Type': attachment.mimeType,
        'Content-Length': attachment.size.toString(),
        'X-Attachment-Id': attachment.id,
        'X-Original-Name': attachment.originalName,
        'X-Upload-Date': attachment.createdAt.toISOString(),
        'Cache-Control': 'public, max-age=3600'
      }
    });

  } catch (error) {
    console.error('Error getting attachment info:', error);
    return new NextResponse(null, { status: 500 });
  }
});