import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withTicketOwnership, AuthenticatedRequest } from '@/lib/auth/middleware';
import { 
  parseMultipartForm, 
  processUploadedFiles, 
  scanFileForViruses,
  cleanupFiles
} from '@/lib/uploads/file-utils';

// Helper function to get ticket customer ID for authorization
async function getTicketCustomerId(request: AuthenticatedRequest): Promise<string> {
  const ticketId = request.nextUrl.pathname.split('/')[3]; // /api/tickets/[id]/attachments
  
  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: { customerId: true }
  });
  
  if (!ticket) {
    throw new Error('Ticket not found');
  }
  
  return ticket.customerId;
}

// POST /api/tickets/[id]/attachments - Upload files to ticket
export const POST = withTicketOwnership(getTicketCustomerId)(async (request: AuthenticatedRequest) => {
  try {
    const ticketId = request.nextUrl.pathname.split('/')[3];
    const user = request.user!;

    if (!ticketId) {
      return NextResponse.json(
        { error: 'Ticket ID is required' },
        { status: 400 }
      );
    }

    // Verify ticket exists and get current attachment size
    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        attachments: {
          select: {
            size: true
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

    // Calculate current total size of attachments
    const currentTotalSize = ticket.attachments.reduce((sum, att) => sum + att.size, 0);
    const MAX_TICKET_SIZE = 50 * 1024 * 1024; // 50MB

    // Parse multipart form data
    let formData;
    try {
      formData = await parseMultipartForm(request);
    } catch (error) {
      console.error('Error parsing form data:', error);
      return NextResponse.json(
        { error: 'Invalid or oversized upload data' },
        { status: 400 }
      );
    }

    // Process uploaded files
    const uploadResult = await processUploadedFiles(formData.files, ticketId);
    
    if (!uploadResult.success) {
      return NextResponse.json(
        { 
          error: uploadResult.error,
          details: uploadResult.details 
        },
        { status: 400 }
      );
    }

    if (!uploadResult.files || uploadResult.files.length === 0) {
      return NextResponse.json(
        { error: 'No files were uploaded' },
        { status: 400 }
      );
    }

    // Check total ticket size limit including new files
    const newFilesSize = uploadResult.files.reduce((sum, file) => sum + file.size, 0);
    if (currentTotalSize + newFilesSize > MAX_TICKET_SIZE) {
      // Cleanup uploaded files
      const filePaths = uploadResult.files.map(f => f.path);
      await cleanupFiles(filePaths);
      
      return NextResponse.json(
        { 
          error: `Total attachments size would exceed limit of ${MAX_TICKET_SIZE / (1024 * 1024)}MB`,
          currentSize: currentTotalSize,
          maxSize: MAX_TICKET_SIZE
        },
        { status: 413 }
      );
    }

    // Scan files for viruses (stub implementation)
    const virusScanPromises = uploadResult.files.map(async (file) => {
      const scanResult = await scanFileForViruses(file.path);
      return { file, scanResult };
    });

    const scanResults = await Promise.all(virusScanPromises);
    const infectedFiles = scanResults.filter(({ scanResult }) => !scanResult.clean);

    if (infectedFiles.length > 0) {
      // Cleanup all files if any are infected
      const allFilePaths = uploadResult.files.map(f => f.path);
      await cleanupFiles(allFilePaths);
      
      return NextResponse.json(
        { 
          error: 'Virus detected in uploaded files',
          threats: infectedFiles.map(({ file, scanResult }) => ({
            file: file.originalName,
            threats: scanResult.threats
          }))
        },
        { status: 422 }
      );
    }

    // Get optional comment ID from form data (for comment attachments)
    const commentId = formData.fields.commentId?.[0]?.toString();

    // Validate comment ID if provided
    if (commentId) {
      const comment = await prisma.comment.findUnique({
        where: { id: commentId },
        select: { ticketId: true }
      });

      if (!comment || comment.ticketId !== ticketId) {
        // Cleanup files
        const filePaths = uploadResult.files.map(f => f.path);
        await cleanupFiles(filePaths);
        
        return NextResponse.json(
          { error: 'Comment not found or does not belong to this ticket' },
          { status: 400 }
        );
      }
    }

    // Save attachments to database
    const attachmentPromises = uploadResult.files.map(file => 
      prisma.attachment.create({
        data: {
          filename: file.filename,
          originalName: file.originalName,
          mimeType: file.mimeType,
          size: file.size,
          path: file.path,
          ticketId: ticketId,
          commentId: commentId || null,
          uploadedById: user.id
        },
        include: {
          uploadedBy: {
            select: {
              id: true,
              email: true,
              name: true
            }
          }
        }
      })
    );

    const savedAttachments = await Promise.all(attachmentPromises);

    // Return success response
    return NextResponse.json({
      success: true,
      message: `${savedAttachments.length} file(s) uploaded successfully`,
      attachments: savedAttachments.map(attachment => ({
        id: attachment.id,
        filename: attachment.filename,
        originalName: attachment.originalName,
        mimeType: attachment.mimeType,
        size: attachment.size,
        createdAt: attachment.createdAt,
        uploadedBy: attachment.uploadedBy
      }))
    });

  } catch (error) {
    console.error('Error uploading attachments:', error);
    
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

// GET /api/tickets/[id]/attachments - List ticket attachments  
export const GET = withTicketOwnership(getTicketCustomerId)(async (request: AuthenticatedRequest) => {
  try {
    const ticketId = request.nextUrl.pathname.split('/')[3];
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
      select: { id: true }
    });

    if (!ticket) {
      return NextResponse.json(
        { error: 'Ticket not found' },
        { status: 404 }
      );
    }

    // Get all attachments for this ticket
    const attachments = await prisma.attachment.findMany({
      where: {
        ticketId: ticketId
      },
      include: {
        uploadedBy: {
          select: {
            id: true,
            email: true,
            name: true
          }
        },
        comment: {
          select: {
            id: true,
            isInternal: true
          }
        }
      },
      orderBy: {
        createdAt: 'asc'
      }
    });

    // Filter attachments based on user role
    // Customers can't see attachments from internal comments
    const visibleAttachments = attachments.filter(attachment => {
      if (user.role === 'customer') {
        // Hide attachments from internal comments
        return !attachment.comment?.isInternal;
      }
      // Agents/admins/auditors can see all attachments
      return true;
    });

    const response = visibleAttachments.map(attachment => ({
      id: attachment.id,
      filename: attachment.filename,
      originalName: attachment.originalName,
      mimeType: attachment.mimeType,
      size: attachment.size,
      createdAt: attachment.createdAt,
      uploadedBy: attachment.uploadedBy,
      commentId: attachment.commentId
    }));

    return NextResponse.json({
      attachments: response,
      total: response.length
    });

  } catch (error) {
    console.error('Error fetching attachments:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
});