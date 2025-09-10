# Helpdesk Application Specification

## Overview
A modern helpdesk application that allows customers to submit support tickets through a passwordless authentication system and enables agents to manage and respond to these tickets efficiently.

## Core User Roles

### Customer
- Authenticates itself with magic link
- Submit support tickets
- View their own tickets
- Reply to agent responses
- Upload file attachments

### Agent
- Authenticates with password and optional 2FA
- View all tickets in the system
- Assign tickets to themselves or other agents
- Add internal comments (not visible to customers)
- Reply to customers
- Update ticket status and priority
- Upload file attachments

### Admin
- Manage agents
- System configuration
- Analytics and reporting

### Auditor
- View all tickets in the system
- View all comments in the system
- View all attachments in the system
- Cannot modify tickets or comments or configure the system

## Authentication System

### Passwordless Authentication for Customers
- **Email-based login**: Users enter email address to receive magic link
- **Magic link**: Time-limited (15-minute expiry) single-use token sent via email
- **Session management**: Secure session tokens with appropriate expiration
- **Role detection**: Automatically determine if email belongs to agent or customer


### Password-based Authentication for Agents
- **Password-based login**: Users enter password to authenticate
- **2FA**: Optional two-factor authentication (TOTP)
- **Session management**: Secure session tokens with appropriate expiration
- **Role detection**: Automatically determine if email belongs to agent or customer

## Ticket Management

### Ticket Creation
- **Web form fields**:
  - Subject (required, max 255 characters)
  - Description (required, rich text support)
  - Priority (Low, Medium, High, Urgent)
  - Category (dropdown: Technical, Billing, General, Feature Request)
  - File attachments (up to 5 files, 10MB total limit)
- **Auto-generated fields**:
  - Unique ticket ID (e.g., HELP-2024-001234)
  - Creation timestamp
  - Customer information (from authenticated session)
  - Initial status: "Open"

### Ticket Properties
- **Status**: Open, In Progress, Waiting for Customer, Resolved, Closed
- **Priority**: Low, Medium, High, Urgent
- **Category**: Technical, Billing, General, Feature Request
- **Assigned Agent**: Can be unassigned initially
- **Tags**: Flexible tagging system for organization
- **SLA Timers**: Response and resolution time tracking

## Communication System

### Comments & Replies
- **Customer replies**: Visible to customer and all agents
- **Agent replies**: Visible to customer and all agents
- **Internal comments**: Only visible to agents (marked with distinct styling)
- **Comment metadata**: Author, timestamp, type (reply/internal)
- **Rich text support**: Basic formatting (bold, italic, lists, links)
- **Email notifications**: Notify relevant parties of new comments

### File Attachments
- **Supported formats**: Images (jpg, png, gif), documents (pdf, doc, docx, txt), archives (zip)
- **File size limits**: 10MB per file, 50MB total per ticket
- **Security**: SAafe filename handling
- **Storage**: Organized by ticket ID with secure access controls
- **Preview**: Image thumbnails, file type icons

## User Interface Requirements

### Customer Portal
- **Dashboard**: List of user's tickets with status and last update
- **Ticket view**: Full ticket details with comment thread
- **New ticket form**: Clean, intuitive ticket creation
- **File upload**: Drag-and-drop with progress indicators
- **Mobile responsive**: Works well on phones and tablets

### Agent Dashboard
- **Ticket queue**: Sortable/filterable list of all tickets
- **Filters**: By status, priority, assigned agent, category, date range
- **Ticket details**: Full ticket view with all communication history
- **Quick actions**: Status updates, assignment changes, priority modifications
- **Internal comments**: Clearly distinguished from customer-visible replies
- **Agent presence**: Show which agents are online/available

## Technical Requirements

### Real-time Features
- **Live updates**: New tickets and comments appear without page refresh
- **Agent presence**: Show which agents are currently active
- **Typing indicators**: Show when someone is composing a reply
- **Notification system**: Browser notifications for new activity

### Email Integration
- **Magic link delivery**: Reliable email sending for authentication
- **Ticket notifications**: Email customers and agents about updates
- **Email templates**: Professional, branded email templates
- **Email parsing**: Future scope - receive tickets via email

### Data Requirements
- **Database entities**: Users, Tickets, Comments, Attachments, Sessions
- **Relationships**: Proper foreign keys and indexes
- **Audit trail**: Track all ticket changes and user actions
- **Soft deletes**: Maintain data integrity for historical purposes

### Security & Performance
- **File upload security**: Virus scanning, type validation, secure storage
- **Rate limiting**: Prevent spam and abuse
- **Data validation**: Server-side validation for all inputs
- **HTTPS**: Secure communication for all endpoints
- **Session security**: Secure cookie handling and CSRF protection

## User Stories

### Customer Stories
1. As a customer, I want to submit a support ticket without creating a password, so I can get help quickly
2. As a customer, I want to attach screenshots to my ticket, so I can better explain my issue
3. As a customer, I want to see the status of my tickets, so I know if they're being worked on
4. As a customer, I want to reply to agent responses, so I can provide additional information

### Agent Stories
1. As an agent, I want to see all open tickets in a queue, so I can prioritize my work
2. As an agent, I want to add internal comments, so I can collaborate with other agents
3. As an agent, I want to assign tickets to myself, so customers know who is helping them
4. As an agent, I want to update ticket status, so customers know the progress

## API Endpoints (Reference)

### Authentication
- `POST /auth/request-magic-link` - Send magic link to email
- `GET /auth/verify/:token` - Verify magic link and create session
- `POST /auth/logout` - End user session

### Tickets
- `GET /api/tickets` - List tickets (filtered by role)
- `POST /api/tickets` - Create new ticket
- `GET /api/tickets/:id` - Get ticket details
- `PATCH /api/tickets/:id` - Update ticket properties
- `POST /api/tickets/:id/comments` - Add comment/reply
- `POST /api/tickets/:id/attachments` - Upload attachment

### File Management
- `GET /api/attachments/:id` - Download attachment (with auth check)
- `DELETE /api/attachments/:id` - Remove attachment (agents only)

## Success Metrics

### Functional Goals
- Customers can successfully submit tickets without friction
- Agents can efficiently manage and respond to tickets
- File attachments work reliably across different browsers
- Real-time updates function without performance issues

### Performance Goals
- Page load times under 2 seconds
- File uploads complete within reasonable time
- Real-time updates with minimal latency
- System handles concurrent users without degradation

## Technical Requirements

* Tailwind CSS v4 for styling
* works on mobile
* use SQLite for simple deployment
* development mode with emulated email delivery
