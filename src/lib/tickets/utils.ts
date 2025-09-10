import { prisma } from '@/lib/prisma';

// Generate unique ticket number in format HELP-YYYY-NNNNNN
export async function generateTicketNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const yearPrefix = `HELP-${year}-`;

  // Find the highest ticket number for the current year
  const lastTicket = await prisma.ticket.findFirst({
    where: {
      ticketNumber: {
        startsWith: yearPrefix
      }
    },
    orderBy: {
      ticketNumber: 'desc'
    },
    select: {
      ticketNumber: true
    }
  });

  let nextNumber = 1;
  if (lastTicket) {
    // Extract the number part and increment
    const numberPart = lastTicket.ticketNumber.split('-')[2];
    nextNumber = parseInt(numberPart, 10) + 1;
  }

  // Format with zero padding (6 digits)
  const paddedNumber = nextNumber.toString().padStart(6, '0');
  return `${yearPrefix}${paddedNumber}`;
}

// Calculate SLA timers for a ticket
export interface SLATimers {
  responseTimeHours?: number;
  resolutionTimeHours?: number;
  isResponseOverdue: boolean;
  isResolutionOverdue: boolean;
}

// SLA policies based on priority
const SLA_POLICIES = {
  urgent: { responseHours: 1, resolutionHours: 4 },
  high: { responseHours: 2, resolutionHours: 8 },
  medium: { responseHours: 4, resolutionHours: 24 },
  low: { responseHours: 8, resolutionHours: 72 }
} as const;

export function calculateSLATimers(ticket: {
  priority: string;
  status?: string;
  createdAt: Date;
  firstResponseAt?: Date | null;
  resolvedAt?: Date | null;
}): SLATimers {
  const priority = ticket.priority as keyof typeof SLA_POLICIES;
  const slaPolicy = SLA_POLICIES[priority] || SLA_POLICIES.medium;
  
  const now = new Date();
  const createdAt = new Date(ticket.createdAt);
  
  // Calculate response time
  let responseTimeHours: number | undefined;
  let isResponseOverdue = false;
  
  if (ticket.firstResponseAt) {
    const responseAt = new Date(ticket.firstResponseAt);
    responseTimeHours = (responseAt.getTime() - createdAt.getTime()) / (1000 * 60 * 60);
  } else {
    // No response yet, check if overdue
    const hoursSinceCreated = (now.getTime() - createdAt.getTime()) / (1000 * 60 * 60);
    isResponseOverdue = hoursSinceCreated > slaPolicy.responseHours;
  }
  
  // Calculate resolution time
  let resolutionTimeHours: number | undefined;
  let isResolutionOverdue = false;
  
  if (ticket.resolvedAt) {
    const resolvedAt = new Date(ticket.resolvedAt);
    resolutionTimeHours = (resolvedAt.getTime() - createdAt.getTime()) / (1000 * 60 * 60);
  } else if (!['resolved', 'closed'].includes(ticket.status || '')) {
    // Not resolved yet, check if overdue
    const hoursSinceCreated = (now.getTime() - createdAt.getTime()) / (1000 * 60 * 60);
    isResolutionOverdue = hoursSinceCreated > slaPolicy.resolutionHours;
  }
  
  return {
    responseTimeHours,
    resolutionTimeHours,
    isResponseOverdue,
    isResolutionOverdue
  };
}

// Validate ticket status transitions
export function isValidStatusTransition(currentStatus: string, newStatus: string): boolean {
  const validTransitions: Record<string, string[]> = {
    open: ['in_progress', 'waiting_for_customer', 'resolved', 'closed'],
    in_progress: ['open', 'waiting_for_customer', 'resolved', 'closed'],
    waiting_for_customer: ['open', 'in_progress', 'resolved', 'closed'],
    resolved: ['closed', 'open'], // Can reopen resolved tickets
    closed: ['open'] // Can reopen closed tickets
  };
  
  return validTransitions[currentStatus]?.includes(newStatus) || false;
}

// Validate priority values
export function isValidPriority(priority: string): boolean {
  return ['low', 'medium', 'high', 'urgent'].includes(priority);
}

// Validate category values
export function isValidCategory(category: string): boolean {
  return ['technical', 'billing', 'general', 'feature_request'].includes(category);
}

// Validate status values
export function isValidStatus(status: string): boolean {
  return ['open', 'in_progress', 'waiting_for_customer', 'resolved', 'closed'].includes(status);
}