'use client';

import { useState, useRef, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth/client';
import AuthWrapper from '@/components/auth/AuthWrapper';

interface FormData {
  subject: string;
  description: string;
  priority: string;
  category: string;
  tags: string[];
}

interface FormErrors {
  subject?: string;
  description?: string;
  category?: string;
  files?: string;
  general?: string;
}

interface UploadedFile {
  file: File;
  id: string;
  progress: number;
  error?: string;
}

export default function NewTicketPage() {
  const { user } = useAuth();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [formData, setFormData] = useState<FormData>({
    subject: '',
    description: '',
    priority: 'medium',
    category: '',
    tags: [],
  });
  
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');

  const validateForm = (): FormErrors => {
    const newErrors: FormErrors = {};

    if (!formData.subject.trim()) {
      newErrors.subject = 'Subject is required';
    } else if (formData.subject.length > 255) {
      newErrors.subject = 'Subject must be less than 255 characters';
    }

    if (!formData.description.trim()) {
      newErrors.description = 'Description is required';
    }

    if (!formData.category) {
      newErrors.category = 'Category is required';
    }

    // Check file size limits
    const totalSize = uploadedFiles.reduce((sum, file) => sum + file.file.size, 0);
    const maxFileSize = 10 * 1024 * 1024; // 10MB per file
    const maxTotalSize = 50 * 1024 * 1024; // 50MB total

    const oversizedFiles = uploadedFiles.filter(file => file.file.size > maxFileSize);
    if (oversizedFiles.length > 0) {
      newErrors.files = `Some files exceed the 10MB limit: ${oversizedFiles.map(f => f.file.name).join(', ')}`;
    } else if (totalSize > maxTotalSize) {
      newErrors.files = `Total file size exceeds 50MB limit (current: ${(totalSize / (1024 * 1024)).toFixed(1)}MB)`;
    } else if (uploadedFiles.length > 5) {
      newErrors.files = 'Maximum 5 files allowed per ticket';
    }

    return newErrors;
  };

  const handleInputChange = (field: keyof FormData, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    // Clear errors when user starts typing
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: undefined }));
    }
  };

  const handleFileSelect = (files: FileList | File[]) => {
    const fileArray = Array.from(files);
    const newFiles: UploadedFile[] = fileArray.map(file => ({
      file,
      id: Math.random().toString(36).substring(7),
      progress: 0,
    }));
    
    setUploadedFiles(prev => [...prev, ...newFiles]);
  };

  const removeFile = (fileId: string) => {
    setUploadedFiles(prev => prev.filter(f => f.id !== fileId));
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    
    const files = Array.from(e.dataTransfer.files);
    handleFileSelect(files);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    
    const formErrors = validateForm();
    if (Object.keys(formErrors).length > 0) {
      setErrors(formErrors);
      return;
    }

    setIsSubmitting(true);
    setErrors({});
    setSuccessMessage('');

    try {
      // Create the ticket first
      const ticketResponse = await fetch('/api/tickets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          subject: formData.subject.trim(),
          description: formData.description.trim(),
          priority: formData.priority,
          category: formData.category,
          tags: formData.tags,
        }),
      });

      if (!ticketResponse.ok) {
        const errorData = await ticketResponse.json();
        throw new Error(errorData.error || 'Failed to create ticket');
      }

      const ticket = await ticketResponse.json();

      // Upload files if any
      if (uploadedFiles.length > 0) {
        const formDataUpload = new FormData();
        uploadedFiles.forEach(({ file }) => {
          formDataUpload.append('files', file);
        });

        const uploadResponse = await fetch(`/api/tickets/${ticket.id}/attachments`, {
          method: 'POST',
          credentials: 'include',
          body: formDataUpload,
        });

        if (!uploadResponse.ok) {
          // Ticket was created but file upload failed
          console.warn('File upload failed, but ticket was created successfully');
        }
      }

      setSuccessMessage('Ticket created successfully! Redirecting...');
      
      // Redirect to ticket details or dashboard after short delay
      setTimeout(() => {
        router.push(`/tickets/${ticket.id}`);
      }, 1500);

    } catch (error) {
      console.error('Error creating ticket:', error);
      setErrors({
        general: error instanceof Error ? error.message : 'An unexpected error occurred',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  return (
    <AuthWrapper requireAuth={true} allowedRoles={['customer']}>
      <div className="min-h-screen bg-gray-50">
        {/* Navigation */}
        <nav className="bg-white shadow">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between h-16">
              <div className="flex items-center">
                <button
                  onClick={() => router.back()}
                  className="mr-4 text-gray-600 hover:text-gray-900"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <h1 className="text-xl font-semibold text-gray-900">Create New Ticket</h1>
              </div>
              <div className="flex items-center">
                <span className="text-gray-700">Welcome, {user?.email}</span>
              </div>
            </div>
          </div>
        </nav>

        {/* Main Content */}
        <main className="max-w-4xl mx-auto py-6 px-4 sm:px-6 lg:px-8">
          <div className="bg-white shadow-lg rounded-lg">
            <div className="px-8 py-6 border-b border-gray-200">
              <h2 className="text-2xl font-bold text-gray-900">Submit a Support Request</h2>
              <p className="mt-2 text-gray-600">
                Please provide as much detail as possible to help us assist you quickly.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="px-8 py-8 space-y-8">
              {/* General Error */}
              {errors.general && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-4 shadow-sm">
                  <div className="flex">
                    <div className="flex-shrink-0">
                      <svg className="h-5 w-5 text-red-400" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                      </svg>
                    </div>
                    <div className="ml-3">
                      <p className="text-sm font-medium text-red-800">{errors.general}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Success Message */}
              {successMessage && (
                <div className="rounded-lg bg-green-50 border border-green-200 p-4 shadow-sm">
                  <div className="flex">
                    <div className="flex-shrink-0">
                      <svg className="h-5 w-5 text-green-400" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                      </svg>
                    </div>
                    <div className="ml-3">
                      <p className="text-sm font-medium text-green-800">{successMessage}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Subject */}
              <div>
                <label htmlFor="subject" className="block text-sm font-semibold text-gray-700 mb-2">
                  Subject *
                </label>
                <input
                  type="text"
                  id="subject"
                  value={formData.subject}
                  onChange={(e) => handleInputChange('subject', e.target.value)}
                  className={`appearance-none block w-full px-4 py-3 border rounded-lg shadow-sm focus:outline-none focus:shadow-outline focus:border-blue-500 transition duration-150 ease-in-out sm:text-sm text-gray-900 placeholder-gray-500 ${
                    errors.subject ? 'border-red-400 bg-red-50' : 'border-gray-300 bg-white hover:border-gray-400'
                  }`}
                  placeholder="Brief summary of your issue"
                  maxLength={255}
                  disabled={isSubmitting}
                />
                {errors.subject && (
                  <p className="mt-2 text-sm text-red-600 italic">{errors.subject}</p>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  {formData.subject.length}/255 characters
                </p>
              </div>

              {/* Priority and Category Row */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {/* Priority */}
                <div>
                  <label htmlFor="priority" className="block text-sm font-semibold text-gray-700 mb-2">
                    Priority
                  </label>
                  <div className="relative">
                    <select
                      id="priority"
                      value={formData.priority}
                      onChange={(e) => handleInputChange('priority', e.target.value)}
                      className="appearance-none block w-full px-4 py-3 pr-8 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:shadow-outline focus:border-blue-500 transition duration-150 ease-in-out sm:text-sm text-gray-900 bg-white hover:border-gray-400"
                      disabled={isSubmitting}
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-gray-700">
                      <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20">
                        <path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/>
                      </svg>
                    </div>
                  </div>
                </div>

                {/* Category */}
                <div>
                  <label htmlFor="category" className="block text-sm font-semibold text-gray-700 mb-2">
                    Category *
                  </label>
                  <div className="relative">
                    <select
                      id="category"
                      value={formData.category}
                      onChange={(e) => handleInputChange('category', e.target.value)}
                      className={`appearance-none block w-full px-4 py-3 pr-8 border rounded-lg shadow-sm focus:outline-none focus:shadow-outline focus:border-blue-500 transition duration-150 ease-in-out sm:text-sm text-gray-900 ${
                        errors.category ? 'border-red-400 bg-red-50' : 'border-gray-300 bg-white hover:border-gray-400'
                      }`}
                      disabled={isSubmitting}
                    >
                      <option value="">Select a category</option>
                      <option value="technical">Technical Support</option>
                      <option value="billing">Billing</option>
                      <option value="general">General Question</option>
                      <option value="feature_request">Feature Request</option>
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-gray-700">
                      <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20">
                        <path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/>
                      </svg>
                    </div>
                  </div>
                  {errors.category && (
                    <p className="mt-2 text-sm text-red-600 italic">{errors.category}</p>
                  )}
                </div>
              </div>

              {/* Description */}
              <div>
                <label htmlFor="description" className="block text-sm font-semibold text-gray-700 mb-2">
                  Description *
                </label>
                <textarea
                  id="description"
                  rows={8}
                  value={formData.description}
                  onChange={(e) => handleInputChange('description', e.target.value)}
                  className={`appearance-none block w-full px-4 py-3 border rounded-lg shadow-sm focus:outline-none focus:shadow-outline focus:border-blue-500 transition duration-150 ease-in-out sm:text-sm text-gray-900 placeholder-gray-500 resize-y ${
                    errors.description ? 'border-red-400 bg-red-50' : 'border-gray-300 bg-white hover:border-gray-400'
                  }`}
                  placeholder="Please describe your issue in detail. Include steps to reproduce, error messages, or any other relevant information."
                  disabled={isSubmitting}
                />
                {errors.description && (
                  <p className="mt-2 text-sm text-red-600 italic">{errors.description}</p>
                )}
              </div>

              {/* File Upload */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Attachments (Optional)
                </label>
                <div className="mt-1">
                  <div
                    className={`border-2 border-dashed rounded-lg px-8 py-6 text-center transition-all duration-200 ${
                      isDragOver
                        ? 'border-blue-400 bg-blue-50 scale-105'
                        : 'border-gray-300 hover:border-blue-300 hover:bg-gray-50'
                    }`}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      className="hidden"
                      accept="image/*,.pdf,.doc,.docx,.txt,.zip"
                      onChange={(e) => e.target.files && handleFileSelect(e.target.files)}
                      disabled={isSubmitting}
                    />
                    <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 48 48">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02" />
                    </svg>
                    <p className="mt-3 text-sm text-gray-600">
                      <button
                        type="button"
                        className="font-semibold text-blue-600 hover:text-blue-500 transition duration-150 ease-in-out"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isSubmitting}
                      >
                        Click to upload
                      </button>
                      {' '}or drag and drop files here
                    </p>
                    <p className="mt-2 text-xs text-gray-500">
                      Images, PDFs, documents, or archives up to 10MB each (max 50MB total, 5 files)
                    </p>
                  </div>

                  {errors.files && (
                    <p className="mt-3 text-sm text-red-600 italic bg-red-50 border border-red-200 rounded-lg p-3">{errors.files}</p>
                  )}

                  {/* File List */}
                  {uploadedFiles.length > 0 && (
                    <div className="mt-6 space-y-3">
                      <h4 className="text-sm font-semibold text-gray-700">Selected Files</h4>
                      {uploadedFiles.map((uploadedFile) => (
                        <div
                          key={uploadedFile.id}
                          className="flex items-center justify-between p-4 bg-gray-50 border border-gray-200 rounded-lg hover:bg-gray-100 transition duration-150 ease-in-out"
                        >
                          <div className="flex items-center space-x-3">
                            <svg className="h-6 w-6 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                            </svg>
                            <div>
                              <p className="text-sm font-semibold text-gray-900">
                                {uploadedFile.file.name}
                              </p>
                              <p className="text-xs text-gray-500">
                                {formatFileSize(uploadedFile.file.size)}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeFile(uploadedFile.id)}
                            className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-md transition duration-150 ease-in-out"
                            disabled={isSubmitting}
                            title="Remove file"
                          >
                            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Submit Button */}
              <div className="flex flex-col sm:flex-row sm:justify-end space-y-3 sm:space-y-0 sm:space-x-4 pt-6 border-t border-gray-200">
                <button
                  type="button"
                  onClick={() => router.back()}
                  className="w-full sm:w-auto px-6 py-3 border border-gray-300 rounded-lg text-sm font-semibold text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:shadow-outline transition duration-150 ease-in-out"
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full sm:w-auto px-8 py-3 border border-transparent rounded-lg shadow-lg text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:shadow-outline disabled:opacity-50 disabled:cursor-not-allowed transition duration-150 ease-in-out"
                >
                  {isSubmitting && (
                    <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white inline" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                  )}
                  {isSubmitting ? 'Creating Ticket...' : 'Create Ticket'}
                </button>
              </div>
            </form>
          </div>
        </main>
      </div>
    </AuthWrapper>
  );
}