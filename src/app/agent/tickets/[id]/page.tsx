'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth/client';
import AuthWrapper from '@/components/auth/AuthWrapper';

interface User {
  id: string;
  email: string;
  name: string | null;
  role: string;
}

interface Comment {
  id: string;
  content: string;
  isInternal: boolean;
  createdAt: string;
  updatedAt: string;
  author: User;
  attachments: {
    id: string;
    filename: string;
    originalName: string;
    mimeType: string;
    size: number;
  }[];
}

interface Attachment {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  uploadedBy: User;
}

interface Ticket {
  id: string;
  ticketNumber: string;
  subject: string;
  description: string;
  status: string;
  priority: string;
  category: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  firstResponseAt: string | null;
  customer: User;
  assignedAgent: User | null;
  comments: Comment[];
  attachments: Attachment[];
  sla: {
    responseTimeHours: number | null;
    resolutionTimeHours: number | null;
    isResponseOverdue: boolean;
    isResolutionOverdue: boolean;
  };
}

interface Agent {
  id: string;
  email: string;
  name: string | null;
}

interface CannedResponse {
  id: string;
  title: string;
  content: string;
  category: string | null;
}

export default function AgentTicketDetail() {
  const params = useParams();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [replyContent, setReplyContent] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [isInternal, setIsInternal] = useState(false);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [onlineAgents, setOnlineAgents] = useState<Set<string>>(new Set());
  const [mentionSuggestions, setMentionSuggestions] = useState<Agent[]>([]);
  const [showMentions, setShowMentions] = useState(false);
  const [cursorPosition, setCursorPosition] = useState(0);
  const [cannedResponses, setCannedResponses] = useState<CannedResponse[]>([]);
  const [showCannedResponses, setShowCannedResponses] = useState(false);
  const [cannedResponseSearch, setCannedResponseSearch] = useState('');
  
  // Quick action states
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [updatingAssignment, setUpdatingAssignment] = useState(false);
  const [updatingPriority, setUpdatingPriority] = useState(false);
  
  // Merge functionality states
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [mergeTargetTickets, setMergeTargetTickets] = useState<Ticket[]>([]);
  const [selectedTargetTicket, setSelectedTargetTicket] = useState<string>('');
  const [mergeReason, setMergeReason] = useState('');
  const [searchingTickets, setSearchingTickets] = useState(false);
  const [mergingTickets, setMergingTickets] = useState(false);
  const [ticketSearchQuery, setTicketSearchQuery] = useState('');

  const ticketId = params.id as string;

  const fetchTicket = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      
      const response = await fetch(`/api/tickets/${ticketId}`, {
        credentials: 'include',
      });
      
      if (!response.ok) {
        if (response.status === 404) {
          throw new Error('Ticket not found');
        } else if (response.status === 403) {
          throw new Error('You do not have permission to view this ticket');
        }
        throw new Error('Failed to fetch ticket details');
      }
      
      const data: Ticket = await response.json();
      setTicket(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  // Fetch agents for assignment dropdown and mentions
  const fetchAgents = useCallback(async () => {
    try {
      // TODO: Create a proper agents endpoint
      const response = await fetch('/api/tickets', {
        credentials: 'include',
      });
      
      if (!response.ok) return;
      
      const data = await response.json();
      const uniqueAgents = new Map<string, Agent>();
      
      data.tickets.forEach((ticket: { assignedAgent?: Agent }) => {
        if (ticket.assignedAgent) {
          uniqueAgents.set(ticket.assignedAgent.id, ticket.assignedAgent);
        }
      });
      
      // Add current user if agent
      if (user && ['agent', 'admin'].includes(user.role)) {
        uniqueAgents.set(user.id, {
          id: user.id,
          email: user.email,
          name: user.name,
        });
      }
      
      setAgents(Array.from(uniqueAgents.values()));
      
      // Simulate some agents being online
      const online = new Set<string>();
      Array.from(uniqueAgents.values()).forEach((agent) => {
        if (Math.random() > 0.5) online.add(agent.id);
      });
      if (user) online.add(user.id);
      setOnlineAgents(online);
    } catch (err) {
      console.error('Error fetching agents:', err);
    }
  }, [user]);

  // Fetch canned responses
  const fetchCannedResponses = useCallback(async () => {
    try {
      const response = await fetch('/api/canned-responses?limit=100', {
        credentials: 'include',
      });
      
      if (!response.ok) return;
      
      const data = await response.json();
      setCannedResponses(data.cannedResponses || []);
    } catch (err) {
      console.error('Error fetching canned responses:', err);
    }
  }, []);

  useEffect(() => {
    fetchTicket();
    fetchAgents();
    fetchCannedResponses();
    
    // Poll for updates every 30 seconds
    const interval = setInterval(fetchTicket, 30000);
    return () => clearInterval(interval);
  }, [fetchTicket, fetchAgents, fetchCannedResponses]);

  // Debounced ticket search for merge functionality
  useEffect(() => {
    if (!showMergeModal) return;
    
    const timeoutId = setTimeout(() => {
      searchTicketsForMerge(ticketSearchQuery);
    }, 300);

    return () => clearTimeout(timeoutId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticketSearchQuery, showMergeModal]);

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyContent.trim() || submittingReply) return;

    try {
      setSubmittingReply(true);
      const response = await fetch(`/api/tickets/${ticketId}/comments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          content: replyContent,
          isInternal,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to send reply');
      }

      setReplyContent('');
      setIsInternal(false);
      await fetchTicket();
    } catch (err) {
      console.error('Error sending reply:', err);
      alert('Failed to send reply. Please try again.');
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleQuickStatusChange = async (newStatus: string) => {
    if (!ticket || updatingStatus) return;
    
    try {
      setUpdatingStatus(true);
      const response = await fetch(`/api/tickets/${ticketId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          status: newStatus,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to update status');
      }

      await fetchTicket();
    } catch (err) {
      console.error('Error updating status:', err);
      alert('Failed to update status. Please try again.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleAssignmentChange = async (agentId: string | null) => {
    if (!ticket || updatingAssignment) return;
    
    try {
      setUpdatingAssignment(true);
      const response = await fetch(`/api/tickets/${ticketId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          assignedAgentId: agentId,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to update assignment');
      }

      await fetchTicket();
    } catch (err) {
      console.error('Error updating assignment:', err);
      alert('Failed to update assignment. Please try again.');
    } finally {
      setUpdatingAssignment(false);
    }
  };

  const handlePriorityChange = async (newPriority: string) => {
    if (!ticket || updatingPriority) return;
    
    try {
      setUpdatingPriority(true);
      const response = await fetch(`/api/tickets/${ticketId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          priority: newPriority,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to update priority');
      }

      await fetchTicket();
    } catch (err) {
      console.error('Error updating priority:', err);
      alert('Failed to update priority. Please try again.');
    } finally {
      setUpdatingPriority(false);
    }
  };

  // Handle @mentions in textarea
  const handleReplyContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    const position = e.target.selectionStart;
    
    setReplyContent(value);
    setCursorPosition(position);

    // Check for @ mentions
    const textBeforeCursor = value.slice(0, position);
    const lastAtIndex = textBeforeCursor.lastIndexOf('@');
    
    if (lastAtIndex !== -1) {
      const textAfterAt = textBeforeCursor.slice(lastAtIndex + 1);
      
      if (textAfterAt.indexOf(' ') === -1) {
        // We're in the middle of typing a mention
        const searchTerm = textAfterAt.toLowerCase();
        const filteredAgents = agents.filter(agent => 
          (agent.name && agent.name.toLowerCase().includes(searchTerm)) ||
          agent.email.toLowerCase().includes(searchTerm)
        );
        setMentionSuggestions(filteredAgents);
        setShowMentions(true);
        return;
      }
    }
    
    setShowMentions(false);
  };

  const insertMention = (agent: Agent) => {
    const textBeforeCursor = replyContent.slice(0, cursorPosition);
    const textAfterCursor = replyContent.slice(cursorPosition);
    const lastAtIndex = textBeforeCursor.lastIndexOf('@');
    
    const beforeAt = textBeforeCursor.slice(0, lastAtIndex);
    const mentionText = `@${agent.name || agent.email}`;
    const newContent = beforeAt + mentionText + ' ' + textAfterCursor;
    
    setReplyContent(newContent);
    setShowMentions(false);
  };

  // Canned response functions
  const insertCannedResponse = (response: CannedResponse) => {
    const currentContent = replyContent.trim();
    const separator = currentContent ? '\n\n' : '';
    setReplyContent(currentContent + separator + response.content);
    setShowCannedResponses(false);
    setCannedResponseSearch('');
  };

  // Merge functionality
  const searchTicketsForMerge = async (query: string) => {
    if (!query.trim()) {
      setMergeTargetTickets([]);
      return;
    }

    try {
      setSearchingTickets(true);
      const response = await fetch(`/api/tickets?search=${encodeURIComponent(query)}&status=open,in_progress,waiting_for_customer&limit=10`, {
        credentials: 'include',
      });
      
      if (!response.ok) {
        console.error('Search response not ok:', response.status);
        throw new Error('Failed to search tickets');
      }
      
      const data = await response.json();
      console.log('Search response data:', data); // Debug log
      
      // Check if data has tickets array
      if (data && data.tickets && Array.isArray(data.tickets)) {
        // Filter out the current ticket from results
        const filteredTickets = data.tickets.filter((t: Ticket) => t.id !== ticketId);
        setMergeTargetTickets(filteredTickets);
      } else {
        console.error('Unexpected response format:', data);
        setMergeTargetTickets([]);
      }
    } catch (err) {
      console.error('Error searching tickets:', err);
      setMergeTargetTickets([]);
    } finally {
      setSearchingTickets(false);
    }
  };

  const handleMergeTicket = async () => {
    if (!selectedTargetTicket || mergingTickets) return;

    try {
      setMergingTickets(true);
      const response = await fetch(`/api/tickets/${ticketId}/merge`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          targetTicketId: selectedTargetTicket,
          reason: mergeReason.trim() || undefined,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to merge tickets');
      }

      const result = await response.json();
      
      // Show success message and redirect to target ticket
      alert(`Successfully merged this ticket into ${result.targetTicket.ticketNumber}`);
      router.push(`/agent/tickets/${selectedTargetTicket}`);
    } catch (err) {
      console.error('Error merging tickets:', err);
      alert(err instanceof Error ? err.message : 'Failed to merge tickets. Please try again.');
    } finally {
      setMergingTickets(false);
    }
  };

  const openMergeModal = () => {
    setShowMergeModal(true);
    setSelectedTargetTicket('');
    setMergeReason('');
    setTicketSearchQuery('');
    setMergeTargetTickets([]);
  };

  const filteredCannedResponses = cannedResponses.filter(response => {
    if (!cannedResponseSearch) return true;
    const searchTerm = cannedResponseSearch.toLowerCase();
    return (
      response.title.toLowerCase().includes(searchTerm) ||
      response.content.toLowerCase().includes(searchTerm) ||
      (response.category && response.category.toLowerCase().includes(searchTerm))
    );
  });

  // Helper functions
  const getStatusBadgeColor = (status: string) => {
    switch (status) {
      case 'open':
        return 'bg-red-100 text-red-800';
      case 'in_progress':
        return 'bg-yellow-100 text-yellow-800';
      case 'waiting_for_customer':
        return 'bg-blue-100 text-blue-800';
      case 'resolved':
        return 'bg-green-100 text-green-800';
      case 'closed':
        return 'bg-gray-100 text-gray-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getPriorityBadgeColor = (priority: string) => {
    switch (priority) {
      case 'urgent':
        return 'bg-red-100 text-red-800';
      case 'high':
        return 'bg-orange-100 text-orange-800';
      case 'medium':
        return 'bg-yellow-100 text-yellow-800';
      case 'low':
        return 'bg-green-100 text-green-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const formatStatus = (status: string) => {
    return status.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase());
  };

  const formatPriority = (priority: string) => {
    return priority.charAt(0).toUpperCase() + priority.slice(1);
  };

  const formatCategory = (category: string) => {
    return category.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase());
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const handleFileDownload = (attachmentId: string, filename: string) => {
    const link = document.createElement('a');
    link.href = `/api/attachments/${attachmentId}`;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <AuthWrapper requireAuth={true} allowedRoles={['agent', 'admin', 'auditor']}>
      <div className="min-h-screen bg-gray-50">
        {/* Navigation */}
        <nav className="bg-white shadow">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between h-16">
              <div className="flex items-center space-x-4">
                <button
                  onClick={() => router.push('/agent/dashboard')}
                  className="text-blue-600 hover:text-blue-800 font-medium"
                >
                  ← Back to Dashboard
                </button>
                {ticket && (
                  <h1 className="text-xl font-semibold text-gray-900">
                    {ticket.ticketNumber}
                  </h1>
                )}
              </div>
              <div className="flex items-center space-x-4">
                <span className="text-gray-700">Welcome, {user?.email}</span>
                <button
                  onClick={logout}
                  className="bg-gray-600 hover:bg-gray-700 text-white px-4 py-2 rounded-md text-sm font-medium"
                >
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </nav>

        <main className="max-w-6xl mx-auto py-6 sm:px-6 lg:px-8">
          <div className="px-4 py-6 sm:px-0">
            {loading ? (
              <div className="text-center py-12">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                <p className="mt-2 text-gray-500">Loading ticket details...</p>
              </div>
            ) : error ? (
              <div className="text-center py-12">
                <p className="text-red-600">Error: {error}</p>
                <button
                  onClick={fetchTicket}
                  className="mt-2 text-blue-600 hover:text-blue-500"
                >
                  Try again
                </button>
              </div>
            ) : ticket ? (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Main Ticket Content */}
                <div className="lg:col-span-2 space-y-6">
                  {/* Ticket Header */}
                  <div className="bg-white shadow rounded-lg p-6">
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex-1">
                        <div className="flex items-center space-x-3 mb-2">
                          <h1 className="text-2xl font-bold text-gray-900">
                            {ticket.subject}
                          </h1>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mb-4">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusBadgeColor(ticket.status)}`}>
                            {formatStatus(ticket.status)}
                          </span>
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getPriorityBadgeColor(ticket.priority)}`}>
                            {formatPriority(ticket.priority)}
                          </span>
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800">
                            {formatCategory(ticket.category)}
                          </span>
                        </div>
                        <div className="text-sm text-gray-600 space-y-1">
                          <p><span className="font-medium">Customer:</span> {ticket.customer.name || ticket.customer.email}</p>
                          <p><span className="font-medium">Created:</span> {formatDate(ticket.createdAt)}</p>
                          <p><span className="font-medium">Last updated:</span> {formatDate(ticket.updatedAt)}</p>
                          {ticket.assignedAgent && (
                            <p><span className="font-medium">Assigned to:</span> {ticket.assignedAgent.name || ticket.assignedAgent.email}</p>
                          )}
                        </div>
                      </div>
                    </div>
                    
                    {/* SLA Indicators */}
                    {(ticket.sla.isResponseOverdue || ticket.sla.isResolutionOverdue) && (
                      <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md">
                        <div className="flex">
                          <svg className="h-5 w-5 text-red-400" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                          </svg>
                          <div className="ml-3">
                            <h3 className="text-sm font-medium text-red-800">
                              SLA Warning
                            </h3>
                            <div className="mt-2 text-sm text-red-700">
                              {ticket.sla.isResponseOverdue && <p>Response time SLA exceeded</p>}
                              {ticket.sla.isResolutionOverdue && <p>Resolution time SLA exceeded</p>}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                    
                    {/* Original Description */}
                    <div className="mt-6 pt-6 border-t border-gray-200">
                      <h3 className="text-lg font-medium text-gray-900 mb-3">Description</h3>
                      <div 
                        className="prose prose-sm max-w-none text-gray-700"
                        dangerouslySetInnerHTML={{ __html: ticket.description }}
                      />
                    </div>

                    {/* Ticket Attachments */}
                    {ticket.attachments.length > 0 && (
                      <div className="mt-6 pt-6 border-t border-gray-200">
                        <h3 className="text-lg font-medium text-gray-900 mb-3">Attachments</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {ticket.attachments.map((attachment) => (
                            <div
                              key={attachment.id}
                              className="flex items-center p-3 bg-gray-50 rounded-lg hover:bg-gray-100 cursor-pointer"
                              onClick={() => handleFileDownload(attachment.id, attachment.originalName)}
                            >
                              <div className="flex-shrink-0">
                                {attachment.mimeType.startsWith('image/') ? (
                                  <svg className="w-8 h-8 text-green-600" fill="currentColor" viewBox="0 0 20 20">
                                    <path fillRule="evenodd" d="M4 3a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V5a2 2 0 00-2-2H4zm12 12H4l4-8 3 6 2-4 3 6z" clipRule="evenodd" />
                                  </svg>
                                ) : (
                                  <svg className="w-8 h-8 text-blue-600" fill="currentColor" viewBox="0 0 20 20">
                                    <path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" />
                                  </svg>
                                )}
                              </div>
                              <div className="ml-3 flex-1 min-w-0">
                                <p className="text-sm font-medium text-gray-900 truncate">
                                  {attachment.originalName}
                                </p>
                                <p className="text-xs text-gray-500">
                                  {formatFileSize(attachment.size)}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Comments Thread */}
                  <div className="bg-white shadow rounded-lg p-6">
                    <h3 className="text-lg font-medium text-gray-900 mb-6">Conversation</h3>
                    
                    {ticket.comments.length === 0 ? (
                      <p className="text-gray-500 text-center py-8">No replies yet. Be the first to respond!</p>
                    ) : (
                      <div className="space-y-6">
                        {ticket.comments.map((comment) => (
                          <div key={comment.id} className={`flex space-x-4 ${comment.isInternal ? 'bg-yellow-50 -mx-4 -my-2 px-4 py-4 rounded-lg border-l-4 border-yellow-400' : ''}`}>
                            <div className="flex-shrink-0">
                              <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                                comment.isInternal ? 'bg-yellow-100' : 
                                comment.author.role === 'customer' ? 'bg-blue-100' : 'bg-green-100'
                              }`}>
                                <span className={`text-sm font-medium ${
                                  comment.isInternal ? 'text-yellow-600' :
                                  comment.author.role === 'customer' ? 'text-blue-600' : 'text-green-600'
                                }`}>
                                  {comment.author.name ? comment.author.name.charAt(0).toUpperCase() : comment.author.email.charAt(0).toUpperCase()}
                                </span>
                              </div>
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center space-x-2">
                                  <p className="text-sm font-medium text-gray-900">
                                    {comment.author.name || comment.author.email}
                                  </p>
                                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                                    comment.author.role === 'customer' ? 'bg-blue-100 text-blue-800' :
                                    comment.author.role === 'agent' ? 'bg-green-100 text-green-800' :
                                    'bg-gray-100 text-gray-800'
                                  }`}>
                                    {comment.author.role}
                                  </span>
                                  {comment.isInternal && (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-yellow-100 text-yellow-800">
                                      <svg className="w-3 h-3 mr-1" fill="currentColor" viewBox="0 0 20 20">
                                        <path fillRule="evenodd" d="M3.707 2.293a1 1 0 00-1.414 1.414l14 14a1 1 0 001.414-1.414l-1.473-1.473A10.014 10.014 0 0019.542 10C18.268 5.943 14.478 3 10 3a9.958 9.958 0 00-4.512 1.074l-1.78-1.781zm4.261 4.26l1.514 1.515a2.003 2.003 0 012.45 2.45l1.514 1.514a4 4 0 00-5.478-5.478z" clipRule="evenodd" />
                                        <path d="M12.454 16.697L9.75 13.992a4 4 0 01-3.742-3.741L2.335 6.578A9.98 9.98 0 00.458 10c1.274 4.057 5.065 7 9.542 7 .847 0 1.669-.105 2.454-.303z" />
                                      </svg>
                                      Internal Note
                                    </span>
                                  )}
                                  {onlineAgents.has(comment.author.id) && (
                                    <div className="flex items-center">
                                      <div className="w-2 h-2 bg-green-400 rounded-full"></div>
                                      <span className="ml-1 text-xs text-gray-500">Online</span>
                                    </div>
                                  )}
                                </div>
                                <p className="text-sm text-gray-500">
                                  {formatDate(comment.createdAt)}
                                </p>
                              </div>
                              <div 
                                className="mt-2 prose prose-sm max-w-none text-gray-700"
                                dangerouslySetInnerHTML={{ __html: comment.content }}
                              />
                              
                              {/* Comment Attachments */}
                              {comment.attachments.length > 0 && (
                                <div className="mt-3">
                                  <div className="flex flex-wrap gap-2">
                                    {comment.attachments.map((attachment) => (
                                      <div
                                        key={attachment.id}
                                        className="flex items-center px-3 py-2 bg-gray-50 rounded-md hover:bg-gray-100 cursor-pointer text-sm"
                                        onClick={() => handleFileDownload(attachment.id, attachment.originalName)}
                                      >
                                        <svg className="w-4 h-4 text-blue-600 mr-2" fill="currentColor" viewBox="0 0 20 20">
                                          <path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" />
                                        </svg>
                                        <span className="text-gray-700 truncate max-w-xs">
                                          {attachment.originalName}
                                        </span>
                                        <span className="text-gray-500 ml-1">
                                          ({formatFileSize(attachment.size)})
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Reply Form */}
                  {!['closed'].includes(ticket.status) && user && ['agent', 'admin'].includes(user.role) && (
                    <div className="bg-white shadow rounded-lg p-6">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="text-lg font-medium text-gray-900">Add Reply</h3>
                        {cannedResponses.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowCannedResponses(!showCannedResponses)}
                            className="text-blue-600 hover:text-blue-500 text-sm font-medium"
                          >
                            {showCannedResponses ? 'Hide' : 'Use'} Canned Responses
                          </button>
                        )}
                      </div>

                      {/* Canned Responses Panel */}
                      {showCannedResponses && (
                        <div className="mb-4 p-4 bg-gray-50 rounded-lg border">
                          <div className="mb-3">
                            <input
                              type="text"
                              placeholder="Search canned responses..."
                              value={cannedResponseSearch}
                              onChange={(e) => setCannedResponseSearch(e.target.value)}
                              className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm text-gray-900"
                            />
                          </div>
                          <div className="max-h-60 overflow-y-auto space-y-2">
                            {filteredCannedResponses.length === 0 ? (
                              <p className="text-sm text-gray-500 text-center py-4">
                                {cannedResponseSearch ? 'No canned responses match your search' : 'No canned responses available'}
                              </p>
                            ) : (
                              filteredCannedResponses.map((response) => (
                                <div
                                  key={response.id}
                                  className="p-3 bg-white rounded border hover:bg-blue-50 cursor-pointer"
                                  onClick={() => insertCannedResponse(response)}
                                >
                                  <div className="flex items-start justify-between">
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center space-x-2">
                                        <h4 className="text-sm font-medium text-gray-900 truncate">
                                          {response.title}
                                        </h4>
                                        {response.category && (
                                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800">
                                            {response.category}
                                          </span>
                                        )}
                                      </div>
                                      <p className="mt-1 text-sm text-gray-600 line-clamp-2">
                                        {response.content.length > 100 
                                          ? response.content.substring(0, 100) + '...'
                                          : response.content
                                        }
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      className="ml-2 text-blue-600 hover:text-blue-500 text-xs font-medium"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        insertCannedResponse(response);
                                      }}
                                    >
                                      Insert
                                    </button>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}

                      <form onSubmit={handleReplySubmit}>
                        <div className="mb-4">
                          <div className="flex items-center space-x-4 mb-3">
                            <label className="flex items-center">
                              <input
                                type="radio"
                                name="replyType"
                                checked={!isInternal}
                                onChange={() => setIsInternal(false)}
                                className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300"
                              />
                              <span className="ml-2 text-sm text-gray-700">Customer Reply</span>
                            </label>
                            <label className="flex items-center">
                              <input
                                type="radio"
                                name="replyType"
                                checked={isInternal}
                                onChange={() => setIsInternal(true)}
                                className="h-4 w-4 text-yellow-600 focus:ring-yellow-500 border-gray-300"
                              />
                              <span className="ml-2 text-sm text-gray-700">Internal Note</span>
                            </label>
                          </div>
                          <div className="relative">
                            <textarea
                              rows={6}
                              value={replyContent}
                              onChange={handleReplyContentChange}
                              className={`block w-full rounded-md border-gray-300 shadow-sm focus:ring-2 sm:text-sm text-gray-900 placeholder-gray-500 ${
                                isInternal ? 'focus:border-yellow-500 focus:ring-yellow-500 bg-yellow-50' : 'focus:border-blue-500 focus:ring-blue-500'
                              }`}
                              placeholder={isInternal ? 'Type your internal note here... Use @mentions to notify other agents' : 'Type your reply to the customer here...'}
                              required
                              disabled={submittingReply}
                            />
                            
                            {/* Mention suggestions dropdown */}
                            {showMentions && mentionSuggestions.length > 0 && (
                              <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-md shadow-lg">
                                {mentionSuggestions.map((agent) => (
                                  <button
                                    key={agent.id}
                                    type="button"
                                    onClick={() => insertMention(agent)}
                                    className="w-full px-4 py-2 text-left hover:bg-gray-100 focus:bg-gray-100 focus:outline-none"
                                  >
                                    <div className="flex items-center">
                                      <div className="w-6 h-6 bg-blue-100 rounded-full flex items-center justify-center mr-2">
                                        <span className="text-xs font-medium text-blue-600">
                                          {agent.name ? agent.name.charAt(0).toUpperCase() : agent.email.charAt(0).toUpperCase()}
                                        </span>
                                      </div>
                                      <div>
                                        <p className="text-sm font-medium text-gray-900">
                                          {agent.name || agent.email}
                                        </p>
                                        {agent.name && (
                                          <p className="text-xs text-gray-500">{agent.email}</p>
                                        )}
                                      </div>
                                      {onlineAgents.has(agent.id) && (
                                        <div className="ml-auto w-2 h-2 bg-green-400 rounded-full"></div>
                                      )}
                                    </div>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex justify-between items-center">
                          <div className="text-sm text-gray-500">
                            {isInternal ? (
                              <span className="flex items-center text-yellow-600">
                                <svg className="w-4 h-4 mr-1" fill="currentColor" viewBox="0 0 20 20">
                                  <path fillRule="evenodd" d="M3.707 2.293a1 1 0 00-1.414 1.414l14 14a1 1 0 001.414-1.414l-1.473-1.473A10.014 10.014 0 0019.542 10C18.268 5.943 14.478 3 10 3a9.958 9.958 0 00-4.512 1.074l-1.78-1.781zm4.261 4.26l1.514 1.515a2.003 2.003 0 012.45 2.45l1.514 1.514a4 4 0 00-5.478-5.478z" clipRule="evenodd" />
                                  <path d="M12.454 16.697L9.75 13.992a4 4 0 01-3.742-3.741L2.335 6.578A9.98 9.98 0 00.458 10c1.274 4.057 5.065 7 9.542 7 .847 0 1.669-.105 2.454-.303z" />
                                </svg>
                                Internal note - not visible to customer
                              </span>
                            ) : (
                              <span>Reply will be visible to the customer</span>
                            )}
                          </div>
                          <button
                            type="submit"
                            disabled={!replyContent.trim() || submittingReply}
                            className={`inline-flex items-center px-4 py-2 border border-transparent shadow-sm text-sm font-medium rounded-md text-white focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed ${
                              isInternal ? 'bg-yellow-600 hover:bg-yellow-700 focus:ring-yellow-500' : 'bg-blue-600 hover:bg-blue-700 focus:ring-blue-500'
                            }`}
                          >
                            {submittingReply ? (
                              <>
                                <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                                {isInternal ? 'Adding Note...' : 'Sending...'}
                              </>
                            ) : (
                              isInternal ? 'Add Internal Note' : 'Send Reply'
                            )}
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </div>

                {/* Sidebar - Quick Actions */}
                <div className="lg:col-span-1">
                  <div className="bg-white shadow rounded-lg p-6 sticky top-6">
                    <h3 className="text-lg font-medium text-gray-900 mb-6">Quick Actions</h3>
                    
                    {/* Status Update */}
                    <div className="mb-6">
                      <label className="block text-sm font-medium text-gray-700 mb-2">Status</label>
                      <select
                        value={ticket.status}
                        onChange={(e) => handleQuickStatusChange(e.target.value)}
                        disabled={updatingStatus}
                        className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm text-gray-900 disabled:opacity-50"
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="waiting_for_customer">Waiting for Customer</option>
                        <option value="resolved">Resolved</option>
                        <option value="closed">Closed</option>
                      </select>
                      {updatingStatus && (
                        <p className="mt-1 text-xs text-gray-500">Updating...</p>
                      )}
                    </div>

                    {/* Priority Update */}
                    <div className="mb-6">
                      <label className="block text-sm font-medium text-gray-700 mb-2">Priority</label>
                      <select
                        value={ticket.priority}
                        onChange={(e) => handlePriorityChange(e.target.value)}
                        disabled={updatingPriority}
                        className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm text-gray-900 disabled:opacity-50"
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="urgent">Urgent</option>
                      </select>
                      {updatingPriority && (
                        <p className="mt-1 text-xs text-gray-500">Updating...</p>
                      )}
                    </div>

                    {/* Assignment */}
                    <div className="mb-6">
                      <label className="block text-sm font-medium text-gray-700 mb-2">Assigned To</label>
                      <select
                        value={ticket.assignedAgent?.id || ''}
                        onChange={(e) => handleAssignmentChange(e.target.value || null)}
                        disabled={updatingAssignment}
                        className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm text-gray-900 disabled:opacity-50"
                      >
                        <option value="">Unassigned</option>
                        {agents.map((agent) => (
                          <option key={agent.id} value={agent.id}>
                            {agent.name || agent.email}
                            {onlineAgents.has(agent.id) ? ' 🟢' : ''}
                          </option>
                        ))}
                      </select>
                      {updatingAssignment && (
                        <p className="mt-1 text-xs text-gray-500">Updating...</p>
                      )}
                      
                      <button
                        onClick={() => handleAssignmentChange(user?.id || null)}
                        disabled={updatingAssignment || ticket.assignedAgent?.id === user?.id}
                        className="mt-2 w-full inline-flex justify-center items-center px-3 py-2 border border-gray-300 shadow-sm text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
                      >
                        Assign to me
                      </button>
                    </div>

                    {/* Merge Ticket */}
                    {ticket.status !== 'closed' && user && ['agent', 'admin'].includes(user.role) && (
                      <div className="mb-6">
                        <h4 className="text-sm font-medium text-gray-700 mb-3">Ticket Actions</h4>
                        <button
                          onClick={openMergeModal}
                          className="w-full inline-flex justify-center items-center px-3 py-2 border border-orange-300 shadow-sm text-sm font-medium rounded-md text-orange-700 bg-orange-50 hover:bg-orange-100 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-orange-500"
                        >
                          <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
                          </svg>
                          Merge Ticket
                        </button>
                      </div>
                    )}

                    {/* Online Agents */}
                    <div className="mb-6">
                      <h4 className="text-sm font-medium text-gray-700 mb-3">Online Agents</h4>
                      <div className="space-y-2">
                        {agents
                          .filter(agent => onlineAgents.has(agent.id))
                          .map((agent) => (
                            <div key={agent.id} className="flex items-center space-x-2">
                              <div className="w-2 h-2 bg-green-400 rounded-full"></div>
                              <span className="text-sm text-gray-700">
                                {agent.name || agent.email}
                              </span>
                              {agent.id === user?.id && (
                                <span className="text-xs text-gray-500">(You)</span>
                              )}
                            </div>
                          ))}
                        {agents.filter(agent => onlineAgents.has(agent.id)).length === 0 && (
                          <p className="text-sm text-gray-500">No agents currently online</p>
                        )}
                      </div>
                    </div>

                    {/* Ticket Info */}
                    <div className="pt-6 border-t border-gray-200">
                      <h4 className="text-sm font-medium text-gray-700 mb-3">Ticket Info</h4>
                      <div className="space-y-2 text-sm text-gray-600">
                        <div>
                          <span className="font-medium">ID:</span> {ticket.ticketNumber}
                        </div>
                        <div>
                          <span className="font-medium">Category:</span> {formatCategory(ticket.category)}
                        </div>
                        <div>
                          <span className="font-medium">Comments:</span> {ticket.comments.length}
                        </div>
                        <div>
                          <span className="font-medium">Attachments:</span> {ticket.attachments.length + ticket.comments.reduce((sum, comment) => sum + comment.attachments.length, 0)}
                        </div>
                        {ticket.tags.length > 0 && (
                          <div>
                            <span className="font-medium">Tags:</span>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {ticket.tags.map((tag, index) => (
                                <span
                                  key={index}
                                  className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-800"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </main>

        {/* Merge Ticket Modal */}
        {showMergeModal && (
          <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
            <div className="relative top-20 mx-auto p-5 border w-full max-w-2xl shadow-lg rounded-md bg-white">
              <div className="mt-3">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-medium text-gray-900">
                    Merge Ticket {ticket?.ticketNumber}
                  </h3>
                  <button
                    onClick={() => setShowMergeModal(false)}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                <div className="mb-4">
                  <p className="text-sm text-gray-600">
                    This will merge the current ticket into another ticket. All comments and attachments will be moved to the target ticket, and this ticket will be closed.
                  </p>
                </div>

                {/* Search for target ticket */}
                <div className="mb-4">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Search for target ticket
                  </label>
                  <input
                    type="text"
                    value={ticketSearchQuery}
                    onChange={(e) => setTicketSearchQuery(e.target.value)}
                    placeholder="Search by ticket number, subject, or customer..."
                    className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm text-gray-900"
                  />
                  {searchingTickets && (
                    <p className="mt-1 text-xs text-gray-500">Searching...</p>
                  )}
                </div>

                {/* Ticket selection */}
                {mergeTargetTickets.length > 0 && (
                  <div className="mb-4">
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Select target ticket
                    </label>
                    <div className="max-h-60 overflow-y-auto border border-gray-300 rounded-md">
                      {mergeTargetTickets.map((targetTicket) => (
                        <label
                          key={targetTicket.id}
                          className="flex items-start p-3 hover:bg-gray-50 cursor-pointer border-b border-gray-200 last:border-b-0"
                        >
                          <input
                            type="radio"
                            name="targetTicket"
                            value={targetTicket.id}
                            checked={selectedTargetTicket === targetTicket.id}
                            onChange={(e) => setSelectedTargetTicket(e.target.value)}
                            className="mt-1 h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300"
                          />
                          <div className="ml-3 flex-1 min-w-0">
                            <div className="flex items-center space-x-2 mb-1">
                              <span className="text-sm font-medium text-gray-900">
                                {targetTicket.ticketNumber}
                              </span>
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${getStatusBadgeColor(targetTicket.status)}`}>
                                {formatStatus(targetTicket.status)}
                              </span>
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${getPriorityBadgeColor(targetTicket.priority)}`}>
                                {formatPriority(targetTicket.priority)}
                              </span>
                            </div>
                            <p className="text-sm text-gray-700 line-clamp-2 mb-1">
                              {targetTicket.subject}
                            </p>
                            <p className="text-xs text-gray-500">
                              Customer: {targetTicket.customer.name || targetTicket.customer.email} • 
                              Created: {formatDate(targetTicket.createdAt)}
                            </p>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {ticketSearchQuery && !searchingTickets && mergeTargetTickets.length === 0 && (
                  <div className="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded-md">
                    <p className="text-sm text-yellow-800">
                      No open tickets found matching your search. Try a different search term.
                    </p>
                  </div>
                )}

                {/* Merge reason */}
                <div className="mb-6">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Merge reason (optional)
                  </label>
                  <textarea
                    rows={3}
                    value={mergeReason}
                    onChange={(e) => setMergeReason(e.target.value)}
                    placeholder="Explain why these tickets are being merged..."
                    className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm text-gray-900"
                  />
                </div>

                {/* Action buttons */}
                <div className="flex items-center justify-end space-x-3">
                  <button
                    onClick={() => setShowMergeModal(false)}
                    disabled={mergingTickets}
                    className="px-4 py-2 border border-gray-300 shadow-sm text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleMergeTicket}
                    disabled={!selectedTargetTicket || mergingTickets}
                    className="px-4 py-2 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-orange-600 hover:bg-orange-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-orange-500 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {mergingTickets ? (
                      <>
                        <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Merging...
                      </>
                    ) : (
                      'Merge Tickets'
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AuthWrapper>
  );
}